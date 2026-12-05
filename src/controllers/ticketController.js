// Tickets y comprobantes en PDF, escritos directamente sin dependencias
const crypto = require('crypto')
const {db} = require('../database/db')
const {pesos: dinero, idPositivo, agrupar} = require('../lib/util')
const {METODO_TXT} = require('../lib/pagos')

// El ticket del kiosco es publico pero firmado (HMAC): solo lo abre quien hizo el pedido
const firmar = (id) => crypto.createHmac('sha256', process.env.JWT_SECRETO).update('ticket:' + id).digest('hex').slice(0, 24)
const firmaValida = (id, f) => {
    const a = Buffer.from(String(f || '')), b = Buffer.from(firmar(id))
    return a.length === b.length && crypto.timingSafeEqual(a, b)
}

// PDF minimo: Helvetica con codificacion WinAnsi en una sola pagina de ticket de 80 mm
const ANCHO = 226.77 // 80 mm en puntos
const MARGEN = 12
// Anchos de Helvetica / Helvetica-Bold (por 1000) para los caracteres 32..126
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]

// Texto -> bytes cp1252; lo que no existe en esa tabla se sustituye
const ESPECIALES = {'€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99}
function winAnsi(s) {
    let out = ''
    for (const ch of String(s)) {
        const c = ch.codePointAt(0)
        if (ESPECIALES[ch]) out += String.fromCharCode(ESPECIALES[ch])
        else if (c >= 32 && c <= 126) out += ch
        else if (c >= 160 && c <= 255) out += ch
        else if (c === 0x2713 || c === 0x2714) out += 'OK'
        else out += '?'
    }
    return out
}
function anchoTexto(s, bold, size) {
    const tabla = bold ? W_BOLD : W_REG
    let w = 0
    for (const ch of winAnsi(s)) {
        const c = ch.charCodeAt(0)
        if (c >= 32 && c <= 126) w += tabla[c - 32]
        else {
            const base = ch.normalize('NFD').charCodeAt(0)
            w += base >= 32 && base <= 126 ? tabla[base - 32] : 556
        }
    }
    return w * size / 1000
}
function envolver(texto, bold, size, max) {
    const lineas = []
    for (const parrafo of String(texto).split('\n')) {
        let actual = ''
        for (const palabra of parrafo.split(' ')) {
            const prueba = actual ? actual + ' ' + palabra : palabra
            if (actual && anchoTexto(prueba, bold, size) > max) { lineas.push(actual); actual = palabra } else actual = prueba
        }
        lineas.push(actual)
    }
    return lineas
}
const esc = (s) => winAnsi(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

// ops: {t:'texto', s, b, size, align} | {t:'fila', izq, der, b, size} | {t:'linea'} | {t:'espacio', h} | {t:'caja', titulo, s, size}
function crearPdf(ops, titulo) {
    const prims = []
    const max = ANCHO - 2 * MARGEN
    let y = MARGEN
    for (const op of ops) {
        if (op.t === 'texto') {
            const size = op.size || 9
            for (const l of envolver(op.s, op.b, size, max)) {
                y += size * 1.3
                const w = anchoTexto(l, op.b, size)
                prims.push({k: 't', x: op.align === 'center' ? (ANCHO - w) / 2 : op.align === 'right' ? ANCHO - MARGEN - w : MARGEN + (op.sangria || 0), y, s: l, b: op.b, size})
            }
        } else if (op.t === 'fila') {
            const size = op.size || 9
            const wDer = anchoTexto(op.der || '', op.b, size)
            const izq = envolver(op.izq, op.b, size, max - wDer - 8 - (op.sangria || 0))
            izq.forEach((l, i) => {
                y += size * 1.3
                prims.push({k: 't', x: MARGEN + (op.sangria || 0), y, s: l, b: op.b, size})
                if (i === 0 && op.der) prims.push({k: 't', x: ANCHO - MARGEN - wDer, y, s: op.der, b: op.b, size})
            })
        } else if (op.t === 'linea') {
            y += 5; prims.push({k: 'l', y, dash: op.dash !== false}); y += 5
        } else if (op.t === 'espacio') {
            y += op.h
        } else if (op.t === 'caja') {
            const size = op.size || 8, pad = 6, top = y + 2
            let cy = top + pad
            const bloques = []
            if (op.titulo) for (const l of envolver(op.titulo, true, size + 1, max - 2 * pad)) { cy += (size + 1) * 1.3; bloques.push({x: MARGEN + pad, y: cy, s: l, b: true, size: size + 1}) }
            for (const l of envolver(op.s, false, size, max - 2 * pad)) { cy += size * 1.3; bloques.push({x: MARGEN + pad, y: cy, s: l, b: false, size}) }
            cy += pad
            prims.push({k: 'r', x: MARGEN, y: top, w: max, h: cy - top}, ...bloques.map(b => ({k: 't', ...b})))
            y = cy + 2
        }
    }
    const H = Math.ceil(y + MARGEN)

    let c = ''
    for (const p of prims) {
        if (p.k === 't') c += 'BT /' + (p.b ? 'F2' : 'F1') + ' ' + p.size.toFixed(1) + ' Tf ' + p.x.toFixed(2) + ' ' + (H - p.y).toFixed(2) + ' Td (' + esc(p.s) + ') Tj ET\n'
        else if (p.k === 'l') c += '0.6 w ' + (p.dash ? '[2 2] 0 d' : '[] 0 d') + ' ' + MARGEN + ' ' + (H - p.y).toFixed(2) + ' m ' + (ANCHO - MARGEN) + ' ' + (H - p.y).toFixed(2) + ' l S\n'
        else if (p.k === 'r') c += '1.2 w [] 0 d ' + p.x.toFixed(2) + ' ' + (H - p.y - p.h).toFixed(2) + ' ' + p.w.toFixed(2) + ' ' + p.h.toFixed(2) + ' re S\n'
    }
    const objs = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + ANCHO.toFixed(2) + ' ' + H + '] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>',
        '<< /Length ' + c.length + ' >>\nstream\n' + c + 'endstream',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
        '<< /Title (' + esc(String(titulo).normalize('NFD').replace(/[\u0300-\u036f]/g, '')) + ') /Producer (Snacks & More) >>'
    ]
    let pdf = '%PDF-1.4\n'
    const offsets = []
    objs.forEach((o, i) => { offsets.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + o + '\nendobj\n' })
    const xref = pdf.length
    pdf += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')
    pdf += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info 7 0 R >>\nstartxref\n' + xref + '\n%%EOF\n'
    return Buffer.from(pdf, 'latin1')
}

const folio4 = (id) => String(id).padStart(4, '0')
const folioPedido = (id) => '#' + folio4(id)
const MODALIDAD_TXT = {con_alimentos: 'Con alimentos', sin_alimentos: 'Sin alimentos (solo instalaciones)', solo_inflables: 'Solo inflables (sin salón)', domicilio: 'Inflables a domicilio'}

// Pedidos con detalle y precios (para caja). `where` es siempre un fragmento fijo del codigo; los valores van como parametros.
async function obtenerPedidos(where, params = []) {
    const [pedidos] = await db.query('SELECT * FROM v_pedidos WHERE ' + where, params)
    if (!pedidos.length) return []
    const [detalles] = await db.query('SELECT id, pedido_id, nombre_producto, cantidad, subtotal, combo_id FROM v_pedido_detalle WHERE pedido_id IN (?) ORDER BY id', [pedidos.map(p => p.id)])
    const [mods] = detalles.length ? await db.query('SELECT detalle_id, tipo, nombre, precio FROM pedido_detalle_mod WHERE detalle_id IN (?) ORDER BY id', [detalles.map(d => d.id)]) : [[]]
    const modsPor = agrupar(mods, 'detalle_id'), detPor = agrupar(detalles, 'pedido_id')
    const item = (d) => ({cantidad: d.cantidad, nombre: d.nombre_producto, subtotal: Number(d.subtotal), combo: d.combo_id !== null,
        mods: (modsPor.get(d.id) || []).map(m => ({tipo: m.tipo, nombre: m.nombre, precio: Number(m.precio)}))})
    const num = (v) => v === null ? null : Number(v)
    return pedidos.map(p => ({
        id: p.id, cliente: p.cliente_nombre, destino: p.destino, mesa: p.mesa, total: Number(p.total), estado: p.estado,
        pago_estado: p.pago_estado, metodo_pago: p.metodo_pago, pago_referencia: p.pago_referencia, pago_info: p.pago_info,
        monto_recibido: num(p.monto_recibido), cambio: num(p.cambio),
        cobrado_por: p.cobrado_por, creado: p.creado, pagado: p.pagado, minutos: Math.max(0, Number(p.minutos) || 0), minutos_pago: Math.max(0, Number(p.minutos_pago) || 0),
        horas: {pagado: p.h_pagado, preparacion: p.h_preparacion, listo: p.h_listo, entregado: p.h_entregado},
        cancelado: p.cancelado, cancelado_por: p.cancelado_por, cancelacion_motivo: p.cancelacion_motivo,
        reembolso: num(p.reembolso), reembolso_info: p.reembolso_info, cancelable: p.cancelable === 1,
        items: (detPor.get(p.id) || []).map(item)
    }))
}

function bloqueItems(p) {
    const ops = []
    for (const it of p.items) {
        ops.push({t: 'fila', izq: it.cantidad + ' × ' + it.nombre, der: dinero(it.subtotal), b: true})
        for (const m of it.mods) {
            const txt = m.tipo === 'sin' ? 'SIN ' + m.nombre : m.tipo === 'incluye' ? '• ' + m.nombre : (m.tipo === 'extra' ? '+ ' : m.tipo === 'topping' ? 'Topping · ' : 'Dipp · ') + m.nombre + (m.precio ? ' (+' + dinero(m.precio) + ')' : '')
            ops.push({t: 'texto', s: txt, size: 8, sangria: 10})
        }
    }
    return ops
}
function destinoTxt(p) { return p.destino === 'comedor' ? 'COMEDOR · MESA ' + p.mesa : 'PARA LLEVAR' }
function cabecera(subtitulo) {
    return [{t: 'texto', s: 'SNACKS & MORE', b: true, size: 15, align: 'center'}, {t: 'texto', s: subtitulo, size: 9, align: 'center'}, {t: 'linea'}]
}

function ticketPedido(p) {
    return [
        ...cabecera('Ticket de pedido'),
        {t: 'texto', s: folioPedido(p.id), b: true, size: 28, align: 'center'},
        {t: 'linea'},
        {t: 'fila', izq: 'Cliente', der: p.cliente}, {t: 'fila', izq: 'Fecha', der: p.creado},
        {t: 'espacio', h: 3}, {t: 'texto', s: destinoTxt(p), b: true, size: 11, align: 'center'}, {t: 'linea'},
        ...bloqueItems(p), {t: 'linea'},
        {t: 'fila', izq: 'TOTAL A PAGAR', der: dinero(p.total), b: true, size: 12}, {t: 'espacio', h: 8},
        {t: 'caja', titulo: 'PASE A CAJA A PAGAR', s: 'Presente este ticket (folio ' + folioPedido(p.id) + ') en caja. Su pedido pasará a cocina en cuanto se registre el pago.', size: 9},
        {t: 'espacio', h: 6}, {t: 'texto', s: 'Este ticket NO es un comprobante de pago.', size: 7.5, align: 'center'}
    ]
}

function bloquePago(d) {
    const ops = [{t: 'fila', izq: 'Forma de pago', der: METODO_TXT[d.metodo_pago] || '-', b: true}]
    if (d.pago_info) ops.push({t: 'texto', s: d.pago_info, size: 8.5})
    if (d.monto_recibido !== null && d.monto_recibido !== undefined) ops.push({t: 'fila', izq: 'Recibido', der: dinero(d.monto_recibido)}, {t: 'fila', izq: 'Cambio', der: dinero(d.cambio || 0)})
    if (d.pago_referencia) ops.push({t: 'fila', izq: 'Referencia', der: d.pago_referencia})
    return ops
}

function comprobantePedido(p) {
    return [
        ...cabecera('Comprobante de pago'),
        {t: 'texto', s: 'Pedido ' + folioPedido(p.id), b: true, size: 18, align: 'center'},
        {t: 'linea'},
        {t: 'fila', izq: 'Cliente', der: p.cliente}, {t: 'fila', izq: 'Pedido', der: p.creado}, {t: 'fila', izq: 'Pagado', der: p.pagado || p.creado},
        {t: 'fila', izq: 'Destino', der: destinoTxt(p)}, {t: 'linea'},
        ...bloqueItems(p), {t: 'linea'},
        {t: 'fila', izq: 'TOTAL PAGADO', der: dinero(p.total), b: true, size: 12}, {t: 'espacio', h: 4},
        ...bloquePago(p), {t: 'linea'},
        {t: 'fila', izq: 'Cobró', der: p.cobrado_por || '-'}, {t: 'espacio', h: 4},
        {t: 'texto', s: '¡Gracias por su compra!', b: true, size: 10, align: 'center'}
    ]
}

function comprobanteReembolso(p) {
    return [
        ...cabecera('Comprobante de cancelación y reembolso'),
        {t: 'texto', s: 'Pedido ' + folioPedido(p.id), b: true, size: 18, align: 'center'},
        {t: 'texto', s: 'PEDIDO CANCELADO', b: true, size: 10, align: 'center'},
        {t: 'linea'},
        {t: 'fila', izq: 'Cliente', der: p.cliente}, {t: 'fila', izq: 'Pagado', der: p.pagado || p.creado}, {t: 'fila', izq: 'Cancelado', der: p.cancelado || '-'},
        {t: 'fila', izq: 'Destino', der: destinoTxt(p)}, {t: 'linea'},
        ...bloqueItems(p), {t: 'linea'},
        {t: 'fila', izq: 'Total pagado', der: dinero(p.total)},
        ...bloquePago(p), {t: 'linea'},
        {t: 'fila', izq: 'REEMBOLSO', der: dinero(p.reembolso === null ? p.total : p.reembolso), b: true, size: 12},
        {t: 'texto', s: p.reembolso_info || '-', size: 8.5}, {t: 'espacio', h: 4},
        {t: 'caja', titulo: 'MOTIVO', s: p.cancelacion_motivo || '-', size: 8.5},
        {t: 'espacio', h: 4}, {t: 'texto', s: 'El pedido se canceló antes de entrar a preparación en cocina.', size: 8, align: 'center'},
        {t: 'linea'}, {t: 'fila', izq: 'Autorizó', der: p.cancelado_por || '-'}, {t: 'espacio', h: 4},
        {t: 'texto', s: 'Lamentamos el inconveniente', b: true, size: 10, align: 'center'}
    ]
}

function comprobanteRenta(r, fechaLarga, aviso) {
    const ops = [
        ...cabecera('Comprobante de pago · Renta'),
        {t: 'texto', s: r.folio, b: true, size: 24, align: 'center'},
        ...(r.estado === 'cancelada' ? [{t: 'texto', s: 'RESERVACIÓN CANCELADA', b: true, size: 10, align: 'center'}] : []),
        {t: 'linea'},
        {t: 'fila', izq: 'Cliente', der: r.cliente},
        ...(r.telefono ? [{t: 'fila', izq: 'Teléfono', der: r.telefono}] : []),
        {t: 'fila', izq: 'Fecha', der: fechaLarga}, {t: 'fila', izq: 'Horario', der: r.inicio + ' a ' + r.fin + ' h'},
        ...(r.espacio ? [{t: 'fila', izq: 'Espacio', der: r.espacio}, {t: 'fila', izq: 'Invitados', der: String(r.invitados)}] : []),
        {t: 'fila', izq: 'Modalidad', der: MODALIDAD_TXT[r.modalidad]},
        ...(r.direccion ? [{t: 'texto', s: 'Entrega en: ' + r.direccion, size: 8.5}] : []),
        {t: 'linea'}
    ]
    if (r.modalidad === 'sin_alimentos') ops.push({t: 'fila', izq: 'Cuota de espacio', der: dinero(r.cuota_espacio)})
    if (r.modalidad === 'con_alimentos') {
        ops.push({t: 'fila', izq: (r.paquete || 'Paquete') + ' (incluye el salón)', der: dinero(r.precio_paquete)})
        const items = r.comanda ? r.comanda.items : []
        if (items.length) {
            ops.push({t: 'texto', s: 'Contenido del paquete (cantidades fijas, no ilimitado):', size: 8, sangria: 6})
            for (const i of items) ops.push({t: 'texto', s: i.cantidad + ' × ' + i.descripcion, size: 8.5, sangria: 12})
        }
    }
    for (const i of r.inflables) ops.push({t: 'fila', izq: 'Inflable: ' + i.nombre, der: dinero(i.precio)})
    if (r.deposito > 0) ops.push({t: 'linea'}, {t: 'fila', izq: 'Total del servicio', der: dinero(r.total - r.deposito), b: true},
        {t: 'fila', izq: 'Depósito en garantía (reembolsable)', der: dinero(r.deposito)},
        {t: 'texto', s: 'Se reembolsa al entregar el ' + (r.inflables.length && !r.espacio ? 'inflable' : 'espacio') + ' sin daños, por la misma forma de pago. Puede aplicarse una multa por daños o faltantes.', size: 8, sangria: 6})
    ops.push({t: 'linea'}, {t: 'fila', izq: r.deposito > 0 ? 'TOTAL PAGADO (SERVICIO + DEPÓSITO)' : 'TOTAL PAGADO', der: dinero(r.total), b: true, size: 12}, {t: 'espacio', h: 4}, ...bloquePago(r))
    if (aviso) ops.push({t: 'espacio', h: 6}, {t: 'caja', titulo: 'AVISO IMPORTANTE', s: aviso, size: 8})
    ops.push({t: 'linea'}, {t: 'fila', izq: 'Atendió', der: r.atendido_por}, {t: 'fila', izq: 'Emitido', der: r.emitido}, {t: 'espacio', h: 4},
        {t: 'texto', s: '¡Gracias por su preferencia!', b: true, size: 10, align: 'center'})
    return ops
}

function comprobanteDevolucion(r, fechaLarga) {
    const ops = [
        ...cabecera('Comprobante de devolución'),
        {t: 'texto', s: r.folio, b: true, size: 24, align: 'center'},
        {t: 'linea'},
        {t: 'fila', izq: 'Cliente', der: r.cliente}, {t: 'fila', izq: 'Fecha de la renta', der: fechaLarga},
        ...(r.direccion ? [{t: 'texto', s: 'Entrega en: ' + r.direccion, size: 8.5}] : []),
        {t: 'fila', izq: 'Entregado', der: r.entregado || '-'}, {t: 'fila', izq: 'Devuelto', der: r.devuelto || '-'}, {t: 'linea'},
        ...(r.espacio ? [{t: 'fila', izq: 'Espacio entregado', der: r.espacio}] : []),
        ...(r.inflables.length ? [{t: 'texto', s: 'Inflables devueltos', b: true, size: 9}] : [])
    ]
    for (const i of r.inflables) ops.push({t: 'texto', s: '• ' + i.nombre, size: 9, sangria: 6})
    ops.push({t: 'linea'}, {t: 'fila', izq: 'Depósito en garantía', der: dinero(r.deposito)})
    if (r.penalizacion > 0) ops.push({t: 'fila', izq: 'Multa', der: '- ' + dinero(r.penalizacion), b: true}, {t: 'texto', s: 'Motivo: ' + (r.penalizacion_motivo || '-'), size: 8.5, sangria: 6})
    ops.push({t: 'linea'}, {t: 'fila', izq: 'REEMBOLSO AL CLIENTE', der: dinero(r.reembolso || 0), b: true, size: 12}, {t: 'espacio', h: 4},
        {t: 'texto', s: (r.penalizacion > 0 ? 'Se descontó la multa del depósito.' : 'Devolución íntegra del depósito.') + ' Se reembolsa por la misma forma de pago: ' + (r.pago_info || r.metodo_pago || '-') + '.', size: 8.5},
        {t: 'linea'}, {t: 'fila', izq: 'Recibió', der: r.devuelto_por || '-'}, {t: 'espacio', h: 4},
        {t: 'texto', s: '¡Gracias por su preferencia!', b: true, size: 10, align: 'center'})
    return ops
}

function enviarPdf(res, buffer, nombre) {
    res.set({'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="' + nombre + '"', 'Cache-Control': 'no-store', 'Content-Length': buffer.length})
    res.send(buffer)
}
const idDe = (req) => idPositivo(req.params.id)

// fn(req) devuelve {ops, titulo, archivo} o null (404)
const pdf = (noEncontrado, fn) => async (req, res) => {
    try {
        const doc = await fn(req)
        if (!doc) return res.status(404).send(noEncontrado)
        enviarPdf(res, crearPdf(doc.ops, doc.titulo), doc.archivo)
    } catch (error) {
        console.log('Error al generar el PDF ' + req.path + ': ' + error)
        res.status(500).send('No se pudo generar el documento')
    }
}
const docTicket = (p) => p && {ops: ticketPedido(p), titulo: 'Ticket ' + folioPedido(p.id), archivo: 'ticket-' + folio4(p.id) + '.pdf'}
const pedidoDe = async (req, condicion = 'id = ?') => { const id = idDe(req); return id ? (await obtenerPedidos(condicion, [id]))[0] : null }

exports.ticketPublico = pdf('Ticket no encontrado', async (req) => firmaValida(idDe(req), req.query.f) ? docTicket(await pedidoDe(req)) : null)

exports.ticketStaff = pdf('Pedido no encontrado', async (req) => docTicket(await pedidoDe(req)))

exports.comprobantePedido = pdf('Pedido pagado no encontrado', async (req) => {
    const p = await pedidoDe(req, "id = ? AND pago_estado = 'pagado'")
    return p && {ops: comprobantePedido(p), titulo: 'Comprobante de pago ' + folioPedido(p.id), archivo: 'comprobante-pedido-' + folio4(p.id) + '.pdf'}
})

function comprobanteDinero(d) {
    const ops = [
        ...cabecera('Comprobante de devolución'),
        {t: 'texto', s: d.folio, b: true, size: 18, align: 'center'},
        {t: 'texto', s: d.estado_txt.toUpperCase(), b: true, size: 10, align: 'center'},
        {t: 'linea'},
        {t: 'fila', izq: 'Concepto', der: d.concepto}, {t: 'fila', izq: 'Cliente', der: d.cliente}, {t: 'fila', izq: 'Solicitada', der: d.creada},
        {t: 'linea'},
        {t: 'fila', izq: 'MONTO DEVUELTO', der: dinero(d.monto), b: true, size: 12}, {t: 'espacio', h: 4},
        {t: 'fila', izq: 'Forma de devolución', der: d.metodo_txt, b: true},
        {t: 'fila', izq: 'Pago original', der: d.pago_original || d.metodo_txt}
    ]
    if (d.pago_referencia) ops.push({t: 'fila', izq: 'Ref. del pago', der: d.pago_referencia})
    ops.push({t: 'linea'})
    if (d.estado === 'pendiente') ops.push({t: 'texto', s: 'Devolución registrada. Aún no se ha procesado.', size: 9, align: 'center'})
    else if (d.metodo === 'efectivo') ops.push({t: 'fila', izq: 'Recibió', der: d.recibio}, {t: 'fila', izq: 'Folio', der: d.referencia}, {t: 'fila', izq: 'Entregado', der: d.completada || d.procesada})
    else if (d.metodo === 'tarjeta') ops.push({t: 'fila', izq: 'Reverso a', der: d.cuenta}, {t: 'fila', izq: 'Titular', der: d.titular}, {t: 'fila', izq: 'Folio de reverso', der: d.referencia}, {t: 'fila', izq: 'Enviado al banco', der: d.procesada})
    else ops.push({t: 'fila', izq: 'Banco', der: d.banco}, {t: 'fila', izq: 'Cuenta', der: d.cuenta}, {t: 'fila', izq: 'Titular', der: d.titular}, {t: 'fila', izq: 'Clave de rastreo', der: d.referencia}, {t: 'fila', izq: 'Enviada', der: d.procesada})
    if (d.estado === 'completada' && d.metodo !== 'efectivo') ops.push({t: 'fila', izq: 'Confirmada', der: d.completada})
    if (d.estado === 'en_proceso') ops.push({t: 'espacio', h: 4}, {t: 'texto', s: 'En proceso: el banco puede tardar en reflejar el abono.', size: 8.5, align: 'center'})
    if (d.motivo) ops.push({t: 'espacio', h: 4}, {t: 'caja', titulo: 'MOTIVO', s: d.motivo, size: 8.5})
    ops.push({t: 'linea'}, {t: 'fila', izq: 'Solicitó', der: d.solicitada_por || '-'})
    if (d.procesada_por) ops.push({t: 'fila', izq: 'Procesó', der: d.procesada_por})
    if (d.metodo === 'efectivo' && d.estado === 'completada') ops.push({t: 'espacio', h: 22}, {t: 'texto', s: '______________________________', align: 'center', size: 9}, {t: 'texto', s: 'Firma de recibido', align: 'center', size: 8})
    ops.push({t: 'espacio', h: 6}, {t: 'texto', s: 'La devolución se realiza por la misma forma del pago original.', size: 8, align: 'center'})
    return ops
}

Object.assign(exports, {firmar, obtenerPedidos, pdf, MODALIDAD_TXT, _ops: {comprobanteRenta, comprobanteDevolucion, comprobanteReembolso, comprobanteDinero}})
