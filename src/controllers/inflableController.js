// Inflables en vivo (caja): cuenta regresiva de cada unidad y cobros de tiempo extra.
// Las rentas en el local empiezan solas a su hora (sp_iniciar_rentas_local); a domicilio, al registrar la entrega.
const {db, llamar, seguro: envolver} = require('../database/db')
const mantenimiento = require('./mantenimientoController')
const {centavos, idPositivo, texto, agrupar} = require('../lib/util')
const {leerPago} = require('../lib/pagos')
const canalCaja = require('../lib/realtime').canal('caja')
const seguro = envolver('inflables')

const TOLERANCIA_MIN = 10 // igual que en sp_devolver_renta
const POR_VENCER_MIN = 30

const SELECT_RENTA = `
        SELECT r.id, fn_folio('R-', r.id) AS folio, r.cliente_nombre, r.cliente_telefono, r.modalidad, e.nombre AS espacio_nombre, r.direccion, r.estado,
               r.deposito, r.notas, r.metodo_pago, r.pago_info, DATE_FORMAT(r.fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
               UNIX_TIMESTAMP(TIMESTAMP(r.fecha, r.hora_inicio)) AS inicio_ts, UNIX_TIMESTAMP(TIMESTAMP(r.fecha, r.hora_fin)) AS limite_ts,
               DATE_FORMAT(r.entregado_en, '%H:%i') AS entregado, (r.fecha <= CURDATE()) AS toca_entrega
          FROM reservaciones r LEFT JOIN espacios e ON e.id = r.espacio_id`
const zona = (r) => r.modalidad === 'domicilio' ? 'A domicilio' + (r.direccion ? ' · ' + r.direccion : '') : (r.espacio_nombre || 'En el local')
const rentaApi = (r, porRenta) => ({
    id: r.id, folio: r.folio, cliente: r.cliente_nombre, telefono: r.cliente_telefono, modalidad: r.modalidad, zona: zona(r), espacio: r.espacio_nombre, estado: r.estado,
    deposito: Number(r.deposito), notas: r.notas, metodo_pago: r.metodo_pago, pago_info: r.pago_info, fecha: r.fecha, inicio: r.inicio, fin: r.fin,
    inicio_ts: Number(r.inicio_ts), limite_ts: Number(r.limite_ts), entregado: r.entregado, toca_entrega: r.toca_entrega === 1, inflables: porRenta.get(r.id) || []
})
const ahoraBD = async () => Number((await db.query('SELECT UNIX_TIMESTAMP() AS t'))[0][0].t)

// Una renta con la hora del servidor, para registrar su devolucion
exports.rentaDevolucion = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Reservación no válida']})
    const ahora = await ahoraBD()
    const [[renta]] = await db.query(SELECT_RENTA + ' WHERE r.id = ?', [id])
    if (!renta) return res.status(404).json({errores: ['La reservación no existe']})
    const [ri] = await db.query('SELECT inflable_id, nombre, estado FROM v_reservacion_inflables WHERE reservacion_id = ? ORDER BY id', [id])
    const porRenta = new Map([[id, ri.map(f => ({id: f.inflable_id, nombre: f.nombre, estado: f.estado || null}))]])
    res.set('Cache-Control', 'no-store')
    res.json({ahora, tolerancia: TOLERANCIA_MIN, renta: rentaApi(renta, porRenta)})
})

exports.tracking = seguro(async (req, res) => {
    const ahora = await ahoraBD()
    const [inflables] = await db.query('SELECT id, nombre, imagen, estado, desde, minutos, ult_motivo FROM v_inflables_estado WHERE activo = 1 ORDER BY nombre')
    const [rentas] = await db.query(SELECT_RENTA + " WHERE r.estado = 'en_curso' OR (r.estado = 'confirmada' AND r.fecha = CURDATE()) ORDER BY r.fecha, r.hora_inicio, r.id LIMIT 200")
    const [ri] = rentas.length ? await db.query('SELECT reservacion_id, inflable_id, nombre FROM v_reservacion_inflables WHERE reservacion_id IN (?) ORDER BY id', [rentas.map(r => r.id)]) : [[]]
    const estadoDe = new Map(inflables.map(i => [i.id, i.estado]))
    const porRenta = new Map([...agrupar(ri, 'reservacion_id')].map(([rid, filas]) => [rid, filas.map(f => ({id: f.inflable_id, nombre: f.nombre, estado: f.inflable_id ? (estadoDe.get(f.inflable_id) || null) : null}))]))
    const lista = rentas.filter(r => porRenta.has(r.id)).map(r => rentaApi(r, porRenta))
    const activaDe = new Map(), proximaDe = new Map()
    for (const r of lista) for (const u of r.inflables) {
        if (!u.id) continue
        const mapa = r.estado === 'en_curso' ? activaDe : proximaDe
        if (!mapa.has(u.id)) mapa.set(u.id, r.id)
    }
    res.set('Cache-Control', 'no-store')
    res.json({
        ahora, tolerancia: TOLERANCIA_MIN, por_vencer: POR_VENCER_MIN,
        rentas: lista,
        inflables: inflables.map(i => ({
            id: i.id, nombre: i.nombre, imagen: i.imagen, estado: i.estado, desde: i.desde, minutos: i.minutos === null ? null : Number(i.minutos), motivo: i.ult_motivo,
            renta: activaDe.get(i.id) || null, proxima: proximaDe.get(i.id) || null
        }))
    })
})

const SELECT_EXTRA = `SELECT e.id, e.reservacion_id, fn_folio('R-', e.reservacion_id) AS folio, r.cliente_nombre, e.concepto, e.minutos, e.monto_sugerido, e.monto, e.estado,
       e.metodo_pago, e.pago_info, e.cambio, e.motivo, e.creado_por, e.resuelto_por, DATE_FORMAT(e.creado_en, '%H:%i') AS creado, DATE_FORMAT(e.resuelto_en, '%H:%i') AS resuelto,
       TIME_FORMAT(r.hora_fin, '%H:%i') AS limite, DATE_FORMAT(r.devuelto_en, '%H:%i') AS devuelto
  FROM v_cobros_extra e JOIN reservaciones r ON r.id = e.reservacion_id`
const extraApi = (e) => ({
    id: e.id, reservacion_id: e.reservacion_id, folio: e.folio, cliente: e.cliente_nombre, concepto: e.concepto, minutos: e.minutos,
    sugerido: Number(e.monto_sugerido), monto: e.monto === null ? null : Number(e.monto), estado: e.estado, metodo_pago: e.metodo_pago, pago_info: e.pago_info,
    cambio: e.cambio === null ? null : Number(e.cambio), motivo: e.motivo, creado: e.creado, resuelto: e.resuelto, resuelto_por: e.resuelto_por, limite: e.limite, devuelto: e.devuelto
})

exports.listarExtras = seguro(async (req, res) => {
    const [pendientes] = await db.query(SELECT_EXTRA + " WHERE e.estado = 'pendiente' ORDER BY e.creado_en, e.id LIMIT 100")
    const [resueltos] = await db.query(SELECT_EXTRA + " WHERE e.estado <> 'pendiente' AND e.resuelto_en >= CURDATE() ORDER BY e.resuelto_en DESC LIMIT 50")
    res.set('Cache-Control', 'no-store')
    res.json({pendientes: pendientes.map(extraApi), resueltos: resueltos.map(extraApi)})
})

// UPDATE condicionado a 'pendiente'; si no aplica, distingue "no existe" (404) de "ya resuelto" (409)
async function resolverExtra(res, id, sql, params) {
    const [r] = await db.query(sql + " WHERE id = ? AND estado = 'pendiente'", [...params, id])
    if (r.affectedRows) { canalCaja.difundir('extra', {id}); return true }
    const [[existe]] = await db.query('SELECT id FROM cobros_extra WHERE id = ?', [id])
    res.status(existe ? 409 : 404).json({errores: [existe ? 'Este tiempo extra ya fue cobrado o condonado' : 'El cobro de tiempo extra no existe']})
    return false
}

exports.cobrarExtra = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Cobro no válido']})
    const monto = centavos(req.body.monto)
    if (!Number.isFinite(monto) || monto <= 0 || monto > 10000000) return res.status(400).json({errores: ['Escribe un monto mayor a $0 (si no se cobra, usa «No cobrar»)']})
    const lectura = leerPago(req.body.pago, monto)
    if (lectura.errores.length) return res.status(lectura.rechazo ? 402 : 400).json({errores: lectura.errores})
    const pg = lectura.pago
    if (await resolverExtra(res, id, "UPDATE cobros_extra SET estado = 'cobrado', monto = ?, metodo_pago = ?, pago_info = ?, pago_referencia = ?, monto_recibido = ?, resuelto_en = NOW(), resuelto_por_id = ?",
        [monto / 100, pg.metodo, pg.info, pg.referencia, pg.recibido, req.user.id])) res.json({id, monto: monto / 100, pago_info: pg.info, cambio: pg.cambio})
})

exports.condonarExtra = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Cobro no válido']})
    const motivo = texto(req.body.motivo, 3, 255)
    if (!motivo) return res.status(400).json({errores: ['Escribe por qué no se cobra (3 a 255 caracteres)']})
    if (await resolverExtra(res, id, "UPDATE cobros_extra SET estado = 'condonado', monto = 0, motivo = ?, resuelto_en = NOW(), resuelto_por_id = ?", [motivo, req.user.id])) res.json({id})
})

let avisado = false
async function iniciarRentas() {
    try {
        const r = await llamar('sp_iniciar_rentas_local', [])
        avisado = false
        if (r && Number(r.iniciadas) > 0) mantenimiento.avisar()
    } catch (error) {
        if (!avisado) { console.log('Aviso: no se pudieron iniciar las rentas del local: ' + error); avisado = true }
    }
}
exports.iniciarTareas = () => { iniciarRentas(); setInterval(iniciarRentas, 30000).unref() }
