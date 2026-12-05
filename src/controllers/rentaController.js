// Rentas de salon e inflables (en el local o a domicilio): registro con cobro, cancelacion, entrega, devolucion y comprobantes
const {db, llamar, transaccion, hoy, seguro: envolver} = require('../database/db')
const ticketController = require('./ticketController')
const mantenimiento = require('./mantenimientoController')
const devoluciones = require('./devolucionController')
const eventos = require('./eventoController')
const {centavos, pesos: dinero, idPositivo, texto, leerIds, fechaValida, agrupar} = require('../lib/util')
const {BANCOS, CUENTA_TRANSFERENCIA, METODO_TXT, leerPago} = require('../lib/pagos')
const canalCaja = require('../lib/realtime').canal('caja')
const seguro = envolver('rentas')

const MODALIDADES = ['con_alimentos', 'sin_alimentos', 'solo_inflables', 'domicilio']
const ETIQUETA_ESTADO = mantenimiento.ETIQUETA_ESTADO
const HORA_MIN = '08:00'
const HORA_MAX = '23:30'
const DURACION_MIN = 60
const DURACION_MAX = 720
const AVISO_INFLABLES = 'Los menores deben permanecer en todo momento bajo la supervisión de un adulto mientras utilicen los inflables. Respete las indicaciones del personal.'

const folio = (id) => 'R-' + String(id).padStart(4, '0')
const idDe = (req) => idPositivo(req.params.id)

// La direccion llega por campos y se guarda en una sola linea legible
function leerDireccion(d) {
    if (typeof d === 'string') { const t = texto(d, 10, 255); return t ? {errores: [], texto: t} : {errores: ['Ingresa la dirección de entrega (mínimo 10 caracteres)'], texto: null} }
    const x = d && typeof d === 'object' ? d : {}
    const errores = []
    const calle = texto(x.calle, 3, 100); if (!calle) errores.push('Dirección: escribe la calle')
    const numero = texto(x.numero, 1, 10); if (!numero || !/^(s\/?n|[0-9a-z][0-9a-z\- /]*)$/i.test(numero)) errores.push('Dirección: escribe el número exterior (o S/N)')
    const interior = x.interior ? texto(x.interior, 1, 10) : null; if (x.interior && String(x.interior).trim() && !interior) errores.push('Dirección: el número interior puede tener hasta 10 caracteres')
    const colonia = texto(x.colonia, 3, 80); if (!colonia) errores.push('Dirección: escribe la colonia')
    const cp = String(x.cp || '').trim(); if (cp && !/^\d{5}$/.test(cp)) errores.push('Dirección: el código postal debe tener 5 dígitos')
    const ciudad = texto(x.ciudad, 3, 60); if (!ciudad) errores.push('Dirección: escribe la ciudad')
    const refs = x.referencias ? texto(x.referencias, 1, 120) : null
    if (errores.length) return {errores, texto: null}
    const linea = [calle + ' ' + numero.toUpperCase().replace(/^SN$/, 'S/N') + (interior ? ' Int. ' + interior : ''), 'Col. ' + colonia, cp ? 'C.P. ' + cp : '', ciudad].filter(Boolean).join(', ') + (refs ? ' · Ref: ' + refs : '')
    return {errores, texto: linea.slice(0, 255)}
}

function aMinutos(h) {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(h || ''))
    return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

exports.catalogo = seguro(async (req, res) => {
    const [espacios] = await db.query('SELECT id, nombre, cuota_hora, capacidad, imagen, deposito FROM espacios WHERE activo = 1 ORDER BY id')
    const [paquetes] = await db.query('SELECT id, nombre, descripcion, precio, personas_max FROM paquetes_evento WHERE activo = 1 ORDER BY precio')
    const [inflables] = await db.query('SELECT id, nombre, precio, deposito, estado, imagen FROM inflables WHERE activo = 1 ORDER BY id')
    const contenido = await eventos.itemsDePaquetes(paquetes.map(p => p.id))
    res.json({
        bancos: BANCOS, cuenta_transferencia: CUENTA_TRANSFERENCIA,
        hoy: await hoy(),
        horario: {min: HORA_MIN, max: HORA_MAX, duracionMin: DURACION_MIN},
        espacios: espacios.map(e => ({id: e.id, nombre: e.nombre, cuota_hora: Number(e.cuota_hora), capacidad: e.capacidad, imagen: e.imagen, deposito: Number(e.deposito)})),
        paquetes: paquetes.map(p => ({id: p.id, nombre: p.nombre, descripcion: p.descripcion || '', precio: Number(p.precio), personas_max: p.personas_max, items: (contenido.get(p.id) || []).map(i => ({descripcion: i.descripcion, cantidad: i.cantidad}))})),
        inflables: inflables.map(i => ({id: i.id, nombre: i.nombre, precio: Number(i.precio), deposito: Number(i.deposito), estado: i.estado, imagen: i.imagen}))
    })
})

// Recursos ocupados en un horario. 'rentado' solo bloquea hoy; limpieza y mantenimiento bloquean cualquier fecha.
exports.disponibilidad = seguro(async (req, res) => {
    const {fecha, inicio, fin} = req.query
    const [fuera] = await db.query("SELECT id, estado FROM inflables WHERE activo = 1 AND estado <> 'disponible'")
    const no_disponibles = fuera.map(i => ({id: i.id, estado: i.estado}))
    const ini = aMinutos(inicio), fn = aMinutos(fin)
    if (!fechaValida(fecha) || ini === null || fn === null || fn <= ini) return res.json({espacios: [], inflables: [], no_disponibles})
    const [ocup] = await db.query('SELECT DISTINCT tipo, recurso_id FROM v_ocupacion WHERE fecha = ? AND hora_inicio < ? AND hora_fin > ?', [fecha, fin + ':00', inicio + ':00'])
    res.json({espacios: ocup.filter(o => o.tipo === 'espacio').map(o => o.recurso_id), inflables: ocup.filter(o => o.tipo === 'inflable').map(o => o.recurso_id), no_disponibles})
})

// El cobro se calcula siempre aqui (nunca se toma del navegador):
//   sin alimentos: cuota por hora x horas + inflables · con alimentos: precio del paquete (incluye el salon) + inflables
//   mas el deposito en garantia del salon y de cada inflable
async function validarReserva(b, usuario) {
    const errores = []
    const domicilio = b.modalidad === 'domicilio'
    const solo = b.modalidad === 'solo_inflables' || domicilio
    let cliente = null
    if (b.cliente_nombres !== undefined || b.cliente_apellidos !== undefined) {
        const nombres = texto(b.cliente_nombres, 2, 50), apellidos = texto(b.cliente_apellidos, 2, 60)
        if (!nombres) errores.push('Ingresa el nombre o nombres del cliente (2 a 50 caracteres)')
        if (!apellidos) errores.push('Ingresa los apellidos del cliente (2 a 60 caracteres)')
        if (nombres && apellidos) cliente = (nombres + ' ' + apellidos).slice(0, 100)
    } else {
        cliente = texto(b.cliente_nombre, 2, 80)
        if (!cliente) errores.push('Ingresa el nombre del cliente (2 a 80 caracteres)')
    }

    let telefono = null
    if (b.cliente_telefono !== undefined && b.cliente_telefono !== null && String(b.cliente_telefono).trim() !== '') {
        const digitos = String(b.cliente_telefono).replace(/[\s\-().+]/g, '')
        if (!/^\d{10,15}$/.test(digitos)) errores.push('El teléfono debe tener entre 10 y 15 dígitos')
        else telefono = digitos
    }
    if (!telefono && !errores.some(e => e.includes('teléfono'))) errores.push('Ingresa el teléfono del cliente (10 dígitos)')

    const hoyStr = await hoy()
    const fecha = String(b.fecha || '')
    if (!fechaValida(fecha)) errores.push('Selecciona una fecha válida')
    else if (fecha < hoyStr) errores.push('La fecha no puede ser anterior a hoy')
    else if (Number(fecha.slice(0, 4)) > Number(hoyStr.slice(0, 4)) + 2) errores.push('La fecha es demasiado lejana')

    const ini = aMinutos(b.hora_inicio), fin = aMinutos(b.hora_fin)
    if (ini === null || fin === null) errores.push('Selecciona la hora de inicio y de fin')
    else if (ini < aMinutos(HORA_MIN) || fin > aMinutos(HORA_MAX)) errores.push('El horario debe estar entre las ' + HORA_MIN + ' y las ' + HORA_MAX)
    else if (fin - ini < DURACION_MIN) errores.push('La renta debe durar al menos ' + DURACION_MIN / 60 + ' hora')
    else if (fin - ini > DURACION_MAX) errores.push('La renta no puede durar más de ' + DURACION_MAX / 60 + ' horas')

    const invitados = solo ? 0 : Number(b.invitados)
    if (!solo && (!Number.isInteger(invitados) || invitados < 1)) errores.push('Ingresa el número de invitados')

    if (!MODALIDADES.includes(b.modalidad)) errores.push("Elige la modalidad: 'Con alimentos', 'Sin alimentos', 'Solo inflables' o 'Inflables a domicilio'")
    let direccion = null
    if (domicilio) {
        const r = leerDireccion(b.direccion)
        errores.push(...r.errores)
        direccion = r.texto
    }
    const notas = String(b.notas || '').trim()
    if (notas.length > 255) errores.push('Las notas pueden tener hasta 255 caracteres')

    const idInflables = leerIds(b.inflables)
    if (idInflables === null) errores.push('Lista de inflables no válida')
    else if (solo && idInflables.length === 0) errores.push('Elige al menos un inflable para rentar')

    let espacio = null
    if (!solo) {
        const idEspacio = Number(b.espacio_id)
        const [espacios] = await db.query('SELECT id, nombre, cuota_hora, capacidad, deposito FROM espacios WHERE id = ? AND activo = 1', [Number.isInteger(idEspacio) ? idEspacio : 0])
        espacio = espacios[0]
        if (!espacio) errores.push('Elige el espacio a rentar')
        else if (Number.isInteger(invitados) && invitados > espacio.capacidad) errores.push('El espacio admite hasta ' + espacio.capacidad + ' personas')
    }

    let paquete = null
    const hayPaquete = b.paquete_id !== undefined && b.paquete_id !== null && b.paquete_id !== ''
    if (b.modalidad === 'con_alimentos') {
        const idPaquete = Number(b.paquete_id)
        if (!hayPaquete || !Number.isInteger(idPaquete)) errores.push('Elige un paquete para la modalidad con alimentos')
        else {
            const [filas] = await db.query('SELECT id, nombre, precio, personas_max FROM paquetes_evento WHERE id = ? AND activo = 1', [idPaquete])
            paquete = filas[0]
            if (!paquete) errores.push('El paquete elegido ya no está disponible')
            else if (Number.isInteger(invitados) && invitados > paquete.personas_max) errores.push('El ' + paquete.nombre + ' es para hasta ' + paquete.personas_max + ' personas')
        }
    } else if (hayPaquete) {
        errores.push('Solo la modalidad con alimentos lleva paquete')
    }

    let inflables = []
    if (idInflables && idInflables.length) {
        const [filas] = await db.query('SELECT id, nombre, precio, deposito FROM inflables WHERE activo = 1 AND id IN (?) ORDER BY id', [idInflables])
        if (filas.length !== idInflables.length) errores.push('Alguno de los inflables ya no está disponible')
        else inflables = filas
    }
    if (errores.length) return {errores}

    const minutos = fin - ini
    const cuotaEspacio = b.modalidad === 'sin_alimentos' ? Math.round(centavos(espacio.cuota_hora) * minutos / 60) : 0
    const precioPaquete = paquete ? centavos(paquete.precio) : 0
    const totalInflables = inflables.reduce((s, i) => s + centavos(i.precio), 0)
    const deposito = (espacio ? centavos(espacio.deposito || 0) : 0) + inflables.reduce((s, i) => s + centavos(i.deposito), 0)
    const total = cuotaEspacio + precioPaquete + totalInflables + deposito

    const lectura = leerPago(b.pago, total)
    if (lectura.errores.length) return {errores: lectura.errores, rechazo: lectura.rechazo}

    return {
        errores,
        datos: {
            cliente, telefono, fecha, inicio: b.hora_inicio, fin: b.hora_fin, invitados, modalidad: b.modalidad, pago: lectura.pago,
            notas: notas || null, espacio, paquete, inflables, atendidoPorId: usuario.id,
            cuotaEspacio, precioPaquete, totalInflables, deposito, direccion, domicilio, hoy: hoyStr, total
        }
    }
}

exports.crear = seguro(async (req, res) => {
    const {errores, datos: d, rechazo} = await validarReserva(req.body, req.user)
    if (errores.length) return res.status(rechazo ? 402 : 400).json({errores})

    const r = await transaccion(async (conn) => {
        // Bloquea espacio e inflables siempre en el mismo orden: dos cajas que cobren el mismo horario quedan en fila
        if (d.espacio) await conn.query('SELECT id FROM espacios WHERE id = ? FOR UPDATE', [d.espacio.id])
        if (d.inflables.length) {
            const [bloq] = await conn.query('SELECT id, nombre, estado FROM inflables WHERE id IN (?) ORDER BY id FOR UPDATE', [d.inflables.map(i => i.id)])
            const taller = bloq.find(i => i.estado === 'limpieza' || i.estado === 'mantenimiento')
            if (taller) return {error: 'El inflable «' + taller.nombre + '» está ' + ETIQUETA_ESTADO[taller.estado] + ': no se puede rentar hasta que mantenimiento lo marque disponible'}
            const fuera = d.fecha === d.hoy && bloq.find(i => i.estado === 'rentado')
            if (fuera) return {error: 'El inflable «' + fuera.nombre + '» está ' + ETIQUETA_ESTADO[fuera.estado] + ' y no estará disponible hoy'}
        }
        // Con los recursos ya bloqueados, esta lectura de choques es definitiva
        const [[c]] = await conn.query(
            "SELECT tipo, recurso, reservacion_id, TIME_FORMAT(hora_inicio, '%H:%i') AS ini, TIME_FORMAT(hora_fin, '%H:%i') AS fin FROM v_ocupacion " +
            "WHERE fecha = ? AND hora_inicio < ? AND hora_fin > ? AND ((tipo = 'espacio' AND recurso_id = ?) OR (tipo = 'inflable' AND recurso_id IN (?))) ORDER BY tipo = 'inflable' LIMIT 1",
            [d.fecha, d.fin + ':00', d.inicio + ':00', d.espacio ? d.espacio.id : 0, d.inflables.length ? d.inflables.map(i => i.id) : [0]])
        if (c) return {error: c.tipo === 'espacio'
            ? 'El espacio «' + d.espacio.nombre + '» ya está reservado de ' + c.ini + ' a ' + c.fin + ' (' + folio(c.reservacion_id) + ')'
            : 'El inflable «' + c.recurso + '» ya está rentado en ese horario'}

        // Total, cambio y estado del deposito son columnas calculadas por MySQL
        const [ins] = await conn.query(
            'INSERT INTO reservaciones (cliente_nombre, cliente_telefono, fecha, hora_inicio, hora_fin, invitados, modalidad, espacio_id, cuota_espacio, paquete_id, precio_paquete, total_inflables, metodo_pago, pago_referencia, pago_info, monto_recibido, notas, atendido_por_id, direccion, deposito) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [d.cliente, d.telefono, d.fecha, d.inicio + ':00', d.fin + ':00', d.invitados, d.modalidad, d.espacio ? d.espacio.id : null, d.cuotaEspacio / 100,
             d.paquete ? d.paquete.id : null, d.precioPaquete / 100, d.totalInflables / 100,
             d.pago.metodo, d.pago.referencia, d.pago.info, d.pago.recibido, d.notas, d.atendidoPorId,
             d.direccion, d.deposito / 100])
        if (d.inflables.length) {
            await conn.query('INSERT INTO reservacion_inflables (reservacion_id, inflable_id, precio) VALUES ?', [d.inflables.map(i => [ins.insertId, i.id, Number(i.precio)])])
        }
        return {id: ins.insertId}
    })
    if (r.error) return res.status(409).json({errores: [r.error]})
    if (d.paquete) eventos.avisar({reservacion_id: r.id, nuevo: true})
    res.status(201).json({id: r.id, folio: folio(r.id), total: d.total / 100, deposito: d.deposito / 100, pago_info: d.pago.info, cambio: d.pago.cambio})
})

// Inflables y contenido del paquete en lote: siempre 3 consultas sin importar cuantas rentas haya
async function conInflables(filas) {
    if (!filas.length) return []
    const [inf] = await db.query('SELECT reservacion_id, nombre, precio FROM v_reservacion_inflables WHERE reservacion_id IN (?) ORDER BY id', [filas.map(f => f.id)])
    const conComanda = filas.filter(f => f.comanda_id)
    const [cit] = conComanda.length ? await db.query('SELECT comanda_id, descripcion, cantidad FROM evento_comanda_items WHERE comanda_id IN (?) ORDER BY orden, id', [conComanda.map(f => f.comanda_id)]) : [[]]
    const infPor = agrupar(inf, 'reservacion_id'), itemsPor = agrupar(cit, 'comanda_id')
    const num = (v) => v === null ? null : Number(v)
    return filas.map(f => ({
        id: f.id, folio: f.folio, cliente: f.cliente_nombre, telefono: f.cliente_telefono, fecha: f.fecha, inicio: f.inicio, fin: f.fin,
        invitados: f.invitados, modalidad: f.modalidad, espacio: f.espacio_nombre, cuota_espacio: Number(f.cuota_espacio), paquete: f.paquete_nombre,
        precio_paquete: Number(f.precio_paquete), total_inflables: Number(f.total_inflables), total: Number(f.total), metodo_pago: f.metodo_pago,
        pago_referencia: f.pago_referencia, pago_info: f.pago_info, monto_recibido: num(f.monto_recibido), cambio: num(f.cambio), espacio_id: f.espacio_id,
        notas: f.notas, estado: f.estado, atendido_por: f.atendido_por, emitido: f.emitido,
        direccion: f.direccion, deposito: Number(f.deposito), deposito_estado: f.deposito_estado, penalizacion: Number(f.penalizacion), penalizacion_motivo: f.penalizacion_motivo,
        reembolso: num(f.reembolso), entregado: f.entregado, entregado_por: f.entregado_por, devuelto: f.devuelto, devuelto_por: f.devuelto_por, toca_entrega: f.toca_entrega === 1,
        inflables: (infPor.get(f.id) || []).map(i => ({nombre: i.nombre, precio: Number(i.precio)})),
        comanda: f.comanda_id ? {estado: f.comanda_estado, items: (itemsPor.get(f.comanda_id) || []).map(i => ({descripcion: i.descripcion, cantidad: i.cantidad}))} : null
    }))
}

// De hoy en adelante mas las que siguen en curso; con ?historial=1 incluye los ultimos 60 dias
exports.listar = seguro(async (req, res) => {
    const dias = req.query.historial === '1' ? 60 : 0
    const [filas] = await db.query("SELECT * FROM v_reservaciones WHERE dia >= CURDATE() - INTERVAL ? DAY OR estado = 'en_curso' ORDER BY dia, h_inicio, id LIMIT 300", [dias])
    res.set('Cache-Control', 'no-store')
    res.json(await conInflables(filas))
})

// sp_cancelar_renta: cancela, retira la comanda de cocina y crea la devolucion del total
exports.cancelar = seguro(async (req, res) => {
    const id = idDe(req)
    if (!id) return res.status(400).json({errores: ['Reservación no válida']})
    const motivo = String(req.body.motivo || '').trim().slice(0, 255)
    const r = await llamar('sp_cancelar_renta', [id, motivo, req.user.id])
    canalCaja.difundir('devolucion', {})
    if (r.comanda_cancelada) eventos.avisar({reservacion_id: id, estado: 'cancelada'})
    res.json({id, devolucion: r.devolucion_id ? await devoluciones.obtener(r.devolucion_id) : null})
})

const fechaLargaDe = (f) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('es-MX', {timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}) }
async function cargarReserva(req) {
    const id = idDe(req)
    const [filas] = id ? await db.query('SELECT * FROM v_reservaciones WHERE id = ?', [id]) : [[]]
    if (!filas.length) return null
    return (await conInflables(filas))[0]
}

exports.ticket = async (req, res) => {
    try {
        const r = await cargarReserva(req)
        if (!r) return res.status(404).render('404')
        res.set('Cache-Control', 'no-store')
        res.render('ticket', {
            r, dinero, fechaLarga: fechaLargaDe(r.fecha), modalidadTxt: ticketController.MODALIDAD_TXT[r.modalidad], pagoTxt: METODO_TXT[r.metodo_pago],
            aviso: r.inflables.length ? AVISO_INFLABLES : null
        })
    } catch (error) {
        console.log('Error al generar el ticket: ' + error)
        res.status(500).send('No se pudo generar el ticket')
    }
}

exports.comprobanteRenta = ticketController.pdf('Reservación no encontrada', async (req) => {
    const r = await cargarReserva(req)
    return r && {ops: ticketController._ops.comprobanteRenta(r, fechaLargaDe(r.fecha), r.inflables.length ? AVISO_INFLABLES : null), titulo: 'Comprobante de pago ' + r.folio, archivo: 'comprobante-' + r.folio + '.pdf'}
})

exports.calendario = seguro(async (req, res) => {
    const mes = String(req.query.mes || '')
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({errores: ['Mes no válido (usa AAAA-MM)']})
    const inicio = mes + '-01'
    const [filas] = await db.query("SELECT * FROM v_reservaciones WHERE estado IN ('confirmada', 'en_curso') AND dia >= ? AND dia < ? + INTERVAL 1 MONTH ORDER BY dia, h_inicio, id", [inicio, inicio])
    const lista = await conInflables(filas)
    const [[{n}]] = await db.query('SELECT COUNT(*) AS n FROM espacios WHERE activo = 1')
    const dias = {}
    for (const r of lista) {
        (dias[r.fecha] = dias[r.fecha] || []).push({
            id: r.id, folio: r.folio, cliente: r.cliente, inicio: r.inicio, fin: r.fin, espacio_id: r.espacio_id, espacio: r.espacio, modalidad: r.modalidad,
            invitados: r.invitados, total: r.total, inflables: r.inflables.map(i => i.nombre)
        })
    }
    res.set('Cache-Control', 'no-store')
    res.json({mes, hoy: await hoy(), minutosPorEspacio: aMinutos(HORA_MAX) - aMinutos(HORA_MIN), espacios: n, dias})
})

// Entrega a domicilio: renta en curso e inflables 'rentado' (sp_entregar_renta)
exports.entregar = seguro(async (req, res) => {
    const id = idDe(req)
    if (!id) return res.status(400).json({errores: ['Reservación no válida']})
    const r = await llamar('sp_entregar_renta', [id, req.user.id])
    mantenimiento.avisar()
    res.json(r)
})

// sp_devolver_renta: finaliza la renta, manda los inflables a limpieza (o a mantenimiento los danados),
// reembolsa el deposito menos la multa y genera el cobro de tiempo extra si se paso de la hora
exports.devolver = seguro(async (req, res) => {
    const id = idDe(req)
    if (!id) return res.status(400).json({errores: ['Reservación no válida']})
    const b = req.body
    const pen = b.penalizacion === undefined || b.penalizacion === null || b.penalizacion === '' ? 0 : centavos(b.penalizacion)
    if (!Number.isFinite(pen) || pen < 0) return res.status(400).json({errores: ['La multa no es válida']})
    const motivo = texto(b.motivo, 3, 255)
    if (pen > 0 && !motivo) return res.status(400).json({errores: ['Describe el motivo de la multa (daños, faltantes…)']})
    const danados = leerIds(b.danados)
    if (danados === null) return res.status(400).json({errores: ['La revisión de los inflables no es válida']})
    const nota = String(b.nota || '').trim().slice(0, 200)
    if (danados.length && nota.length < 3) return res.status(400).json({errores: ['Describe el daño para mantenimiento (mínimo 3 caracteres)']})
    const r = await llamar('sp_devolver_renta', [id, pen / 100, pen > 0 ? motivo : null, danados.join(','), nota || null, req.user.id])
    mantenimiento.avisar()
    if (r.devolucion_id) canalCaja.difundir('devolucion', {})
    if (r.extra_id) canalCaja.difundir('extra', {id: r.extra_id})
    res.json({id, folio: r.folio, deposito: Number(r.deposito), penalizacion: Number(r.penalizacion), reembolso: Number(r.reembolso), devolucion: r.devolucion_id ? await devoluciones.obtener(r.devolucion_id) : null,
        extra: r.extra_id ? {id: r.extra_id, minutos: Number(r.minutos_excedidos), sugerido: Number(r.extra_sugerido)} : null, danados: danados.length})
})

exports.listarInflables = seguro(async (req, res) => {
    const [inflables] = await db.query('SELECT id, nombre, precio, deposito, imagen, estado, desde FROM v_inflables_estado WHERE activo = 1 ORDER BY id')
    const [hist] = await db.query('SELECT inflable_nombre, estado_anterior, estado_nuevo, motivo, folio, usuario, cuando FROM v_inflable_historial ORDER BY id DESC LIMIT 40')
    const [filas] = await db.query("SELECT * FROM v_reservaciones WHERE modalidad = 'domicilio' AND estado IN ('confirmada', 'en_curso') ORDER BY dia, h_inicio, id LIMIT 100")
    res.set('Cache-Control', 'no-store')
    res.json({
        inflables: inflables.map(i => ({id: i.id, nombre: i.nombre, precio: Number(i.precio), deposito: Number(i.deposito), imagen: i.imagen, estado: i.estado, desde: i.desde})),
        historial: hist.map(mantenimiento.historialApi),
        domicilio: await conInflables(filas)
    })
})

exports.comprobanteDevolucion = ticketController.pdf('Devolución no encontrada', async (req) => {
    const r = await cargarReserva(req)
    return r && r.estado === 'finalizada' && {ops: ticketController._ops.comprobanteDevolucion(r, fechaLargaDe(r.fecha)), titulo: 'Comprobante de devolucion ' + r.folio, archivo: 'devolucion-' + r.folio + '.pdf'}
})
