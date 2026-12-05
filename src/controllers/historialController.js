// Historiales del panel admin: rango de fechas inclusive, busqueda, filtros, paginacion y exportacion CSV
const {db, seguro: envolver} = require('../database/db')
const {idPositivo, fechaValida, patronLike} = require('../lib/util')
const {METODO_TXT} = require('../lib/pagos')
const ticketController = require('./ticketController')

const POR_PAGINA = 25
const MAX_CSV = 5000
const seguro = envolver('historiales', 'No se pudo cargar el historial. Intenta de nuevo.')

// Por defecto: ultimos 7 dias
async function leerFiltros(q) {
    const [[r]] = await db.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS h, DATE_FORMAT(CURDATE() - INTERVAL 6 DAY, '%Y-%m-%d') AS s")
    let desde = fechaValida(q.desde) ? q.desde : r.s
    let hasta = fechaValida(q.hasta) ? q.hasta : r.h
    if (hasta < desde) [desde, hasta] = [hasta, desde]
    const pagina = Math.max(1, Math.min(10000, Number.parseInt(q.pagina, 10) || 1))
    const buscar = String(q.q || '').trim().slice(0, 60)
    return {desde, hasta, pagina, buscar, csv: q.formato === 'csv', hoy: r.h}
}

// Un texto que empieza con = + - @ se abriria en Excel como formula: se antepone un apostrofo
function celda(v) {
    let t = v === null || v === undefined ? '' : String(v)
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t
    return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t
}

// JSON paginado o CSV completo (con BOM para que Excel respete los acentos)
async function responder(res, f, {sqlBase, params, orden, columnas, mapa, resumen, nombre}) {
    if (f.csv) {
        const [filas] = await db.query(sqlBase + ' ORDER BY ' + orden + ' LIMIT ' + MAX_CSV, params)
        const lineas = [columnas.map(c => c[1]).join(',')].concat(filas.map(mapa).map(o => columnas.map(c => celda(o[c[0]])).join(',')))
        res.set({'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + nombre + '-' + f.desde + '_a_' + f.hasta + '.csv"', 'Cache-Control': 'no-store'})
        return res.send('﻿' + lineas.join('\r\n'))
    }
    const [[{n}]] = await db.query('SELECT COUNT(*) AS n FROM (' + sqlBase + ') t', params)
    const [filas] = await db.query(sqlBase + ' ORDER BY ' + orden + ' LIMIT ? OFFSET ?', [...params, POR_PAGINA, (f.pagina - 1) * POR_PAGINA])
    res.set('Cache-Control', 'no-store')
    res.json({desde: f.desde, hasta: f.hasta, hoy: f.hoy, pagina: f.pagina, por_pagina: POR_PAGINA, total: Number(n), resumen, filas: filas.map(mapa)})
}
const num = (v) => v === null || v === undefined ? 0 : Number(v)

exports.resumen = seguro(async (req, res) => {
    const [[v]] = await db.query('SELECT * FROM v_resumen_hoy')
    const [serie] = await db.query('SELECT dia, pedidos, total FROM v_ventas_7dias ORDER BY dia')
    const [top] = await db.query('SELECT nombre, combo, piezas, total FROM v_top_productos_7dias ORDER BY piezas DESC, total DESC LIMIT 5')
    const [[p]] = await db.query(`SELECT
        (SELECT COUNT(*) FROM devoluciones WHERE estado = 'pendiente') AS devoluciones,
        (SELECT COUNT(*) FROM cobros_extra WHERE estado = 'pendiente') AS extras,
        (SELECT COUNT(*) FROM reservaciones WHERE fecha = CURDATE() AND estado IN ('confirmada', 'en_curso')) AS rentas_hoy,
        (SELECT COUNT(*) FROM reservaciones WHERE estado = 'en_curso' AND TIMESTAMP(fecha, hora_fin) < NOW() - INTERVAL 10 MINUTE) AS rentas_vencidas`)
    res.set('Cache-Control', 'no-store')
    res.json({
        hoy: v.hoy,
        ventas: {total: num(v.ventas_total), pedidos: num(v.ventas_n), ticket: num(v.ventas_n) ? num(v.ventas_total) / num(v.ventas_n) : 0, ayer: num(v.ayer_total), extras: num(v.extras_hoy)},
        ahora: {por_cobrar: num(v.por_cobrar), en_cocina: num(v.en_cocina)},
        reembolsos: {n: num(v.reemb_n), total: num(v.reemb_total)},
        rentas_proximas: num(v.rentas_proximas),
        inflables: {limpieza: num(v.inflables_limpieza), mantenimiento: num(v.inflables_mantenimiento)},
        combos_vigentes: num(v.combos_vigentes),
        serie: serie.map(d => ({dia: d.dia, pedidos: num(d.pedidos), total: num(d.total)})),
        top: top.map(t => ({nombre: t.nombre, combo: t.combo === 1, piezas: num(t.piezas), total: num(t.total)})),
        pendientes: {devoluciones: num(p.devoluciones), extras: num(p.extras), rentas_vencidas: num(p.rentas_vencidas)},
        rentas_hoy: num(p.rentas_hoy)
    })
})

const ESTADO_VENTA = {pagado: 'Pagado', reembolsado: 'Reembolsado', cancelado: 'Cancelado sin pago', pendiente: 'Por cobrar'}
const COCINA = {pendiente: 'En espera', en_preparacion: 'En preparación', listo: 'Listo', entregado: 'Entregado', cancelado: 'Cancelado'}
exports.ventas = seguro(async (req, res) => {
    const f = await leerFiltros(req.query)
    const where = ['p.fecha_venta >= ? AND p.fecha_venta < ? + INTERVAL 1 DAY'], params = [f.desde, f.hasta]
    if (ESTADO_VENTA[req.query.estado]) { where.push('p.pago_estado = ?'); params.push(req.query.estado) }
    if (METODO_TXT[req.query.metodo]) { where.push('p.metodo_pago = ?'); params.push(req.query.metodo) }
    if (f.buscar) { where.push("(p.cliente_nombre LIKE ? OR LPAD(p.id, 4, '0') LIKE ? OR p.cobrado_por LIKE ?)"); const b = patronLike(f.buscar.replace(/^#/, '')); params.push(b, b, b) }
    const sqlBase = "SELECT p.id, fn_folio('#', p.id) AS folio, p.cliente_nombre, p.destino, p.mesa, p.total, p.estado, p.pago_estado, p.metodo_pago, p.pago_info, p.cobrado_por, p.cancelado_por, p.cancelacion_motivo, p.reembolso, " +
        "DATE_FORMAT(p.creado_en, '%d/%m/%Y %H:%i') AS creado, DATE_FORMAT(p.pagado_en, '%d/%m/%Y %H:%i') AS pagado,  p.fecha_venta AS orden_fecha, " +
        "(SELECT COALESCE(SUM(d.cantidad), 0) FROM pedido_detalle d WHERE d.pedido_id = p.id) AS piezas FROM v_pedidos p WHERE " + where.join(' AND ')
    const [[s]] = await db.query("SELECT SUM(pago_estado = 'pagado') AS pagados, COALESCE(SUM(CASE WHEN pago_estado = 'pagado' THEN total END), 0) AS netas, SUM(pago_estado = 'reembolsado') AS reemb_n, COALESCE(SUM(CASE WHEN pago_estado = 'reembolsado' THEN reembolso END), 0) AS reemb_total, SUM(pago_estado = 'cancelado') AS cancelados FROM pedidos WHERE fecha_venta >= ? AND fecha_venta < ? + INTERVAL 1 DAY", [f.desde, f.hasta])
    const [met] = await db.query("SELECT metodo_pago AS metodo, COUNT(*) AS n, SUM(total) AS total FROM pedidos WHERE pago_estado = 'pagado' AND pagado_en >= ? AND pagado_en < ? + INTERVAL 1 DAY GROUP BY metodo_pago ORDER BY total DESC", [f.desde, f.hasta])
    await responder(res, f, {
        sqlBase, params, orden: 'orden_fecha DESC, id DESC', nombre: 'ventas',
        resumen: {netas: num(s.netas), pagados: num(s.pagados), ticket: num(s.pagados) ? num(s.netas) / num(s.pagados) : 0, reembolsos: num(s.reemb_n), reembolsado: num(s.reemb_total), cancelados: num(s.cancelados),
            metodos: met.map(m => ({metodo: m.metodo, n: Number(m.n), total: num(m.total)}))},
        columnas: [['folio', 'Folio'], ['fecha', 'Fecha'], ['cliente', 'Cliente'], ['destino_txt', 'Destino'], ['piezas', 'Productos'], ['total', 'Total'], ['estado_txt', 'Estado'], ['cocina_txt', 'Cocina'], ['metodo', 'Forma de pago'], ['pago_info', 'Detalle de pago'], ['cobrado_por', 'Cobró'], ['cancelado_por', 'Canceló'], ['motivo', 'Motivo']],
        mapa: (p) => ({
            id: p.id, folio: p.folio, fecha: p.pagado || p.creado, cliente: p.cliente_nombre, destino: p.destino, mesa: p.mesa, destino_txt: p.destino === 'comedor' ? 'Comedor · Mesa ' + p.mesa : 'Para llevar',
            piezas: Number(p.piezas), total: num(p.total), estado: p.pago_estado, estado_txt: ESTADO_VENTA[p.pago_estado], cocina: p.estado, cocina_txt: p.pago_estado === 'pagado' ? COCINA[p.estado] : '',
            metodo: p.metodo_pago || '', pago_info: p.pago_info || '', cobrado_por: p.cobrado_por || '', cancelado_por: p.cancelado_por || '', motivo: p.cancelacion_motivo || '', reembolso: p.reembolso === null ? null : num(p.reembolso)
        })
    })
})

exports.venta = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    const [p] = id ? await ticketController.obtenerPedidos('id = ?', [id]) : []
    if (!p) return res.status(404).json({errores: ['El pedido no existe']})
    res.json(p)
})

const MODALIDAD = {con_alimentos: 'Con alimentos', sin_alimentos: 'Sin alimentos', solo_inflables: 'Solo inflables', domicilio: 'A domicilio'}
const ESTADO_RENTA = {confirmada: 'Confirmada', en_curso: 'En curso', finalizada: 'Finalizada', cancelada: 'Cancelada'}
exports.rentas = seguro(async (req, res) => {
    const f = await leerFiltros(req.query)
    const where = ['r.fecha BETWEEN ? AND ?'], params = [f.desde, f.hasta]
    if (ESTADO_RENTA[req.query.estado]) { where.push('r.estado = ?'); params.push(req.query.estado) }
    if (MODALIDAD[req.query.modalidad]) { where.push('r.modalidad = ?'); params.push(req.query.modalidad) }
    if (f.buscar) { where.push("(r.cliente_nombre LIKE ? OR LPAD(r.id, 4, '0') LIKE ? OR r.cliente_telefono LIKE ?)"); const b = patronLike(f.buscar.replace(/^R-/i, '')); params.push(b, b, b) }
    const sqlBase = "SELECT r.id, fn_folio('R-', r.id) AS folio, r.cliente_nombre, r.cliente_telefono, DATE_FORMAT(r.fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin, r.modalidad, e.nombre AS espacio_nombre, pq.nombre AS paquete_nombre, r.invitados, r.total, r.deposito, r.deposito_estado, r.penalizacion, r.reembolso, r.estado, r.metodo_pago, ua.nombre AS atendido_por, r.direccion, " +
        "DATE_FORMAT(r.creado_en, '%d/%m/%Y %H:%i') AS registrada, (SELECT GROUP_CONCAT(ri.nombre ORDER BY ri.id SEPARATOR ', ') FROM v_reservacion_inflables ri WHERE ri.reservacion_id = r.id) AS inflables " +
        "FROM reservaciones r LEFT JOIN espacios e ON e.id = r.espacio_id LEFT JOIN paquetes_evento pq ON pq.id = r.paquete_id LEFT JOIN usuarios ua ON ua.id = r.atendido_por_id WHERE " + where.join(' AND ')
    const [[s]] = await db.query("SELECT SUM(estado <> 'cancelada') AS rentas, SUM(estado = 'cancelada') AS canceladas, COALESCE(SUM(CASE WHEN estado <> 'cancelada' THEN total - deposito + penalizacion END), 0) AS ingresos, COALESCE(SUM(CASE WHEN deposito_estado = 'retenido' AND estado <> 'cancelada' THEN deposito END), 0) AS retenido, COALESCE(SUM(penalizacion), 0) AS penalizaciones, " +
        "(SELECT COALESCE(SUM(e.monto), 0) FROM cobros_extra e JOIN reservaciones x ON x.id = e.reservacion_id WHERE e.estado = 'cobrado' AND x.fecha BETWEEN ? AND ?) AS tiempo_extra FROM reservaciones WHERE fecha BETWEEN ? AND ?", [f.desde, f.hasta, f.desde, f.hasta])
    await responder(res, f, {
        sqlBase, params, orden: 'r.fecha DESC, r.hora_inicio DESC, r.id DESC', nombre: 'rentas',
        resumen: {rentas: num(s.rentas), canceladas: num(s.canceladas), ingresos: num(s.ingresos) + num(s.tiempo_extra), retenido: num(s.retenido), penalizaciones: num(s.penalizaciones), tiempo_extra: num(s.tiempo_extra)},
        columnas: [['folio', 'Folio'], ['fecha', 'Fecha del evento'], ['horario', 'Horario'], ['cliente', 'Cliente'], ['telefono', 'Teléfono'], ['modalidad_txt', 'Modalidad'], ['lugar', 'Espacio / dirección'], ['inflables', 'Inflables'], ['total', 'Total cobrado'], ['deposito', 'Depósito'], ['penalizacion', 'Multa'], ['estado_txt', 'Estado'], ['atendido_por', 'Atendió'], ['registrada', 'Registrada']],
        mapa: (r) => ({
            id: r.id, folio: r.folio, fecha: r.fecha, horario: r.inicio + '–' + r.fin, cliente: r.cliente_nombre, telefono: r.cliente_telefono || '', modalidad: r.modalidad, modalidad_txt: MODALIDAD[r.modalidad],
            lugar: r.espacio_nombre ? r.espacio_nombre + (r.invitados ? ' · ' + r.invitados + ' invitados' : '') : (r.direccion || 'Sin salón'), paquete: r.paquete_nombre || '', inflables: r.inflables || '',
            total: num(r.total), deposito: num(r.deposito), deposito_estado: r.deposito_estado, penalizacion: num(r.penalizacion), reembolso: r.reembolso === null ? null : num(r.reembolso),
            estado: r.estado, estado_txt: ESTADO_RENTA[r.estado], metodo: r.metodo_pago, atendido_por: r.atendido_por, registrada: r.registrada
        })
    })
})

const TXT_INF = {disponible: 'Disponible', rentado: 'Rentado', limpieza: 'Limpieza', mantenimiento: 'Mantenimiento'}
exports.inflables = seguro(async (req, res) => {
    const f = await leerFiltros(req.query)
    const where = ['e.creado_en >= ? AND e.creado_en < ? + INTERVAL 1 DAY'], params = [f.desde, f.hasta]
    if (TXT_INF[req.query.estado]) { where.push('e.estado_nuevo = ?'); params.push(req.query.estado) }
    if (f.buscar) { where.push('(e.inflable_nombre LIKE ? OR e.usuario LIKE ? OR e.motivo LIKE ?)'); const b = patronLike(f.buscar); params.push(b, b, b) }
    const sqlBase = 'SELECT e.id, e.inflable_nombre, e.estado_anterior, e.estado_nuevo, e.motivo, e.folio, e.usuario, e.cuando FROM v_inflable_historial e WHERE ' + where.join(' AND ')
    const [cuentas] = await db.query('SELECT estado_nuevo AS estado, COUNT(*) AS n FROM inflable_estados WHERE creado_en >= ? AND creado_en < ? + INTERVAL 1 DAY GROUP BY estado_nuevo', [f.desde, f.hasta])
    const c = Object.fromEntries(cuentas.map(x => [x.estado, Number(x.n)]))
    await responder(res, f, {
        sqlBase, params, orden: 'e.id DESC', nombre: 'inflables',
        resumen: {cambios: cuentas.reduce((s, x) => s + Number(x.n), 0), rentados: c.rentado || 0, limpiezas: c.limpieza || 0, mantenimientos: c.mantenimiento || 0, liberados: c.disponible || 0},
        columnas: [['cuando', 'Fecha'], ['inflable', 'Inflable'], ['anterior_txt', 'Estado anterior'], ['nuevo_txt', 'Estado nuevo'], ['motivo', 'Motivo'], ['folio', 'Renta'], ['usuario', 'Registró']],
        mapa: (e) => ({id: e.id, cuando: e.cuando, inflable: e.inflable_nombre, anterior: e.estado_anterior, anterior_txt: e.estado_anterior ? TXT_INF[e.estado_anterior] : '', nuevo: e.estado_nuevo, nuevo_txt: TXT_INF[e.estado_nuevo], motivo: e.motivo || '', folio: e.folio || '', usuario: e.usuario})
    })
})

const DEV_ESTADO = {pendiente: 'Por procesar', en_proceso: 'En proceso', completada: 'Completada'}
exports.devoluciones = seguro(async (req, res) => {
    const f = await leerFiltros(req.query)
    const where = ['d.creado_en >= ? AND d.creado_en < ? + INTERVAL 1 DAY'], params = [f.desde, f.hasta]
    if (DEV_ESTADO[req.query.estado]) { where.push('d.estado = ?'); params.push(req.query.estado) }
    if (METODO_TXT[req.query.metodo]) { where.push('d.metodo = ?'); params.push(req.query.metodo) }
    if (f.buscar) { where.push("(d.cliente_nombre LIKE ? OR d.concepto LIKE ? OR LPAD(d.id, 4, '0') LIKE ? OR d.referencia LIKE ?)"); const b = patronLike(f.buscar.replace(/^DV-/i, '')); params.push(b, b, b, b) }
    const sqlBase = 'SELECT d.id, d.folio, d.concepto, d.cliente_nombre, d.monto, d.metodo, d.estado, d.pago_original, d.titular, d.banco, d.cuenta, d.recibio, d.referencia, d.motivo, d.solicitada_por, d.procesada_por, ' +
        'd.creada, d.completada FROM v_devoluciones d WHERE ' + where.join(' AND ')
    const [[s]] = await db.query("SELECT COUNT(*) AS n, COALESCE(SUM(monto), 0) AS total, SUM(estado = 'pendiente') AS pendientes, SUM(estado = 'en_proceso') AS en_proceso FROM devoluciones WHERE creado_en >= ? AND creado_en < ? + INTERVAL 1 DAY", [f.desde, f.hasta])
    const [met] = await db.query('SELECT metodo, COUNT(*) AS n, SUM(monto) AS total FROM devoluciones WHERE creado_en >= ? AND creado_en < ? + INTERVAL 1 DAY GROUP BY metodo ORDER BY total DESC', [f.desde, f.hasta])
    await responder(res, f, {
        sqlBase, params, orden: 'd.id DESC', nombre: 'devoluciones',
        resumen: {n: num(s.n), total: num(s.total), pendientes: num(s.pendientes), en_proceso: num(s.en_proceso), metodos: met.map(m => ({metodo: m.metodo, n: Number(m.n), total: num(m.total)}))},
        columnas: [['folio', 'Folio'], ['creada', 'Solicitada'], ['concepto', 'Concepto'], ['cliente', 'Cliente'], ['monto', 'Monto'], ['metodo_txt', 'Forma'], ['pago_original', 'Pago original'], ['destino', 'Devuelto a'], ['referencia', 'Referencia'], ['estado_txt', 'Estado'], ['completada', 'Completada'], ['motivo', 'Motivo'], ['solicitada_por', 'Solicitó'], ['procesada_por', 'Procesó']],
        mapa: (d) => ({
            id: d.id, folio: d.folio, creada: d.creada, concepto: d.concepto, cliente: d.cliente_nombre, monto: num(d.monto), metodo: d.metodo, metodo_txt: METODO_TXT[d.metodo], pago_original: d.pago_original || '',
            destino: d.estado === 'pendiente' ? '' : d.metodo === 'efectivo' ? 'Entregado a ' + (d.recibio || d.cliente_nombre) : d.metodo === 'tarjeta' ? (d.cuenta || 'Misma tarjeta') + (d.titular ? ' · ' + d.titular : '') : [d.banco, d.cuenta, d.titular].filter(Boolean).join(' · ') || 'Cuenta de origen',
            referencia: d.referencia || '', estado: d.estado, estado_txt: DEV_ESTADO[d.estado], completada: d.completada || '', motivo: d.motivo || '', solicitada_por: d.solicitada_por || '', procesada_por: d.procesada_por || ''
        })
    })
})

const ROL_TXT = {admin: 'Administrador', cajero: 'Caja', cocina: 'Cocina', mantenimiento: 'Mantenimiento'}
exports.actividad = seguro(async (req, res) => {
    const f = await leerFiltros(req.query)
    const where = ['b.creado_en >= ? AND b.creado_en < ? + INTERVAL 1 DAY'], params = [f.desde, f.hasta]
    if (['acceso', 'configuracion'].includes(req.query.tipo)) { where.push('b.tipo = ?'); params.push(req.query.tipo) }
    if (req.query.tipo === 'fallidos') where.push("b.accion = 'Intento fallido'")
    if (f.buscar) { where.push('(b.usuario LIKE ? OR b.accion LIKE ? OR b.detalle LIKE ?)'); const b = patronLike(f.buscar); params.push(b, b, b) }
    const sqlBase = "SELECT b.id, b.usuario, b.rol, b.tipo, b.accion, b.detalle, b.ip, DATE_FORMAT(b.creado_en, '%d/%m/%Y %H:%i') AS cuando FROM v_bitacora b WHERE " + where.join(' AND ')
    const [[s]] = await db.query("SELECT SUM(accion = 'Inicio de sesión') AS accesos, SUM(accion = 'Intento fallido') AS fallidos, SUM(tipo = 'configuracion') AS cambios, COUNT(DISTINCT CASE WHEN accion = 'Inicio de sesión' THEN usuario_id END) AS personas FROM bitacora WHERE creado_en >= ? AND creado_en < ? + INTERVAL 1 DAY", [f.desde, f.hasta])
    await responder(res, f, {
        sqlBase, params, orden: 'b.id DESC', nombre: 'actividad',
        resumen: {accesos: num(s.accesos), fallidos: num(s.fallidos), cambios: num(s.cambios), personas: num(s.personas)},
        columnas: [['cuando', 'Fecha'], ['usuario', 'Usuario'], ['rol_txt', 'Rol'], ['tipo_txt', 'Tipo'], ['accion', 'Acción'], ['detalle', 'Detalle'], ['ip', 'IP']],
        mapa: (b) => ({id: b.id, cuando: b.cuando, usuario: b.usuario, rol: b.rol, rol_txt: ROL_TXT[b.rol] || '', tipo: b.tipo, tipo_txt: b.tipo === 'acceso' ? 'Acceso' : 'Configuración', accion: b.accion, detalle: b.detalle || '', ip: b.ip || ''})
    })
})
