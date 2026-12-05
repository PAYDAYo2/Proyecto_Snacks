(() => {
    const {$, el, boton, api, aviso, cerrarModal} = window.Caja
    const TABS = [['cobros', 'Cobrar', 'cobros', 'Atender'], ['inflables', 'Tracking inflables', 'inflables', 'Atender'], ['seguimiento', 'Tracking comandas', 'seguimiento', 'Atender'],
        ['renta', 'Nueva reservación/renta', 'renta', 'Rentas'], ['lista', 'Reservaciones/rentas', 'lista', 'Rentas'], ['calendario', 'Calendario', 'calendario', 'Rentas'], ['devoluciones', 'Devoluciones', 'devoluciones', 'Dinero']]
    const desdeHash = () => { const h = decodeURIComponent(location.hash.slice(1)); return TABS.some(t => t[0] === h) ? h : 'cobros' }

    let cat = null
    let pestana = desdeHash()
    let vista = null
    let pendientes = 0
    let fechaPrefill = ''
    let devPendientes = 0
    let infAlerta = 0

    function pintarTabs() {
        const grupos = []
        for (const [id, texto, icono, grupo] of TABS) {
            let g = grupos.find(x => x[0] === grupo); if (!g) { g = [grupo, []]; grupos.push(g) }
            const n = id === 'cobros' ? pendientes : id === 'devoluciones' ? devPendientes : id === 'inflables' ? infAlerta : 0
            g[1].push([id, texto, icono, n > 0 ? n : null, true])
        }
        window.Lateral.pintar(grupos, pestana)
        const t = TABS.find(x => x[0] === pestana)
        document.title = t[1] + ' · Caja'
    }
    window.addEventListener('hashchange', () => { const h = desdeHash(); if (h !== pestana) { pestana = h; cerrarModal(); render(); window.scrollTo(0, 0) } })
    function fijarPendientes(n) {
        if (n > pendientes && pestana !== 'cobros') aviso('Nuevo pedido por cobrar en caja')
        if (n !== pendientes) { pendientes = n; pintarTabs() }
    }

    function vistaCalendario() {
        const v = el('div')
        const cab = el('div', 'a-cab'); const t = el('div'); t.append(el('h2', '', 'Calendario de rentas')); cab.append(t); v.append(cab)
        const layout = el('div', 'cal-layout'); const detalle = el('div', 'cal-panel')
        detalle.append(el('p', 'a-vacio', 'Elige un día del calendario.'))
        const cal = window.Caja.calendario({
            fecha: '', mesInicial: cat.hoy, bloquearPasados: false,
            alElegir: (fecha, reservas) => {
                detalle.replaceChildren(window.Caja.detalleDia(fecha, reservas, cat))
                if (fecha >= cat.hoy) detalle.append(boton('Rentar este día', 'k-btn k-btn-rojo', () => { fechaPrefill = fecha; location.hash = 'renta' }))
            }
        })
        const det = el('details', 'v-sec'); det.open = true
        const sum = el('summary'); sum.append(el('span', 'v-sec-titulo', 'Calendario'), el('span', 'v-chev', '▾'))
        cal.nodo.classList.add('v-sec-cuerpo'); det.append(sum, cal.nodo)
        layout.append(det, detalle); v.append(layout)
        return v
    }

    async function render() {
        if (!cat) return
        if (vista && vista.detener) vista.detener()
        vista = null
        pintarTabs()
        const cont = $('v-vista')
        if (pestana === 'cobros') { vista = window.Caja.vistaCobros(cat, fijarPendientes); cont.replaceChildren(vista.nodo) }
        else if (pestana === 'seguimiento') { vista = window.Caja.vistaSeguimiento(); cont.replaceChildren(vista.nodo) }
        else if (pestana === 'renta') { const f = fechaPrefill; fechaPrefill = ''; cont.replaceChildren(window.Caja.vistaRenta(cat, {fecha: f, alRegistrar: () => render()})) }
        else if (pestana === 'calendario') cont.replaceChildren(vistaCalendario())
        else if (pestana === 'inflables') { vista = window.Caja.vistaTracking(); cont.replaceChildren(vista.nodo) }
        else if (pestana === 'devoluciones') { vista = window.Caja.vistaDevoluciones(); cont.replaceChildren(vista.nodo) }
        else { vista = window.Caja.vistaReservaciones(cat); cont.replaceChildren(vista.nodo) }
    }

    async function iniciar() {
        try { cat = await api('GET', '/api/caja/catalogo') } catch (e) { $('v-vista').replaceChildren(el('p', 'a-vacio', e.errores[0])); return }
        render()
        window.Caja._devPendientes = (n) => { if (n !== devPendientes) { devPendientes = n; pintarTabs() } }
        const contarDev = async () => { try { window.Caja._devPendientes((await api('GET', '/api/caja/devoluciones')).resumen.pendientes) } catch (e) { /* sin contador */ } }
        contarDev(); window.Caja.enVivo('devolucion', contarDev)
        const contarInf = async () => {
            try {
                const d = await api('GET', '/api/caja/tracking')
                const n = d.rentas.filter(r => r.estado === 'en_curso' && r.limite_ts - d.ahora <= d.por_vencer * 60).length
                if (n !== infAlerta) { infAlerta = n; pintarTabs() }
            } catch (e) { /* sin contador */ }
        }
        contarInf(); setInterval(() => { if (!document.hidden) contarInf() }, 30000); window.Caja.enVivo('inflables', contarInf)
        window.Caja.enVivo('inflables', async () => {
            try { const nuevo = await api('GET', '/api/caja/catalogo'); cat.inflables.splice(0, cat.inflables.length, ...nuevo.inflables); if (window.Caja._alCambiarInflables) window.Caja._alCambiarInflables() } catch (e) { /* se reintenta en el siguiente aviso */ }
        })
        window.Caja.enVivo('pedido', async () => {
            if (pestana === 'cobros') return
            try { const d = await api('GET', '/api/caja/pedidos'); fijarPendientes(d.pendientes.length) } catch (e) { /* sin contador */ }
        })
        setInterval(async () => {
            if (document.hidden || pestana === 'cobros') return
            try { const d = await api('GET', '/api/caja/pedidos'); fijarPendientes(d.pendientes.length) } catch (e) { /* se reintenta */ }
        }, 15000)
        try { const d = await api('GET', '/api/caja/pedidos'); fijarPendientes(d.pendientes.length) } catch (e) { /* sin contador */ }
    }
    iniciar()
})()
