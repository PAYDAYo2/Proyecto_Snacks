(() => {
    const {el, boton, api, aviso, abrirModal, cerrarModal, hayModal, dinero, centavos, enVivo, modTxt} = window.Caja
    const folio = (id) => '#' + String(id).padStart(4, '0')
    const destino = (p) => p.destino === 'comedor' ? 'Comedor · Mesa ' + p.mesa : 'Para llevar'
    const espera = (p) => p.minutos < 1 ? 'Ahora' : 'Hace ' + p.minutos + ' min'

    function listaProductos(p) {
        const ul = el('ul', 'cobro-items')
        for (const it of p.items) {
            const li = el('li'); li.append(el('strong', '', it.cantidad + '× ' + it.nombre), el('span', '', dinero(centavos(it.subtotal))))
            ul.append(li)
            for (const m of it.mods) ul.append(el('li', 'cobro-mod' + (m.tipo === 'sin' ? ' sin' : m.tipo === 'incluye' ? ' incluye' : ''), modTxt(m)))
        }
        return ul
    }

    window.Caja.vistaCobros = function (cat, alCuenta) {
        const nodo = el('div')
        let datos = {pendientes: [], cobrados: []}
        let extras = {pendientes: [], resueltos: []}
        let filtro = ''
        let ultima = ''
        let timer = null

        const cab = el('div', 'a-cab'); const t = el('div'); t.append(el('h2', '', 'Cobrar pedidos'))
        const buscar = el('input', 'k-campo cobro-buscar'); buscar.type = 'search'; buscar.title = 'Escribe el folio y presiona Enter para cobrar'; buscar.setAttribute('aria-label', 'Buscar pedido')
        buscar.addEventListener('input', () => { filtro = buscar.value.trim().toLowerCase(); pintar() })
        // Enter con un solo pedido coincidente abre su cobro directo
        buscar.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter') return
            const pend = datos.pendientes.filter(coincide)
            if (pend.length === 1) { e.preventDefault(); abrirCobro(pend[0]) }
        })
        const bar = el('div', 'cobro-barra'); bar.append(buscar, boton('Actualizar', 'a-btn', () => cargar(true)))
        cab.append(t, bar)
        const lista = el('div', 'tc-lista')
        nodo.append(cab, lista)
        const {tarjeta, grupoP} = window.UI
        const piezas = (p) => p.items.reduce((s, i) => s + i.cantidad, 0)
        const enlacePdf = (txt, url) => { const a = el('a', 'a-btn', txt); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a }

        const coincide = (p) => !filtro || String(p.id).padStart(4, '0').includes(filtro.replace('#', '')) || p.cliente.toLowerCase().includes(filtro)

        const coincideExtra = (x) => !filtro || (x.folio + ' ' + x.cliente).toLowerCase().includes(filtro)
        function pintar() {
            const pend = datos.pendientes.filter(coincide).sort((a, b) => b.minutos - a.minutos || a.id - b.id), cobr = datos.cobrados.filter(coincide)
            const ext = extras.pendientes.filter(coincideExtra)
            const vacio = (t) => el('p', 'tc-vacio', t)

            lista.replaceChildren(
                grupoP('cb-pend', 'Por cobrar', pend.length, pend.length !== datos.pendientes.length ? datos.pendientes.length + ' en total' : '', pend.length ? 'critico' : ''),
                ...(pend.length ? pend.map(tarjetaPendiente) : [vacio(datos.pendientes.length ? 'Ningún pedido coincide con la búsqueda.' : 'No hay pedidos por cobrar.')]),
                ...(extras.pendientes.length ? [grupoP('cb-extra', 'Tiempo extra de rentas', ext.length, 'Devueltos después de la hora límite', 'aviso'), ...ext.map(tarjetaExtra)] : []),
                grupoP('cb-cobr', 'Cobrados en las últimas 24 horas', cobr.length + extras.resueltos.filter(x => x.estado === 'cobrado').length, extras.resueltos.some(x => x.estado !== 'cobrado') ? 'Incluye tiempo extra que no se cobró' : '', 'ok'),
                ...extras.resueltos.filter(coincideExtra).map(tarjetaExtraResuelto),
                ...(cobr.length ? cobr.map(tarjetaCobrado) : extras.resueltos.length ? [] : [vacio('Aún no hay cobros recientes.')]))
        }

        const minTxt = (m) => m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'
        function tarjetaExtra(x) {
            return tarjeta({
                clave: 'extra' + x.id, id: x.folio, titulo: x.cliente, tono: 'proceso',
                sub: 'Límite ' + x.limite + ' · devuelto ' + (x.devuelto || '—') + ' · excedido ' + minTxt(x.minutos),
                etiquetas: [el('span', 'tc-etq monto', dinero(centavos(x.sugerido)))],
                cuerpo: () => window.UI.datos([['Concepto', x.concepto], ['Minutos excedidos', minTxt(x.minutos)], ['Monto sugerido', dinero(centavos(x.sugerido))], ['Cálculo', '10 min de tolerancia; cada media hora o fracción a la tarifa por hora de los inflables']]),
                rapida: () => boton('Cobrar', 'k-btn k-btn-rojo tc-btn-rapido', () => abrirExtra(x)),
                acciones: () => [boton('No cobrar', 'a-btn', () => condonarExtra(x))]
            })
        }
        function tarjetaExtraResuelto(x) {
            return tarjeta({
                clave: 'extra-r' + x.id, id: x.folio, titulo: x.cliente + ' · tiempo extra', tono: x.estado === 'cobrado' ? 'ok' : 'off',
                sub: x.estado === 'cobrado' ? (x.pago_info || '') + ' · ' + (x.resuelto || '') : 'No se cobró: ' + (x.motivo || ''),
                etiquetas: [x.estado === 'cobrado' ? null : ['No cobrado', 'off'], el('span', 'tc-etq monto', dinero(centavos(x.monto || 0)))],
                cuerpo: () => window.UI.datos([['Concepto', x.concepto], ['Minutos excedidos', minTxt(x.minutos)], ['Sugerido', dinero(centavos(x.sugerido))], ['Atendió', x.resuelto_por]])
            })
        }
        function abrirExtra(x) {
            let monto = String(x.sugerido || '')
            const cuerpo = el('div', 'k-modal-cuerpo')
            const res = el('div', 'cobro-resumen'); res.append(el('span', '', 'Excedido ' + minTxt(x.minutos) + ' · sugerido ' + dinero(centavos(x.sugerido))), el('strong', '', dinero(centavos(monto || 0))))
            const lb = el('label', 'k-etiqueta', 'Monto a cobrar (puedes ajustarlo)'); lb.htmlFor = 'ex-monto'
            const im = el('input', 'k-campo'); im.id = 'ex-monto'; im.type = 'number'; im.min = '0'; im.step = '0.5'; im.inputMode = 'decimal'; im.value = monto
            const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')
            const pago = window.Caja.formularioPago({total: centavos(monto || 0), cat, alCambiar: refrescar})
            im.addEventListener('input', () => { monto = im.value; res.lastChild.textContent = dinero(centavos(monto || 0)); pago.setTotal(centavos(monto || 0)); refrescar() })
            cuerpo.append(res, lb, im, pago.nodo, errores)
            const pagar = boton('Registrar cobro', 'k-btn k-btn-rojo', async () => {
                const total = centavos(monto || 0)
                const si = await window.Confirmar({titulo: 'Confirma el cobro de tiempo extra', sub: x.folio + ' · ' + x.cliente, filas: [['Excedido', minTxt(x.minutos)], ['Pago', pago.resumen()]], total: ['Total a cobrar', dinero(total)], textoOk: 'Confirmar cobro'})
                if (!si) return
                pagar.disabled = true; errores.hidden = true
                try {
                    const r = await api('POST', '/api/caja/extras/' + x.id + '/cobrar', {monto: total / 100, pago: pago.leer()})
                    cerrarModal(); aviso('Tiempo extra cobrado: ' + dinero(centavos(r.monto)) + (r.cambio ? ' · cambio ' + dinero(centavos(r.cambio)) : '')); cargar(true)
                } catch (e) {
                    const ul = el('ul'); for (const m of e.errores) ul.append(el('li', '', m)); errores.replaceChildren(ul); errores.hidden = false
                    if (e.status === 409) { cerrarModal(); aviso(e.errores[0], true); cargar(true) } else refrescar()
                }
            })
            function refrescar() { pagar.disabled = !(centavos(monto || 0) > 0) || pago.problemas().length > 0 }
            refrescar()
            abrirModal({titulo: 'Cobrar tiempo extra · ' + x.folio, sub: x.cliente, cuerpo, tam: 'medio', acciones: [boton('No cobrar', 'k-btn k-btn-fantasma', () => condonarExtra(x)), pagar]})
        }
        function condonarExtra(x) {
            const cuerpo = el('div', 'k-modal-cuerpo')
            const lb = el('label', 'k-etiqueta', 'Por qué no se cobra'); lb.htmlFor = 'ex-motivo'
            const m = el('textarea', 'k-campo rv-motivo'); m.id = 'ex-motivo'; m.maxLength = 255
            cuerpo.append(lb, m)
            const ok = boton('No cobrar', 'k-btn k-btn-peligro', async () => {
                try { await api('POST', '/api/caja/extras/' + x.id + '/condonar', {motivo: m.value.trim()}); cerrarModal(); aviso(x.folio + ': tiempo extra sin cobro'); cargar(true) } catch (e) { aviso(e.errores[0], true) }
            })
            abrirModal({titulo: 'No cobrar tiempo extra · ' + x.folio, sub: x.cliente + ' · ' + minTxt(x.minutos), cuerpo, acciones: [boton('Volver', 'k-btn k-btn-fantasma', cerrarModal), ok]})
            m.focus()
        }

        function tarjetaPendiente(p) {
            const w = window.UI.etiqueta(espera(p), p.minutos >= 10 ? 'urgente' : ''); w.dataset.espera = p.id
            return tarjeta({
                clave: 'cobro' + p.id, id: folio(p.id), titulo: p.cliente, tono: p.minutos >= 10 ? 'proceso' : '',
                sub: destino(p) + ' · ' + piezas(p) + (piezas(p) === 1 ? ' producto' : ' productos'),
                etiquetas: [w, el('span', 'tc-etq monto', dinero(centavos(p.total)))],
                cuerpo: () => listaProductos(p),
                rapida: () => boton('Cobrar', 'k-btn k-btn-rojo tc-btn-rapido', () => abrirCobro(p)),
                acciones: () => [enlacePdf('Ticket', '/caja/pedidos/' + p.id + '/ticket.pdf'), boton('Cancelar pedido', 'a-btn peligro', () => confirmarCancelar(p))]
            })
        }
        function tarjetaCobrado(p) {
            const cocina = {pendiente: ['Cocina: en espera', 'proceso'], en_preparacion: ['Cocina: preparando', 'proceso'], listo: ['Cocina: listo', 'ok'], entregado: ['Entregado', 'ok']}[p.estado]
            return tarjeta({
                clave: 'cobrado' + p.id, id: folio(p.id), titulo: p.cliente, tono: 'ok',
                sub: destino(p) + ' · ' + (p.pago_info || ''),
                etiquetas: [cocina || null, el('span', 'tc-etq monto', dinero(centavos(p.total)))],
                cuerpo: () => listaProductos(p),
                acciones: () => [enlacePdf('Comprobante PDF', '/caja/pedidos/' + p.id + '/comprobante.pdf'), enlacePdf('Ticket', '/caja/pedidos/' + p.id + '/ticket.pdf')]
            })
        }

        function abrirCobro(p) {
            const total = centavos(p.total)
            const cuerpo = el('div', 'k-modal-cuerpo')
            const resumen = el('div', 'cobro-resumen')
            resumen.append(el('span', '', destino(p) + ' · ' + p.items.reduce((s, i) => s + i.cantidad, 0) + ' producto(s)'), el('strong', '', dinero(total)))
            const det = el('details', 'v-mini'); det.append(el('summary', '', 'Ver productos del pedido'), listaProductos(p))
            const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')
            const pago = window.Caja.formularioPago({total, cat, alCambiar: refrescarBoton})
            cuerpo.append(resumen, det, pago.nodo, errores)
            const pagar = boton('Registrar pago', 'k-btn k-btn-rojo', async () => {
                const l = pago.leer()
                const forma = l.metodo === 'efectivo' ? 'Efectivo · recibe ' + dinero(centavos(l.recibido)) + ' · cambio ' + dinero(Math.max(0, centavos(l.recibido) - total))
                    : l.metodo === 'tarjeta' ? 'Tarjeta terminación ' + l.tarjeta.numero.slice(-4) : 'Transferencia · ' + l.transferencia.banco + ' · ref ' + l.transferencia.referencia
                const si = await window.Confirmar({
                    titulo: 'Confirma el cobro', sub: folio(p.id) + ' · ' + p.cliente,
                    filas: [['Pedido', destino(p) + ' · ' + p.items.reduce((s, i) => s + i.cantidad, 0) + ' producto(s)'], ['Pago', forma]],
                    total: ['Total a cobrar', dinero(total)],
                    nota: 'Al confirmar, el pedido pasa a cocina.', textoOk: 'Confirmar cobro'
                })
                if (!si) return
                pagar.disabled = true; errores.hidden = true
                try {
                    const r = await api('POST', '/api/caja/pedidos/' + p.id + '/cobrar', {pago: pago.leer()})
                    pago.limpiar()
                    const ok = el('div', 'k-modal-cuerpo'); ok.append(el('p', 'cobro-ok', 'Cobrado: ' + dinero(centavos(r.total)) + ' · ' + r.pago_info),
                        ...(r.cambio !== null && r.cambio !== undefined ? [el('p', 'cobro-ok-cambio', 'Cambio a entregar: ' + dinero(centavos(r.cambio)))] : []),
                        el('p', 'a-ayuda', 'El pedido pasó a cocina.'))
                    const comp = el('a', 'k-btn k-btn-rojo', 'Comprobante de pago (PDF)'); comp.href = '/caja/pedidos/' + p.id + '/comprobante.pdf'; comp.target = '_blank'; comp.rel = 'noopener'
                    abrirModal({titulo: 'Pago registrado · ' + folio(p.id), sub: p.cliente, cuerpo: ok, tam: 'chico', acciones: [boton('Cerrar', 'k-btn k-btn-fantasma', () => { cerrarModal(); cargar(true) }), comp]})
                    cargar(true)
                } catch (e) {
                    const ul = el('ul'); for (const m of e.errores) ul.append(el('li', '', m)); errores.replaceChildren(ul); errores.hidden = false
                    if (e.status === 409) { cerrarModal(); aviso(e.errores[0], true); cargar(true) } else refrescarBoton()
                }
            })
            function refrescarBoton() { pagar.disabled = pago.problemas().length > 0 }
            refrescarBoton()
            abrirModal({titulo: 'Cobrar pedido ' + folio(p.id), sub: p.cliente, cuerpo, tam: 'medio', acciones: [boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal), pagar]})
            const monto = cuerpo.querySelector('.pg-panel input'); if (monto) monto.focus()
            cuerpo.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('input') && !pagar.disabled) { ev.preventDefault(); pagar.click() } })
        }

        function confirmarCancelar(p) {
            abrirModal({
                titulo: '¿Cancelar el pedido ' + folio(p.id) + '?', cuerpo: el('div', 'k-modal-cuerpo', 'El cliente ' + p.cliente + ' no pagó. El pedido se descarta y nunca llegará a la cocina.'),
                acciones: [boton('Volver', 'k-btn k-btn-fantasma', cerrarModal), boton('Sí, cancelar pedido', 'k-btn k-btn-rojo', async () => {
                    cerrarModal()
                    try { await api('POST', '/api/caja/pedidos/' + p.id + '/cancelar'); aviso('Pedido ' + folio(p.id) + ' cancelado'); cargar(true) } catch (e) { aviso(e.errores[0], true); cargar(true) }
                })]
            })
        }

        async function cargar(forzar) {
            try {
                datos = await api('GET', '/api/caja/pedidos')
                try { extras = await api('GET', '/api/caja/extras') } catch (e) { /* sin extras */ }
            } catch (e) { if (forzar) aviso(e.errores[0], true); return }
            if (alCuenta) alCuenta(datos.pendientes.length)
            const firma = JSON.stringify([datos.pendientes.map(p => [p.id, p.total, p.minutos >= 10]), datos.cobrados.map(p => p.id), extras.pendientes.map(x => x.id), extras.resueltos.map(x => x.id)])
            if (forzar || firma !== ultima) { ultima = firma; pintar() }
            for (const p of datos.pendientes) {
                const w = nodo.querySelector('[data-espera="' + p.id + '"]'); if (w) { w.textContent = espera(p); w.classList.toggle('urgente', p.minutos >= 10) }
            }
        }
        pintar()
        cargar(true)
        timer = setInterval(() => { if (!document.hidden && !hayModal()) cargar(false) }, 8000)
        const dejar = enVivo('pedido', () => { if (!hayModal()) cargar(false) })
        const dejarExtra = enVivo('extra', () => { if (!hayModal()) cargar(false) })
        return {nodo, detener: () => { clearInterval(timer); dejar(); dejarExtra() }}
    }
})()
