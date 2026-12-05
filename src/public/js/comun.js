// Utilidades de todas las pantallas. Lo que viene de la BD se pinta con textContent, nunca como HTML.
window.UI = (() => {
    const $ = (id) => document.getElementById(id)
    const moneda = new Intl.NumberFormat('es-MX', {style: 'currency', currency: 'MXN'})
    const centavos = (n) => Math.round(Number(n) * 100)
    const dinero = (c) => moneda.format(c / 100)

    function el(tag, clase, texto) {
        const e = document.createElement(tag)
        if (clase) e.className = clase
        if (texto !== undefined && texto !== null) e.textContent = texto
        return e
    }
    function boton(texto, clase, onClick) {
        const b = el('button', clase, texto); b.type = 'button'; b.addEventListener('click', onClick); return b
    }
    // fetch con JSON; 401 -> login; si falla lanza {status, errores}
    async function api(metodo, url, cuerpo) {
        const r = await fetch(url, {method: metodo, headers: cuerpo ? {'Content-Type': 'application/json'} : {}, body: cuerpo ? JSON.stringify(cuerpo) : undefined, cache: 'no-store'})
        if (r.status === 401) { window.location.href = '/login'; throw new Error('Sesión expirada') }
        let json = {}
        try { json = await r.json() } catch (e) { /* sin JSON */ }
        if (!r.ok) throw Object.assign(new Error('api'), {status: r.status, errores: json.errores || ['No se pudo completar la acción']})
        return json
    }
    let tAviso = null
    function aviso(texto, error, ms = 3500) {
        const previo = document.querySelector('.a-toast'); if (previo) previo.remove()
        const t = el('div', 'a-toast' + (error ? ' error' : ''), texto); t.setAttribute('role', error ? 'alert' : 'status')
        document.body.append(t); clearTimeout(tAviso); tAviso = setTimeout(() => t.remove(), ms)
    }

    function cerrarModal() { const m = $('modal'); if (m) m.remove() }
    const hayModal = () => !!$('modal')
    function abrirModal({titulo, sub, cuerpo, acciones, tam}) {
        cerrarModal()
        const fondo = el('div', 'k-modal'); fondo.id = 'modal'; fondo.setAttribute('role', 'dialog'); fondo.setAttribute('aria-modal', 'true')
        const t = el('div', 'k-modal-card' + (tam ? ' ' + tam : '')); const cab = el('div', 'k-modal-cab'); const tx = el('div')
        tx.append(el('h2', 'k-modal-titulo', titulo)); if (sub) tx.append(el('p', 'k-modal-sub', sub)); cab.append(tx)
        const pie = el('div', 'k-modal-pie'); const acc = el('div', 'acciones'); acc.append(...acciones); pie.append(acc)
        t.append(cab, cuerpo, pie); fondo.append(t); document.body.append(fondo)
        return {tarjeta: t, pie}
    }

    // Las tarjetas abiertas siguen abiertas aunque la lista se vuelva a pintar (clave unica)
    // etiquetas: [texto, tono] | nodo; tono: 'urgente' | 'proceso' | 'ok' | 'off' | ''
    const abiertas = new Set(), cerradas = new Set()
    function etiqueta(texto, tono) { return el('span', 'tc-etq' + (tono ? ' ' + tono : ''), texto) }
    function tarjeta({clave, id, titulo, sub, etiquetas = [], tono, cuerpo, acciones = [], rapida, abierta}) {
        const d = el('details', 'tc' + (tono ? ' tc-' + tono : ''))
        if (clave) d.dataset.clave = clave
        const cab = el('summary', 'tc-cab')
        if (id) cab.append(el('span', 'tc-id', id))
        const tx = el('span', 'tc-tx'); tx.append(el('span', 'tc-titulo', titulo)); if (sub) tx.append(el('span', 'tc-sub', sub))
        const etqs = el('span', 'tc-etqs')
        for (const e of etiquetas) if (e) etqs.append(Array.isArray(e) ? etiqueta(e[0], e[1]) : e)
        const flecha = el('span', 'tc-flecha'); flecha.setAttribute('aria-hidden', 'true')
        cab.append(tx, etqs)
        const btnRapido = typeof rapida === 'function' ? rapida() : rapida
        if (btnRapido) {
            const r = el('span', 'tc-rapida'); r.append(btnRapido)
            r.addEventListener('click', (e) => e.preventDefault())
            r.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation() })
            cab.append(r)
            d.classList.add('con-rapida')
        }
        cab.append(flecha)
        const det = el('div', 'tc-cuerpo')
        let armado = false
        const armar = () => {
            if (armado) return; armado = true
            const c = typeof cuerpo === 'function' ? cuerpo() : cuerpo
            if (c) det.append(...[].concat(c).filter(Boolean))
            const acc = (typeof acciones === 'function' ? acciones() : acciones).filter(Boolean)
            if (acc.length) { const a = el('div', 'tc-acciones'); a.append(...acc); det.append(a) }
        }
        d.append(cab, det)
        d.addEventListener('toggle', () => {
            if (d.open) armar()
            if (clave) { if (d.open) { abiertas.add(clave); cerradas.delete(clave) } else { abiertas.delete(clave); cerradas.add(clave) } }
        })
        if ((clave && abiertas.has(clave)) || (abierta && !(clave && cerradas.has(clave)))) { d.open = true; armar() }
        return d
    }
    function grupo(titulo, n, nota) {
        const h = el('h2', 'tc-grupo'); h.append(el('span', '', titulo))
        if (n !== undefined && n !== null) h.append(el('span', 'tc-grupo-n', String(n)))
        if (nota) h.append(el('span', 'tc-grupo-nota', nota))
        return h
    }
    function datos(pares) {
        const dl = el('dl', 'tc-datos')
        for (const [k, v] of pares) if (v !== undefined && v !== null && v !== '') { const f = el('div'); f.append(el('dt', '', k), el('dd', '', String(v))); dl.append(f) }
        return dl
    }

    // 'YYYY-MM-DD' -> texto en español sin desfase de zona horaria
    const fecha = (f, opciones) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('es-MX', {timeZone: 'UTC', ...opciones}) }

    return {$, moneda, centavos, dinero, el, boton, api, aviso, cerrarModal, hayModal, abrirModal, fecha, tarjeta, etiqueta, grupo, datos}
})()
