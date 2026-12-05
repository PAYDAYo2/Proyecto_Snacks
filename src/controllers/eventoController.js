// Comandas de evento: al registrar una renta con alimentos, trg_reservaciones_ai copia el paquete como comanda
// programada; trg_reservaciones_au la cancela si se cancela la renta. Cuenta regresiva y alerta: v_evento_comandas.
const {db, seguro: envolver} = require('../database/db')
const {idPositivo, agrupar} = require('../lib/util')
const realtime = require('../lib/realtime')
const canalCocina = realtime.canal('cocina')
const canalCaja = realtime.canal('caja')

const SIGUIENTE = {programada: 'en_preparacion', en_preparacion: 'lista', lista: 'entregada'}

// Map(paquete_id -> [{producto_id, descripcion, cantidad}])
async function itemsDePaquetes(ids) {
    if (!ids.length) return new Map()
    const [filas] = await db.query('SELECT paquete_id, producto_id, descripcion, cantidad FROM v_paquete_items WHERE paquete_id IN (?) ORDER BY orden, id', [ids])
    const por = agrupar(filas, 'paquete_id')
    return new Map(ids.map(id => [id, (por.get(id) || []).map(f => ({producto_id: f.producto_id, descripcion: f.descripcion, cantidad: f.cantidad}))]))
}
exports.itemsDePaquetes = itemsDePaquetes

exports.avisar = (datos) => canalCocina.difundir('eventos', datos || {})

async function conItems(filas) {
    const [items] = filas.length ? await db.query('SELECT comanda_id, descripcion, cantidad FROM evento_comanda_items WHERE comanda_id IN (?) ORDER BY orden, id', [filas.map(f => f.id)]) : [[]]
    const porComanda = agrupar(items, 'comanda_id')
    return filas.map(f => ({
        id: f.id, reservacion_id: f.reservacion_id, folio: f.folio, paquete: f.paquete_nombre, cliente: f.cliente_nombre,
        fecha: f.fecha, inicio: f.inicio, fin: f.fin, invitados: f.invitados, espacio: f.espacio_nombre, notas: f.notas, estado: f.estado,
        actualizado_por: f.actualizado_por, preparacion: f.preparacion, lista: f.lista, entregada: f.entregada,
        es_hoy: f.es_hoy === 1, seg_inicio: Number(f.seg_inicio), seg_fin: Number(f.seg_fin), alerta: f.alerta === 1,
        items: (porComanda.get(f.id) || []).map(i => ({descripcion: i.descripcion, cantidad: i.cantidad}))
    }))
}

// Activas de hoy en adelante, cerradas de hoy y las que siguen abiertas desde ayer
exports.listar = envolver('eventos', 'No se pudieron cargar las comandas de evento')(async (req, res) => {
    const [filas] = await db.query(
        "SELECT * FROM v_evento_comandas WHERE (dia >= CURDATE() AND estado IN ('programada', 'en_preparacion', 'lista')) " +
        "OR (dia = CURDATE() AND estado IN ('entregada', 'cancelada')) OR (estado IN ('en_preparacion', 'lista') AND dia >= CURDATE() - INTERVAL 1 DAY) " +
        'ORDER BY dia, h_inicio, id LIMIT 200')
    const [[{ahora, hoy, aviso}]] = await db.query("SELECT DATE_FORMAT(NOW(), '%Y-%m-%dT%H:%i:%s') AS ahora, DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS hoy, fn_aviso_evento_min() AS aviso")
    res.set('Cache-Control', 'no-store')
    res.json({ahora, hoy, aviso_minutos: Number(aviso), eventos: await conItems(filas)})
})

// Avanza un paso; solo se empieza a preparar el dia del evento
exports.cambiarEstado = envolver('eventos', 'No se pudo actualizar la comanda de evento')(async (req, res) => {
    const id = idPositivo(req.params.id)
    const estado = req.body.estado
    const origen = Object.keys(SIGUIENTE).find(k => SIGUIENTE[k] === estado)
    if (!id || !origen) return res.status(400).json({errores: ['Cambio de estado no válido']})
    const [[act]] = await db.query('SELECT estado, fecha_txt, toca_preparar FROM v_evento_comandas WHERE id = ?', [id])
    if (!act) return res.status(404).json({errores: ['La comanda de evento no existe']})
    if (estado === 'en_preparacion' && !act.toca_preparar) return res.status(409).json({errores: ['Esta comanda es para el ' + act.fecha_txt + ': se prepara el día del evento']})
    const [r] = await db.query('UPDATE evento_comandas SET estado = ?, actualizado_por_id = ? WHERE id = ? AND estado = ?', [estado, req.user.id, id, origen])
    if (!r.affectedRows) return res.status(409).json({errores: [act.estado === 'cancelada' ? 'Caja canceló esta renta: no prepares el paquete' : 'Otra pantalla ya cambió el estado de esta comanda']})
    exports.avisar({id, estado})
    canalCaja.difundir('evento', {id, estado})
    res.json({id, estado})
})
