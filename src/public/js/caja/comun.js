window.Caja = (() => {
    const {$, moneda, centavos, dinero, el, boton, api, aviso, cerrarModal, hayModal} = window.UI
    const minutos = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b }
    const enlace = (texto, href, clase) => { const a = el('a', clase || 'a-btn', texto); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a }
    const abrirModal = (o) => window.UI.abrirModal({...o, tam: o.tam || 'chico'})
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarModal() })

    function casilla({tipo, name, nombre, detalle, precio, imagen, marcada, onChange}) {
        const label = el('label', 'k-casilla')
        const input = el('input', 'k-chk'); input.type = tipo; if (name) input.name = name; input.checked = !!marcada
        if (marcada) label.classList.add('marcada')
        label.append(input, el('span', 'k-caja'))
        if (imagen !== undefined) {
            const img = el('img', 'k-casilla-img'); img.alt = ''; img.loading = 'lazy'; img.src = imagen
            img.addEventListener('error', () => { img.src = '/img/sin-imagen.svg' }, {once: true}); label.append(img)
        }
        const tx = el('span', 'k-casilla-texto'); tx.append(el('span', 'k-casilla-nombre', nombre))
        const det = el('span', 'k-casilla-detalle', detalle || ''); det.hidden = !detalle; tx.append(det)
        label.append(tx)
        if (precio !== undefined) label.append(el('span', 'k-casilla-precio', moneda.format(precio)))
        input.addEventListener('change', () => onChange(input.checked))
        return {label, input, det, base: detalle || ''}
    }
    function bloquear(t, razon) {
        t.label.classList.toggle('deshabilitada', !!razon)
        t.input.disabled = !!razon
        if (razon) { t.det.textContent = razon; t.det.hidden = false }
        else { t.det.textContent = t.base; t.det.hidden = !t.base }
    }
    function setDetalle(t, texto) {
        t.base = texto
        if (!t.input.disabled) { t.det.textContent = texto; t.det.hidden = !texto }
    }
    document.addEventListener('change', (ev) => {
        const i = ev.target
        if (!(i instanceof HTMLInputElement) || !i.classList.contains('k-chk')) return
        const grupo = i.type === 'radio' && i.name ? document.querySelectorAll('input.k-chk[type=radio][name="' + CSS.escape(i.name) + '"]') : [i]
        for (const x of grupo) { const l = x.closest('label'); if (l) l.classList.toggle('marcada', x.checked) }
    })
    const urlImagen = (n) => n ? '/img/eventos/' + encodeURIComponent(n) : '/img/sin-imagen.svg'

    const fechaCorta = (f) => window.UI.fecha(f, {weekday: 'short', day: 'numeric', month: 'short'})
    // evento: 'pedido' | 'inflables'. Una sola conexion SSE para todas las pestañas; devuelve la funcion para dejar de escuchar.
    const oyentes = new Set()
    let fuente = null
    function enVivo(evento, fn) {
        const o = {evento, fn}; oyentes.add(o)
        if (!fuente && window.EventSource) {
            fuente = new EventSource('/api/caja/stream')
            for (const ev of ['pedido', 'inflables', 'devolucion', 'extra']) fuente.addEventListener(ev, (m) => {
                let datos = {}; try { datos = JSON.parse(m.data) } catch (e) { /* sin datos */ }
                for (const x of oyentes) if (x.evento === ev) x.fn(datos)
            })
            fuente.addEventListener('open', () => { for (const x of oyentes) if (x.evento === 'conexion') x.fn(true) })
            fuente.addEventListener('error', () => {
                for (const x of oyentes) if (x.evento === 'conexion') x.fn(false)
                // EventSource no avisa si la sesion expiro: se comprueba aparte
                fetch('/api/caja/seguimiento', {cache: 'no-store'}).then(r => { if (r.status === 401) window.location.href = '/login' }).catch(() => {})
            })
        }
        if (evento === 'conexion' && fuente && fuente.readyState === 1) setTimeout(() => fn(true), 0)
        return () => oyentes.delete(o)
    }

    const modTxt = (m) => m.tipo === 'sin' ? 'SIN ' + m.nombre : m.tipo === 'incluye' ? '• ' + m.nombre : (m.tipo === 'extra' ? '+ ' : m.tipo === 'topping' ? 'Topping · ' : 'Dipp · ') + m.nombre + (m.precio ? ' (+' + dinero(centavos(m.precio)) + ')' : '')

    return {enlace, $, moneda, centavos, dinero, minutos, el, boton, api, aviso, abrirModal, cerrarModal, hayModal, casilla, bloquear, setDetalle, urlImagen, fechaCorta, enVivo, modTxt}
})()
