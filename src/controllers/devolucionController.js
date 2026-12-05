// Devoluciones de dinero: siempre por la MISMA forma del pago original (el metodo se copia al crearla y no se cambia).
// Estados: pendiente -> en_proceso (tarjeta/transferencia, esperando al banco) -> completada.
// Se crean dentro de los procedimientos que cancelan o devuelven (sp_reembolsar_pedido, sp_cancelar_renta, sp_devolver_renta).
// SIMULACION: el "banco" confirma solas las devoluciones en proceso tras DEVOLUCION_SEGUNDOS (60 por defecto).
const crypto = require('crypto')
const {db, seguro: envolver} = require('../database/db')
const {idPositivo, texto} = require('../lib/util')
const {METODO_TXT} = require('../lib/pagos')
const ticketController = require('./ticketController')
const canalCaja = require('../lib/realtime').canal('caja')

const SEGUNDOS_BANCO = Math.max(5, Number(process.env.DEVOLUCION_SEGUNDOS) || 60)
const ESTADO_TXT = {pendiente: 'Por procesar', en_proceso: 'En proceso con el banco', completada: 'Completada'}
// Banco por los 3 primeros digitos de la CLABE (si no esta en la lista, el cajero lo escribe)
const BANCOS_CLABE = {'002': 'Citibanamex', '012': 'BBVA', '014': 'Santander', '021': 'HSBC', '030': 'BanBajío', '036': 'Inbursa', '044': 'Scotiabank', '058': 'Banregio', '072': 'Banorte', '127': 'Banco Azteca', '137': 'BanCoppel', '638': 'Nu México', '646': 'STP', '722': 'Mercado Pago'}

const codigo = (n) => crypto.randomBytes(n).toString('hex').toUpperCase()
const nombre = (v, min, max) => texto(String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' '), min, max)
const seguro = envolver('devoluciones')
const avisar = () => canalCaja.difundir('devolucion', {})

// Digito verificador de la CLABE: pesos 3-7-1 sobre los primeros 17 digitos
function clabeValida(c) {
    if (!/^\d{18}$/.test(c)) return false
    let suma = 0
    for (let i = 0; i < 17; i++) suma += (Number(c[i]) * [3, 7, 1][i % 3]) % 10
    return (10 - (suma % 10)) % 10 === Number(c[17])
}

function forma(d) {
    return {
        id: d.id, folio: d.folio, origen: d.origen, pedido_id: d.pedido_id, reservacion_id: d.reservacion_id, concepto: d.concepto, cliente: d.cliente_nombre, monto: Number(d.monto),
        metodo: d.metodo, metodo_txt: METODO_TXT[d.metodo], pago_original: d.pago_original, pago_referencia: d.pago_referencia, tarjeta_ultimos4: d.tarjeta_ultimos4,
        estado: d.estado, estado_txt: ESTADO_TXT[d.estado], titular: d.titular, banco: d.banco, cuenta: d.cuenta, recibio: d.recibio, referencia: d.referencia, motivo: d.motivo,
        solicitada_por: d.solicitada_por, procesada_por: d.procesada_por, creada: d.creada, procesada: d.procesada, completada: d.completada,
        minutos: Number(d.minutos) || 0, faltan: d.estado === 'en_proceso' ? Math.max(0, SEGUNDOS_BANCO - (Number(d.seg_proceso) || 0)) : null
    }
}
async function obtener(id) {
    const [[d]] = await db.query('SELECT * FROM v_devoluciones WHERE id = ?', [id])
    return d ? forma(d) : null
}
exports.obtener = obtener

// Pendientes y en proceso + completadas de los ultimos 30 dias; los totales se calculan sobre toda la tabla
exports.listar = seguro(async (req, res) => {
    await liquidar()
    const [filas] = await db.query("SELECT * FROM v_devoluciones WHERE estado <> 'completada' OR creado_en >= NOW() - INTERVAL 30 DAY ORDER BY FIELD(estado, 'pendiente', 'en_proceso', 'completada'), id DESC LIMIT 300")
    const [[t]] = await db.query(
        "SELECT SUM(estado = 'pendiente') AS pendientes, COALESCE(SUM(CASE WHEN estado = 'pendiente' THEN monto END), 0) AS pendiente_total, " +
        "SUM(estado = 'en_proceso') AS en_proceso, COALESCE(SUM(CASE WHEN estado = 'en_proceso' THEN monto END), 0) AS en_proceso_total, " +
        "SUM(estado = 'completada' AND completada_en >= CURDATE()) AS hoy, COALESCE(SUM(CASE WHEN estado = 'completada' AND completada_en >= CURDATE() THEN monto END), 0) AS hoy_total, " +
        "COALESCE(SUM(CASE WHEN estado = 'completada' AND completada_en >= CURDATE() AND metodo = 'efectivo' THEN monto END), 0) AS hoy_efectivo FROM devoluciones")
    res.set('Cache-Control', 'no-store')
    res.json({
        segundos_banco: SEGUNDOS_BANCO,
        resumen: {
            pendientes: Number(t.pendientes) || 0, pendiente_total: Number(t.pendiente_total), en_proceso: Number(t.en_proceso) || 0, en_proceso_total: Number(t.en_proceso_total),
            hoy: Number(t.hoy) || 0, hoy_total: Number(t.hoy_total), hoy_efectivo: Number(t.hoy_efectivo)
        },
        devoluciones: filas.map(forma)
    })
})

exports.detalle = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    await liquidar()
    const d = id ? await obtener(id) : null
    if (!d) return res.status(404).json({errores: ['La devolución no existe']})
    res.json(d)
})

// efectivo: {recibio, entregado: true} · tarjeta: {ultimos4, titular} · transferencia: {clabe, titular, banco?}
exports.procesar = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    const d = id ? await obtener(id) : null
    if (!d) return res.status(404).json({errores: ['La devolución no existe']})
    if (d.estado !== 'pendiente') return res.status(409).json({errores: ['Esta devolución ya fue procesada']})
    const b = req.body
    if (b.metodo && b.metodo !== d.metodo) return res.status(400).json({errores: ['La devolución debe hacerse por la misma forma del pago original: ' + METODO_TXT[d.metodo]]})

    const errores = []
    let cambios
    if (d.metodo === 'efectivo') {
        const recibio = nombre(b.recibio, 3, 100)
        if (!recibio) errores.push('Escribe el nombre de quien recibe el efectivo')
        if (b.entregado !== true) errores.push('Confirma que entregaste el efectivo al cliente')
        cambios = {estado: 'completada', recibio, titular: null, banco: null, cuenta: null, referencia: 'EF-' + codigo(3)}
    } else if (d.metodo === 'tarjeta') {
        const u4 = String(b.ultimos4 || '').trim()
        if (!/^\d{4}$/.test(u4)) errores.push('Escribe los últimos 4 dígitos de la tarjeta')
        else if (d.tarjeta_ultimos4 && u4 !== d.tarjeta_ultimos4) errores.push('La tarjeta no coincide con la del pago original (termina en ' + d.tarjeta_ultimos4 + '). El reverso solo puede hacerse a la misma tarjeta.')
        const titular = nombre(b.titular, 3, 100)
        if (!titular) errores.push('Escribe el nombre del titular de la tarjeta')
        const marca = String(d.pago_original || 'Tarjeta').replace(/\s*[•.*·]+\s*\d{4}\s*$/, '')
        cambios = {estado: 'en_proceso', recibio: null, titular, banco: null, cuenta: marca + ' •••• ' + u4, referencia: 'RV-' + codigo(4)}
    } else {
        const clabe = String(b.clabe || '').replace(/\s/g, '')
        if (!/^\d{18}$/.test(clabe)) errores.push('La CLABE debe tener 18 dígitos')
        else if (!clabeValida(clabe)) errores.push('La CLABE no es válida: revisa los dígitos con el cliente')
        const banco = BANCOS_CLABE[clabe.slice(0, 3)] || nombre(b.banco, 2, 60)
        if (!banco) errores.push('Escribe el banco de la cuenta')
        const titular = nombre(b.titular, 3, 100)
        if (!titular) errores.push('Escribe el nombre del titular de la cuenta')
        cambios = {estado: 'en_proceso', recibio: null, titular, banco, cuenta: 'CLABE •••• ' + clabe.slice(-4), referencia: 'SNK' + Date.now().toString().slice(-9) + codigo(2)}
    }
    if (errores.length) return res.status(400).json({errores})

    // Condicionado a 'pendiente': si dos cajas la procesan a la vez, solo una gana
    const [r] = await db.query(
        "UPDATE devoluciones SET estado = ?, recibio = ?, titular = ?, banco = ?, cuenta = ?, referencia = ?, procesada_por_id = ? WHERE id = ? AND estado = 'pendiente'",
        [cambios.estado, cambios.recibio, cambios.titular, cambios.banco, cambios.cuenta, cambios.referencia, req.user.id, id])
    if (!r.affectedRows) return res.status(409).json({errores: ['Otra caja ya procesó esta devolución']})
    avisar()
    res.json(await obtener(id))
})

// Banco simulado: confirma las devoluciones en proceso pasado el tiempo configurado
async function liquidar() {
    try {
        const [r] = await db.query("UPDATE devoluciones SET estado = 'completada' WHERE estado = 'en_proceso' AND procesada_en <= NOW() - INTERVAL ? SECOND", [SEGUNDOS_BANCO])
        if (r.affectedRows) avisar()
    } catch (error) { /* la BD no responde: se reintenta en el siguiente ciclo */ }
}
setInterval(liquidar, 10000).unref()

exports.comprobante = ticketController.pdf('Devolución no encontrada', async (req) => {
    const id = idPositivo(req.params.id)
    await liquidar()
    const d = id ? await obtener(id) : null
    return d && {ops: ticketController._ops.comprobanteDinero(d), titulo: 'Comprobante de devolución ' + d.folio, archivo: 'devolucion-' + d.folio + '.pdf'}
})
