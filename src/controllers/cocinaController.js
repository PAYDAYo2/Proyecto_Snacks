const {db, hoy, seguro: envolver} = require('../database/db')
const {idPositivo, agrupar} = require('../lib/util')
const realtime = require('../lib/realtime')
const canalCocina = realtime.canal('cocina')
const canalCaja = realtime.canal('caja')

// Lineas de varios pedidos para cocina (sin precios): detalle y modificaciones en dos consultas en lote
async function lineasDe(ids) {
    const [detalles] = await db.query('SELECT id, pedido_id, nombre_producto, cantidad, combo_id FROM v_pedido_detalle WHERE pedido_id IN (?) ORDER BY id', [ids])
    const [mods] = detalles.length
        ? await db.query('SELECT detalle_id, tipo, nombre FROM pedido_detalle_mod WHERE detalle_id IN (?) ORDER BY id', [detalles.map(d => d.id)])
        : [[]]
    const modsPor = agrupar(mods, 'detalle_id')
    const LISTA = {sin: 'sin', extra: 'extras', incluye: 'incluye'}
    const items = detalles.map(d => {
        const item = {cantidad: d.cantidad, nombre: d.nombre_producto, combo: d.combo_id !== null, incluye: [], extras: [], toppings: [], sin: []}
        for (const m of modsPor.get(d.id) || []) item[LISTA[m.tipo] || 'toppings'].push(m.nombre)
        return {pedido_id: d.pedido_id, item}
    })
    const porPedido = agrupar(items, 'pedido_id')
    return new Map([...porPedido].map(([id, filas]) => [id, filas.map(f => f.item)]))
}

// Tablero completo (v_comandas_activas: pagados, sin entregar, ultimas 24 h) o un solo pedido
async function obtenerComandas(id = null) {
    const [pedidos] = id
        ? await db.query('SELECT id, cliente_nombre, destino, mesa, estado, segundos FROM v_comandas_cocina WHERE id = ?', [id])
        : await db.query('SELECT id, cliente_nombre, destino, mesa, estado, segundos FROM v_comandas_activas ORDER BY fecha_venta, id')
    if (!pedidos.length) return []
    const lineas = await lineasDe(pedidos.map(p => p.id))
    return pedidos.map(p => ({
        id: p.id, cliente: p.cliente_nombre, destino: p.destino, mesa: p.mesa, estado: p.estado,
        segundos: Number(p.segundos) || 0, items: lineas.get(p.id) || []
    }))
}

// Cocina solo avanza el estado, un paso a la vez
const SIGUIENTE = {pendiente: 'en_preparacion', en_preparacion: 'listo', listo: 'entregado'}

exports.listar = envolver('cocina', 'No se pudieron cargar las comandas')(async (req, res) => {
    res.set('Cache-Control', 'no-store')
    res.json(await obtenerComandas())
})

exports.cambiarEstado = envolver('cocina', 'No se pudo actualizar el pedido')(async (req, res) => {
    const id = idPositivo(req.params.id)
    const estado = req.body.estado
    const origen = Object.keys(SIGUIENTE).find(k => SIGUIENTE[k] === estado)
    if (!id || !origen) return res.status(400).json({errores: ['Cambio de estado no válido']})
    const [r] = await db.query("UPDATE pedidos SET estado = ? WHERE id = ? AND estado = ? AND pago_estado = 'pagado'", [estado, id, origen])
    if (!r.affectedRows) {
        const [[p]] = await db.query('SELECT estado FROM pedidos WHERE id = ?', [id])
        if (!p) return res.status(404).json({errores: ['El pedido no existe']})
        return res.status(409).json({errores: [p.estado === 'cancelado' ? 'Caja canceló este pedido: no lo prepares' : 'Otra pantalla ya cambió el estado de este pedido']})
    }
    avisarEstado(id, estado)
    res.json({id, estado})
})

exports.historial = envolver('cocina', 'No se pudo cargar el historial')(async (req, res) => {
    const dia = await hoy()
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.fecha || '')) ? req.query.fecha : dia
    const [pedidos] = await db.query(
        'SELECT id, cliente_nombre, destino, mesa, estado, cancelacion_motivo, pagado, preparacion, listo, entregado, cancelado, minutos ' +
        "FROM v_comandas_cocina WHERE estado IN ('entregado', 'cancelado') AND cerrado_en >= ? AND cerrado_en < ? + INTERVAL 1 DAY " +
        'ORDER BY cerrado_en DESC, id DESC LIMIT 300', [fecha, fecha])
    const lineas = pedidos.length ? await lineasDe(pedidos.map(p => p.id)) : new Map()
    const lista = pedidos.map(p => ({
        id: p.id, cliente: p.cliente_nombre, destino: p.destino, mesa: p.mesa, estado: p.estado, motivo: p.cancelacion_motivo,
        pagado: p.pagado, preparacion: p.preparacion, listo: p.listo, entregado: p.entregado, cancelado: p.cancelado,
        minutos: p.minutos === null ? null : Number(p.minutos), items: lineas.get(p.id) || []
    }))
    const entregadas = lista.filter(p => p.estado === 'entregado')
    const conTiempo = entregadas.filter(p => p.minutos !== null)
    res.set('Cache-Control', 'no-store')
    res.json({
        fecha, hoy: dia,
        resumen: {
            entregadas: entregadas.length,
            canceladas: lista.length - entregadas.length,
            promedio: conTiempo.length ? Math.round(conTiempo.reduce((s, p) => s + p.minutos, 0) / conTiempo.length) : null
        },
        comandas: lista
    })
})

exports.stream = (req, res) => canalCocina.stream(req, res)

function avisarEstado(id, estado) {
    canalCocina.difundir('estado', {id, estado})
    canalCaja.difundir('pedido', {id, estado})
}
exports.avisarEstado = avisarEstado

exports.avisarPedidoNuevo = async (id) => {
    try {
        const [comanda] = await obtenerComandas(id)
        if (comanda) canalCocina.difundir('nuevo', comanda)
        canalCaja.difundir('pedido', {id, estado: 'pendiente', pago: 'pagado'})
    } catch (error) {
        console.log('Error al avisar a cocina: ' + error)
    }
}
