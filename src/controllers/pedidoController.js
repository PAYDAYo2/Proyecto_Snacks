const {db, transaccion, seguro} = require('../database/db')
const {centavos, idPositivo, leerIds, agrupar} = require('../lib/util')
const ticketController = require('./ticketController')
const canalCaja = require('../lib/realtime').canal('caja')

async function filasPorIds(sql, ids) {
    if (!ids.length) return new Map()
    const [filas] = await db.query(sql, [ids])
    return new Map(filas.map(f => [f.id, f]))
}

// Lineas: {combo_id, cantidad} o {id, cantidad, extras, sin, complementos} con ids de ingredientes y toppings
function leerLineas(items) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 50) return null
    const lineas = []
    for (const it of items) {
        if (!it || typeof it !== 'object') return null
        const cantidad = Number(it.cantidad)
        if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 20) return null
        if (it.combo_id !== undefined && it.combo_id !== null) {
            const combo = idPositivo(it.combo_id)
            if (!combo) return null
            lineas.push({combo, cantidad})
            continue
        }
        const id = idPositivo(it.id), extras = leerIds(it.extras), sin = leerIds(it.sin), complementos = leerIds(it.complementos)
        if (!id || !extras || !sin || !complementos) return null
        lineas.push({id, cantidad, extras, sin, complementos})
    }
    return lineas
}

// Los precios salen SIEMPRE de la BD y los ingredientes 'base' no se pueden quitar
exports.crear = seguro('pedidos', 'No se pudo registrar el pedido, intenta de nuevo')(async (req, res) => {
    const b = req.body
    const errores = []
    const nombre = String(b.nombre || '').trim()
    if (nombre.length < 2 || nombre.length > 60) errores.push('Ingresa tu nombre (2 a 60 caracteres)')
    const destino = b.destino
    let mesa = null
    if (!['llevar', 'comedor'].includes(destino)) errores.push("Selecciona 'Para llevar' o 'Comedor'")
    else if (destino === 'comedor') {
        mesa = Number(b.mesa)
        if (!Number.isInteger(mesa) || mesa < 1 || mesa > 20) errores.push('Ingresa un número de mesa válido (1 a 20)')
    }
    const lineas = leerLineas(b.items)
    if (!lineas) errores.push(Array.isArray(b.items) && b.items.length && b.items.length <= 50 ? 'El carrito contiene datos inválidos' : 'Tu carrito está vacío')
    if (errores.length) return res.status(400).json({errores})
    const invalido = (mensaje) => res.status(400).json({errores: [mensaje]})

    const lineasProd = lineas.filter(l => !l.combo)
    const idsProductos = [...new Set(lineasProd.map(l => l.id))]
    const productos = await filasPorIds('SELECT id, nombre, precio FROM productos WHERE activo = 1 AND id IN (?)', idsProductos)
    if (productos.size !== idsProductos.length) return invalido('Uno o más productos ya no están disponibles')
    const idsCombos = [...new Set(lineas.filter(l => l.combo).map(l => l.combo))]
    const combos = await filasPorIds("SELECT id, nombre, precio FROM v_combos WHERE estado = 'vigente' AND id IN (?)", idsCombos)
    if (combos.size !== idsCombos.length) return invalido('Uno de los combos ya no está disponible (terminó su vigencia o cambió). Quítalo de tu pedido.')
    const [contenido] = idsCombos.length
        ? await db.query('SELECT cp.combo_id, cp.cantidad, p.nombre FROM combo_productos cp JOIN productos p ON p.id = cp.producto_id WHERE cp.combo_id IN (?) ORDER BY cp.combo_id, p.categoria_id, p.id', [idsCombos])
        : [[]]
    const contenidoCombo = agrupar(contenido, 'combo_id')
    const ingredientes = await filasPorIds('SELECT id, producto_id, nombre, modo, precio FROM ingredientes WHERE id IN (?)', [...new Set(lineasProd.flatMap(l => [...l.extras, ...l.sin]))])
    const idsComplementos = [...new Set(lineasProd.flatMap(l => l.complementos))]
    const [comps] = idsComplementos.length
        ? await db.query("SELECT c.id, c.nombre, c.tipo, c.precio, pc.producto_id FROM complementos c JOIN producto_complemento pc ON pc.complemento_id = c.id WHERE c.activo = 1 AND c.tipo = 'topping' AND c.id IN (?)", [idsComplementos])
        : [[]]
    // Un topping solo vale si esta activo y el platillo lo ofrece
    const complementos = new Map(comps.map(c => [c.producto_id + ':' + c.id, c]))

    let total = 0
    const detalle = []
    for (const l of lineas) {
        if (l.combo) {
            const combo = combos.get(l.combo), unitario = centavos(combo.precio)
            total += unitario * l.cantidad
            detalle.push({combo, cantidad: l.cantidad, unitario, incluye: contenidoCombo.get(l.combo)})
            continue
        }
        const extras = l.extras.map(id => ingredientes.get(id))
        if (extras.some(e => !e || e.producto_id !== l.id || e.modo !== 'extra')) return invalido('Uno de los extras seleccionados ya no está disponible')
        const sin = l.sin.map(id => ingredientes.get(id))
        if (sin.some(i => !i || i.producto_id !== l.id || i.modo === 'extra')) return invalido('Uno de los ingredientes seleccionados no es válido')
        const base = sin.find(i => i.modo === 'base')
        if (base) return invalido('No se puede quitar un ingrediente base (' + base.nombre + ')')
        const tops = l.complementos.map(id => complementos.get(l.id + ':' + id))
        if (tops.some(c => !c)) return invalido('Uno de los toppings ya no está disponible')
        const unitario = centavos(productos.get(l.id).precio) + [...extras, ...tops].reduce((s, e) => s + centavos(e.precio), 0)
        total += unitario * l.cantidad
        detalle.push({producto: productos.get(l.id), cantidad: l.cantidad, unitario, extras, sin, complementos: tops})
    }

    const folio = await transaccion(async (conn) => {
        // creado_en explicito: las columnas generadas se calculan antes del DEFAULT CURRENT_TIMESTAMP
        const [pedido] = await conn.query("INSERT INTO pedidos (cliente_nombre, destino, mesa, total, pago_estado, creado_en) VALUES (?, ?, ?, ?, 'pendiente', NOW())", [nombre, destino, mesa, total / 100])
        for (const d of detalle) {
            const [linea] = await conn.query('INSERT INTO pedido_detalle (pedido_id, producto_id, combo_id, precio_unitario, cantidad) VALUES (?, ?, ?, ?, ?)',
                [pedido.insertId, d.combo ? null : d.producto.id, d.combo ? d.combo.id : null, d.unitario / 100, d.cantidad])
            const mods = d.combo
                ? d.incluye.map(c => [linea.insertId, 'incluye', (c.cantidad + '× ' + c.nombre).slice(0, 60), 0])
                : [...d.extras.map(e => [linea.insertId, 'extra', e.nombre, Number(e.precio)]),
                    ...d.sin.map(i => [linea.insertId, 'sin', i.nombre, 0]),
                    ...d.complementos.map(c => [linea.insertId, c.tipo, c.nombre, Number(c.precio)])]
            if (mods.length) await conn.query('INSERT INTO pedido_detalle_mod (detalle_id, tipo, nombre, precio) VALUES ?', [mods])
        }
        return pedido.insertId
    })
    canalCaja.difundir('pedido', {id: folio, pago: 'pendiente'})
    // El pedido queda por cobrar: llega a cocina cuando caja registra el pago
    res.status(201).json({folio, nombre, destino, mesa, total: total / 100, ticket_url: '/api/pedidos/' + folio + '/ticket.pdf?f=' + ticketController.firmar(folio)})
})
