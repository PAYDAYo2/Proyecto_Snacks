// Un pedido nace 'pendiente' y solo llega a cocina al cobrarse. Los UPDATE van condicionados al estado,
// asi que si caja y cocina tocan el mismo pedido a la vez solo una gana y la otra recibe 409.
const {db, llamar, seguro: envolver} = require('../database/db')
const ticketController = require('./ticketController')
const cocinaController = require('./cocinaController')
const devoluciones = require('./devolucionController')
const {centavos, idPositivo, texto} = require('../lib/util')
const {leerPago} = require('../lib/pagos')
const canalCaja = require('../lib/realtime').canal('caja')
const seguro = envolver('caja')
const idDe = (req) => idPositivo(req.params.id)
const YA_COBRADO = 'Este pedido ya fue cobrado o cancelado'

exports.listarPedidos = seguro(async (req, res) => {
    const pendientes = await ticketController.obtenerPedidos("pago_estado = 'pendiente' ORDER BY creado_en, id LIMIT 100")
    const cobrados = await ticketController.obtenerPedidos("pago_estado = 'pagado' AND fecha_venta >= NOW() - INTERVAL 1 DAY ORDER BY fecha_venta DESC, id DESC LIMIT 50")
    res.set('Cache-Control', 'no-store')
    res.json({pendientes, cobrados})
})

exports.cobrarPedido = seguro(async (req, res) => {
    const id = idDe(req)
    if (!id) return res.status(400).json({errores: ['Pedido no válido']})
    const [p] = await ticketController.obtenerPedidos('id = ?', [id])
    if (!p) return res.status(404).json({errores: ['El pedido no existe']})
    if (p.pago_estado !== 'pendiente') return res.status(409).json({errores: [YA_COBRADO]})
    const lectura = leerPago(req.body.pago, centavos(p.total))
    if (lectura.errores.length) return res.status(lectura.rechazo ? 402 : 400).json({errores: lectura.errores})
    const pg = lectura.pago
    const [r] = await db.query(
        "UPDATE pedidos SET pago_estado = 'pagado', metodo_pago = ?, pago_referencia = ?, pago_info = ?, monto_recibido = ?, cobrado_por_id = ? WHERE id = ? AND pago_estado = 'pendiente'",
        [pg.metodo, pg.referencia, pg.info, pg.recibido, req.user.id, id])
    if (!r.affectedRows) return res.status(409).json({errores: [YA_COBRADO]})
    cocinaController.avisarPedidoNuevo(id)
    res.json({id, total: p.total, metodo_pago: pg.metodo, pago_info: pg.info, cambio: pg.cambio})
})

exports.cancelarPedido = seguro(async (req, res) => {
    const id = idDe(req)
    if (!id) return res.status(400).json({errores: ['Pedido no válido']})
    const [r] = await db.query("UPDATE pedidos SET pago_estado = 'cancelado', cancelado_por_id = ? WHERE id = ? AND pago_estado = 'pendiente'", [req.user.id, id])
    if (!r.affectedRows) {
        const [filas] = await db.query('SELECT id FROM pedidos WHERE id = ?', [id])
        return filas.length
            ? res.status(409).json({errores: ['Este pedido ya fue cobrado: cancélalo desde «Seguimiento» (con reembolso, si aún no entra a preparación)']})
            : res.status(404).json({errores: ['El pedido no existe']})
    }
    canalCaja.difundir('pedido', {id, pago: 'cancelado'})
    res.json({id})
})

exports.seguimiento = seguro(async (req, res) => {
    const lista = await ticketController.obtenerPedidos("pago_estado IN ('pagado', 'reembolsado') AND fecha_venta >= NOW() - INTERVAL 1 DAY ORDER BY fecha_venta DESC, id DESC LIMIT 200")
    res.set('Cache-Control', 'no-store')
    res.json(lista)
})

// sp_reembolsar_pedido cancela (solo si cocina no lo ha empezado) y crea la devolucion en una transaccion
exports.reembolsar = seguro(async (req, res) => {
    const id = idDe(req)
    if (!id) return res.status(400).json({errores: ['Pedido no válido']})
    const motivo = texto(req.body.motivo, 3, 255)
    if (!motivo) return res.status(400).json({errores: ['Escribe el motivo de la cancelación (3 a 255 caracteres)']})
    const r = await llamar('sp_reembolsar_pedido', [id, motivo, req.user.id])
    cocinaController.avisarEstado(id, 'cancelado')
    canalCaja.difundir('devolucion', {})
    res.json({id, reembolso: Number(r.reembolso), metodo_pago: r.metodo_pago, devolucion: r.devolucion_id ? await devoluciones.obtener(r.devolucion_id) : null})
})

exports.comprobanteReembolso = ticketController.pdf('Reembolso no encontrado', async (req) => {
    const id = idDe(req)
    const [p] = id ? await ticketController.obtenerPedidos("id = ? AND pago_estado = 'reembolsado'", [id]) : []
    const folio = p && String(p.id).padStart(4, '0')
    return p && {ops: ticketController._ops.comprobanteReembolso(p), titulo: 'Comprobante de reembolso #' + folio, archivo: 'reembolso-' + folio + '.pdf'}
})

exports.stream = (req, res) => canalCaja.stream(req, res)
