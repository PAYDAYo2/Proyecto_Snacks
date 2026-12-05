// Un pedido pagado solo se cancela con reembolso mientras la cocina no lo empieza
(() => {
    const {enlace, el, boton, api, aviso, abrirModal, cerrarModal, hayModal, dinero, centavos, enVivo, modTxt} = window.Caja
    const folio = (id) => '#' + String(id).padStart(4, '0')
    const destino = (p) => p.destino === 'comedor' ? 'Comedor · Mesa ' + p.mesa : 'Para llevar'
    const PASOS = [['pagado', 'Pagado'], ['preparacion', 'En preparación'], ['listo', 'Listo'], ['entregado', 'Entregado']]
    const NIVEL = {pendiente: 0, en_preparacion: 1, listo: 2, entregado: 3}
    const FILTROS = [
        ['todos', 'Todos', () => true],
        ['espera', 'En espera', (p) => p.cancelable],
        ['preparacion', 'En preparación', (p) => p.estado === 'en_preparacion'],
        ['listo', 'Listos', (p) => p.estado === 'listo'],
        ['entregado', 'Entregados', (p) => p.estado === 'entregado'],
        ['cancelado', 'Cancelados', (p) => p.pago_estado === 'reembolsado']
    ]
    const MOTIVOS = ['El cliente ya no lo quiere', 'Pedido duplicado', 'Error al tomar el pedido', 'El cliente no puede esperar']
    const COMO_REEMBOLSAR = {
        efectivo: 'En el siguiente paso confirmas la entrega del efectivo.',
        tarjeta: 'En el siguiente paso se piden los datos de la tarjeta del pago.',
        transferencia: 'En el siguiente paso se pide la CLABE del cliente.'
    }
    const espera = (m) => m < 1 ? 'Ahora' : 'Hace ' + m + ' min'

    function listaProductos(p) {
        const ul = el('ul', 'cobro-items')
        for (const it of p.items) {
            const li = el('li'); li.append(el('strong', '', it.cantidad + '× ' + it.nombre), el('span', '', dinero(centavos(it.subtotal)))); ul.append(li)
            for (const m of it.mods) ul.append(el('li', 'cobro-mod' + (m.tipo === 'sin' ? ' sin' : m.tipo === 'incluye' ? ' incluye' : ''), modTxt(m)))
        }
        return ul
    }

    function pasos(p) {
        const cont = el('ol', 'sg-pasos')
        const nivel = NIVEL[p.estado] === undefined ? -1 : NIVEL[p.estado]
        PASOS.forEach(([clave, txt], i) => {
            const li = el('li', i < nivel ? 'hecho' : i === nivel ? 'actual' : '')
            li.append(el('span', 'sg-punto', i < nivel || (i === nivel && i === 3) ? '✓' : String(i + 1)), el('span', 'sg-txt', txt), el('small', '', p.horas[clave] || ''))
            cont.append(li)
        })
        return cont
    }

    window.Caja.vistaSeguimiento = function () {
        const nodo = el('div')
        let lista = []
        let filtro = 'todos'
        let buscar = ''
        let ultima = ''
        let timer = null
        let abierto = null

        const cab = el('div', 'a-cab'); const t = el('div')
        t.append(el('h2', '', 'Tracking comandas'), el('p', '', 'Pedidos pagados en las últimas 24 horas.'))
        const inp = el('input', 'k-campo cobro-buscar'); inp.type = 'search'; inp.setAttribute('aria-label', 'Buscar pedido')
        inp.addEventListener('input', () => { buscar = inp.value.trim().toLowerCase(); pintar() })
        const bar = el('div', 'cobro-barra'); bar.append(inp, boton('Actualizar', 'a-btn', () => cargar(true)))
        cab.append(t, bar)
        const chips = el('div', 'a-chips')
        const cuerpo = el('div', 'tc-lista')
        nodo.append(cab, chips, cuerpo)

        const coincide = (p) => !buscar || String(p.id).padStart(4, '0').includes(buscar.replace('#', '')) || p.cliente.toLowerCase().includes(buscar)

        function pintar() {
            chips.replaceChildren()
            for (const [id, txt, f] of FILTROS) {
                const n = lista.filter(f).length
                const b = boton(txt + ' · ' + n, 'a-chip' + (filtro === id ? ' activa' : '') + (id === 'espera' && n ? ' sg-alerta' : ''), () => { filtro = id; pintar() })
                b.setAttribute('aria-pressed', filtro === id ? 'true' : 'false')
                chips.append(b)
            }
            const f = FILTROS.find(x => x[0] === filtro)[2]
            const prioridad = (p) => p.pago_estado === 'reembolsado' ? 4 : p.cancelable ? 0 : p.estado === 'en_preparacion' ? 1 : p.estado === 'listo' ? 2 : 3
            const vis = lista.filter(f).filter(coincide).sort((a, b) => prioridad(a) - prioridad(b) || (prioridad(a) <= 2 ? b.minutos_pago - a.minutos_pago : a.minutos_pago - b.minutos_pago))
            if (!vis.length) { cuerpo.replaceChildren(el('p', 'tc-vacio', lista.length ? 'Ningún pedido coincide.' : 'Aún no hay pedidos pagados en las últimas 24 horas.')); return }
            const activos = vis.filter(p => prioridad(p) <= 2), cerrados = vis.filter(p => prioridad(p) > 2)
            const nodos = []
            if (activos.length) nodos.push(window.UI.grupo('En curso', activos.length, 'Primero los que aún se pueden cancelar'), ...activos.map(tarjeta))
            if (cerrados.length) nodos.push(window.UI.grupo('Entregados y cancelados', cerrados.length), ...cerrados.map(tarjeta))
            cuerpo.replaceChildren(...nodos)
        }

        const ESTADO_TXT = {pendiente: ['En espera de cocina', 'urgente'], en_preparacion: ['En preparación', 'proceso'], listo: ['Listo', 'ok'], entregado: ['Entregado', 'ok']}
        function tarjeta(p) {
            const cancelado = p.pago_estado === 'reembolsado'
            const [txt, tono] = cancelado ? ['Cancelado', 'off'] : ESTADO_TXT[p.estado] || [p.estado, '']
            let w = null
            if (!cancelado && p.estado !== 'entregado') { w = window.UI.etiqueta(espera(p.minutos_pago), p.minutos_pago >= 15 ? 'urgente' : ''); w.dataset.espera = p.id }
            return window.UI.tarjeta({
                clave: 'sg' + p.id, id: folio(p.id), titulo: p.cliente, tono: cancelado ? 'off' : p.estado === 'entregado' ? 'ok' : tono,
                sub: destino(p) + ' · ' + (p.pago_info || ''),
                etiquetas: [[txt, tono], w, el('span', 'tc-etq monto', dinero(centavos(p.total)))],
                cuerpo: () => {
                    const partes = []
                    if (cancelado) {
                        const b = el('div', 'sg-banda'); b.append(el('strong', '', 'CANCELADO · Reembolso ' + dinero(centavos(p.reembolso === null ? p.total : p.reembolso))), el('small', '', (p.cancelado || '') + (p.cancelado_por ? ' · ' + p.cancelado_por : '') + (p.cancelacion_motivo ? ' · ' + p.cancelacion_motivo : '')))
                        partes.push(b)
                    } else partes.push(pasos(p))
                    partes.push(listaProductos(p))
                    if (!cancelado && !p.cancelable) partes.push(el('p', 'tc-sub', p.estado === 'entregado' ? 'Entregado al cliente' : 'En cocina · ya no se puede cancelar'))
                    return partes
                },
                acciones: () => [
                    p.cancelable ? boton('Cancelar y reembolsar', 'a-btn peligro', () => abrirCancelacion(p)) : null,
                    cancelado ? enlace('Comprobante de reembolso (PDF)', '/caja/pedidos/' + p.id + '/reembolso.pdf') : enlace('Comprobante de pago', '/caja/pedidos/' + p.id + '/comprobante.pdf')]
            })
        }

        function abrirCancelacion(p) {
            abierto = p.id
            let motivo = ''
            const total = centavos(p.total)
            const cuerpoM = el('div', 'k-modal-cuerpo')
            const alerta = el('div', 'v-aviso'); alerta.textContent = 'Solo es posible mientras la cocina no lo empiece.'
            const resumen = el('div', 'cobro-resumen'); resumen.append(el('span', '', 'Se devuelve por ' + ({efectivo: 'efectivo', tarjeta: 'tarjeta', transferencia: 'transferencia'}[p.metodo_pago] || '') + ' · ' + (p.pago_info || '')), el('strong', '', dinero(total)))
            const como = el('p', 'a-ayuda', 'La devolución se hace por la misma forma del pago. ' + (COMO_REEMBOLSAR[p.metodo_pago] || ''))
            const det = el('details', 'v-mini'); det.append(el('summary', '', 'Ver productos del pedido'), listaProductos(p))
            const rapidos = el('div', 'a-chips a-chips-chicos')
            const inp = el('input', 'k-campo'); inp.type = 'text'; inp.maxLength = 255; inp.id = 'sg-motivo'
            const lab = el('label', 'k-etiqueta', 'Motivo de la cancelación'); lab.htmlFor = 'sg-motivo'
            for (const m of MOTIVOS) rapidos.append(boton(m, 'a-chip', () => { inp.value = m; motivo = m; refrescar() }))
            inp.addEventListener('input', () => { motivo = inp.value; refrescar() })
            const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')
            cuerpoM.append(alerta, resumen, como, det, lab, inp, rapidos, errores)
            const ok = boton('Cancelar pedido y devolver ' + dinero(total), 'k-btn k-btn-rojo', async () => {
                ok.disabled = true; errores.hidden = true
                try {
                    const r = await api('POST', '/api/caja/pedidos/' + p.id + '/reembolsar', {motivo: motivo.trim()})
                    abierto = null
                    if (r.devolucion) window.Caja.procesarDevolucion(r.devolucion, () => cargar(true)); else cerrarModal()
                    cargar(true)
                } catch (e) {
                    const ul = el('ul'); for (const m of e.errores) ul.append(el('li', '', m)); errores.replaceChildren(ul); errores.hidden = false
                    if (e.status === 409) { ok.disabled = true; cargar(true) } else refrescar()
                }
            })
            function refrescar() { ok.disabled = motivo.trim().length < 3 }
            refrescar()
            abrirModal({titulo: 'Cancelar pedido ' + folio(p.id), sub: p.cliente + ' · ' + destino(p), cuerpo: cuerpoM, tam: 'medio', acciones: [boton('Volver', 'k-btn k-btn-fantasma', () => { abierto = null; cerrarModal() }), ok]})
            inp.focus()
            // Si mientras tanto la cocina lo empieza, el modal lo avisa y bloquea el boton
            window.Caja._bloquearCancelacion = () => {
                ok.disabled = true
                alerta.className = 'v-aviso error'
                alerta.textContent = 'La cocina empezó a preparar este pedido. Ya no se puede cancelar.'
                ok.textContent = 'Ya no se puede cancelar'
            }
        }

        async function cargar(forzar) {
            try { lista = await api('GET', '/api/caja/seguimiento') } catch (e) { if (forzar) aviso(e.errores[0], true); return }
            const firma = JSON.stringify(lista.map(p => [p.id, p.estado, p.pago_estado]))
            if (forzar || firma !== ultima) { ultima = firma; pintar() }
            for (const p of lista) { const w = nodo.querySelector('[data-espera="' + p.id + '"]'); if (w) { w.textContent = espera(p.minutos_pago); w.classList.toggle('urgente', p.minutos_pago >= 15) } }
        }

        const dejar = enVivo('pedido', (d) => {
            if (abierto && d.id === abierto && d.estado && d.estado !== 'pendiente' && window.Caja._bloquearCancelacion) window.Caja._bloquearCancelacion()
            if (!hayModal()) cargar(false)
        })
        const dejarConexion = enVivo('conexion', (on) => { if (on) cargar(false) })
        pintar()
        cargar(true)
        timer = setInterval(() => { if (!document.hidden && !hayModal()) cargar(false) }, 20000)
        return {nodo, detener: () => { clearInterval(timer); dejar(); dejarConexion(); abierto = null }}
    }
})()
