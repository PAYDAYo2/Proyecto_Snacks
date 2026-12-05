// Piezas de las pantallas del personal (tablero, menu lateral y confirmacion). Se carga despues de /js/comun.js.

(() => {
    const {el} = window.UI

    function grupoP(id, titulo, n, nota, tono) {
        const g = el('h3', 'tc-grupo' + (tono ? ' g-' + tono : ''))
        if (id) g.id = id
        g.append(el('span', 'tc-grupo-t', titulo))
        if (n !== undefined && n !== null) g.append(el('span', 'tc-grupo-n', String(n)))
        if (nota) g.append(el('span', 'tc-grupo-nota', nota))
        return g
    }

    // Las cuentas regresivas usan la hora de MySQL, no la de cada computadora
    let desfase = 0
    const reloj = {
        sincronizar(segundosServidor) { desfase = segundosServidor * 1000 - Date.now() },
        ahora() { return (Date.now() + desfase) / 1000 }
    }
    function duracion(seg) {
        seg = Math.max(0, Math.floor(seg))
        const h = Math.floor(seg / 3600), m = Math.floor(seg % 3600 / 60), s = seg % 60
        const dd = (x) => String(x).padStart(2, '0')
        return h ? h + ':' + dd(m) + ':' + dd(s) : dd(m) + ':' + dd(s)
    }
    const tics = new Set()
    setInterval(() => { for (const f of tics) { try { f() } catch (e) { tics.delete(f) } } }, 1000)
    const cadaSegundo = (fn) => { tics.add(fn); return () => tics.delete(fn) }

    Object.assign(window.UI, {grupoP, reloj, duracion, cadaSegundo})

    // Sesion atada a la ventana: si el navegador restaura la pagina sin pasar por el login de esta ventana, se pide login.
    if (document.querySelector('.ad-shell')) {
        try {
            if (!sessionStorage.getItem('snk-sesion')) {
                let interno = false
                try { interno = !!document.referrer && new URL(document.referrer).origin === location.origin } catch (e) { interno = false }
                if (interno) sessionStorage.setItem('snk-sesion', '1')
                else location.replace('/logout')
            }
        } catch (e) { /* sin sessionStorage: basta la cookie de sesion */ }
    }

    // Foto del empleado que no carga: se muestran sus iniciales
    for (const img of document.querySelectorAll('img[data-ini]')) {
        const iniciales = () => { const s = document.createElement('span'); s.className = img.className; s.textContent = img.dataset.ini; s.setAttribute('aria-hidden', 'true'); img.replaceWith(s) }
        if (img.complete && !img.naturalWidth) iniciales()
        else img.addEventListener('error', iniciales, {once: true})
    }
})()

window.Lateral = (() => {
    const {$} = window.UI
    const ICONOS = {
        resumen: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
        historial: 'M12 8v4l3 2M3.5 12a8.5 8.5 0 1 0 2.5-6M3 4v4h4',
        cobros: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
        seguimiento: 'M3 12h4l3-8 4 16 3-8h4',
        renta: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M12 13v5M9.5 15.5h5',
        calendario: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M12 14h2M8 17h2',
        lista: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
        inflables: 'M5 20V10l3-4 4 4 4-4 3 4v10zM5 14h14',
        devoluciones: 'M9 14l-4-4 4-4M5 10h9a5 5 0 0 1 0 10h-3',
        comandas: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
        eventos: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
        pendientes: 'M12 8v5M12 16h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
        limpieza: 'M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z',
        mantenimiento: 'M14.5 4.5a4 4 0 0 0 5 5L10 19a2.1 2.1 0 0 1-3-3z',
        disponibles: 'M8 12l3 3 5-6M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
        rentados: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
        historiales: 'M12 8v4l3 2M3.5 12a8.5 8.5 0 1 0 2.5-6M3 4v4h4',
        platillos: 'M4 10h16M5 10a7 5 0 0 1 14 0M4 14h16M6 18h12a2 2 0 0 0 2-2v-2H4v2a2 2 0 0 0 2 2z',
        combos: 'M4 7h16v13H4zM4 11h16M12 7v13M8 7a2.5 2.5 0 1 1 4-3 2.5 2.5 0 1 1 4 3',
        categorias: 'M4 6h16M4 12h16M4 18h10',
        complementos: 'M12 4v16M4 12h16',
        espacios: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6',
        paquetes: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
        empleados: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 6.5M21 20a6 6 0 0 0-4-5.6'
    }
    function icono(nombre) {
        const ns = 'http://www.w3.org/2000/svg'
        const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'ad-ico'); svg.setAttribute('aria-hidden', 'true')
        const p = document.createElementNS(ns, 'path'); p.setAttribute('d', ICONOS[nombre] || ICONOS.lista); svg.append(p)
        return svg
    }
    // grupos: [[titulo, [[id, texto, icono, cuenta?, alerta?], ...]], ...]; los items navegan con #id
    function pintar(grupos, activo) {
        const nav = $('ad-nav'); if (!nav) return
        nav.replaceChildren()
        for (const [titulo, items] of grupos) {
            if (titulo) { const g = document.createElement('p'); g.className = 'ad-grupo'; g.textContent = titulo; nav.append(g) }
            for (const [id, txt, ico, cuenta, alerta] of items) {
                const a = document.createElement('a'); a.className = 'ad-item' + (activo === id ? ' activa' : ''); a.href = '#' + id; a.title = txt
                if (activo === id) a.setAttribute('aria-current', 'page')
                const s = document.createElement('span'); s.className = 'ad-txt'; s.textContent = txt
                a.append(icono(ico), s)
                if (cuenta !== undefined && cuenta !== null && cuenta !== '') { const c = document.createElement('span'); c.className = 'ad-cuenta' + (alerta ? ' alerta' : ''); c.textContent = String(cuenta); a.append(c) }
                nav.append(a)
            }
        }
    }

    document.body.classList.add('ad-contraido')

    // Se despliega al pasar el puntero (con una pausa para no abrir al cruzar), con Tab o con un toque
    const side = $('ad-side')
    const conMouse = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 981px)')
    let tAbrir = null, tCerrar = null
    const asomar = (v) => document.body.classList.toggle('ad-asomado', v)
    if (side) {
        side.addEventListener('mouseenter', () => { if (conMouse.matches) { clearTimeout(tCerrar); tAbrir = setTimeout(() => asomar(true), 140) } })
        side.addEventListener('mouseleave', () => { clearTimeout(tAbrir); tCerrar = setTimeout(() => asomar(false), 220) })
        side.addEventListener('focusin', () => { if (conMouse.matches) asomar(true) })
        side.addEventListener('focusout', (e) => { if (!side.contains(e.relatedTarget)) asomar(false) })
        side.addEventListener('click', (e) => {
            if (conMouse.matches || window.innerWidth <= 980 || (e.target.closest && e.target.closest('a, button'))) return
            asomar(!document.body.classList.contains('ad-asomado'))
        })
        document.addEventListener('click', (e) => { if (!conMouse.matches && document.body.classList.contains('ad-asomado') && !side.contains(e.target)) asomar(false) })
    }

    function cajon(abierto) {
        document.body.classList.toggle('ad-menu-abierto', abierto)
        const f = $('ad-side-fondo'); if (f) f.hidden = !abierto
        const h = $('ad-abrir-menu'); if (h) h.setAttribute('aria-expanded', abierto ? 'true' : 'false')
    }
    const hamb = $('ad-abrir-menu'); if (hamb) hamb.addEventListener('click', () => cajon(!document.body.classList.contains('ad-menu-abierto')))
    const fondo = $('ad-side-fondo'); if (fondo) fondo.addEventListener('click', () => cajon(false))
    document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#ad-side .ad-item')) cajon(false) })
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('ad-menu-abierto')) cajon(false) })

    return {pintar}
})()

// Ventana de confirmacion: se apila sobre cualquier modal sin cerrarlo.
// const ok = await window.Confirmar({titulo, sub, filas, lista, total, aviso, nota, textoOk, textoVolver, peligro})
window.Confirmar = (() => {
    const {el} = window.UI
    let abierto = null

    return function confirmar(o) {
        if (abierto) abierto(false)
        return new Promise((resolver) => {
            const previo = document.activeElement
            const fondo = el('div', 'cf-fondo'); fondo.setAttribute('role', 'alertdialog'); fondo.setAttribute('aria-modal', 'true')
            const card = el('div', 'cf-card' + (o.peligro ? ' peligro' : ''))
            const idT = 'cf-t-' + Date.now(); card.setAttribute('aria-labelledby', idT)
            const cab = el('div', 'cf-cab')
            const ico = el('span', 'cf-ico'); ico.setAttribute('aria-hidden', 'true')
            ico.innerHTML = o.peligro
                ? '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>'
                : '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>'
            const tx = el('div'); const h = el('h2', 'cf-titulo', o.titulo || '¿Confirmas la acción?'); h.id = idT
            tx.append(h); if (o.sub) tx.append(el('p', 'cf-sub', o.sub))
            cab.append(ico, tx)
            const cuerpo = el('div', 'cf-cuerpo')
            if (o.filas && o.filas.length) {
                const dl = el('dl', 'cf-filas')
                for (const [k, v] of o.filas) { if (v === undefined || v === null || v === '') continue; const d = el('div'); d.append(el('dt', '', k), el('dd', '', String(v))); dl.append(d) }
                cuerpo.append(dl)
            }
            if (o.lista && o.lista.items && o.lista.items.length) {
                const b = el('div', 'cf-lista')
                const c = el('div', 'cf-lista-cab'); c.append(el('span', '', o.lista.titulo || 'Incluye')); if (o.lista.etiqueta) c.append(el('span', 'cf-chip', o.lista.etiqueta))
                const ul = el('ul'); for (const [n, t] of o.lista.items) { const li = el('li'); li.append(el('b', '', String(n)), el('span', '', t)); ul.append(li) }
                b.append(c, ul); cuerpo.append(b)
            }
            if (o.total) { const t = el('div', 'cf-total'); t.append(el('span', '', o.total[0]), el('strong', '', o.total[1])); cuerpo.append(t) }
            if (o.aviso) cuerpo.append(el('p', 'cf-aviso', o.aviso))
            if (o.nota) cuerpo.append(el('p', 'cf-nota', o.nota))
            const pie = el('div', 'cf-pie')
            const volver = el('button', 'k-btn k-btn-fantasma', o.textoVolver || 'Volver y revisar'); volver.type = 'button'
            const ok = el('button', 'k-btn ' + (o.peligro ? 'k-btn-peligro' : 'k-btn-rojo'), o.textoOk || 'Confirmar'); ok.type = 'button'
            pie.append(volver, ok)
            card.append(cab, cuerpo, pie); fondo.append(card); document.body.append(fondo)

            function cerrar(valor) {
                document.removeEventListener('keydown', teclas, true)
                fondo.remove(); abierto = null
                if (previo && previo.focus && previo.isConnected) previo.focus()
                resolver(valor)
            }
            function teclas(e) {
                if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); cerrar(false) }
                else if (e.key === 'Tab') {
                    const f = [volver, ok]; const i = f.indexOf(document.activeElement)
                    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus() } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus() }
                }
            }
            document.addEventListener('keydown', teclas, true)
            volver.addEventListener('click', () => cerrar(false))
            ok.addEventListener('click', () => cerrar(true))
            fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(false) })
            abierto = cerrar
            ok.focus()
        })
    }
})()
