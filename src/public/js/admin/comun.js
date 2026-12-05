// Cada modulo registra sus vistas en Admin.vistas; admin/principal.js arma la navegacion
window.Admin = (() => {
    const {$, el, boton, api, cerrarModal} = window.UI
    const A = {datos: {categorias: [], productos: [], complementos: [], combos: [], hoy: ''}, pestana: 'resumen', filtro: 0, vistas: {}}
    const SIN_IMAGEN = '/img/sin-imagen.svg'
    const MODOS = [['base', 'Base'], ['removible', 'Removible'], ['extra', 'Extra']]

    const urlImagen = (n) => n ? '/img/productos/' + encodeURIComponent(n) : SIN_IMAGEN
    function foto(nombreImagen, alt) {
        const f = el('div', 'k-foto')
        const img = el('img', 'k-img')
        img.alt = alt || ''
        img.src = urlImagen(nombreImagen)
        img.addEventListener('error', () => { if (!img.src.endsWith(SIN_IMAGEN)) img.src = SIN_IMAGEN })
        f.append(img)
        return f
    }

    const abrirModal = ({chico, ...o}) => window.UI.abrirModal({...o, tam: chico ? 'chico' : ''})
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarModal() })

    function confirmar({titulo, texto, textoBoton, onOk}) {
        abrirModal({
            titulo, chico: true, cuerpo: el('div', 'k-modal-cuerpo', texto),
            acciones: [
                boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal),
                boton(textoBoton, 'k-btn k-btn-rojo', async () => { cerrarModal(); await onOk() })
            ]
        })
    }

    function casilla(nombre, detalle, marcada, onChange) {
        const label = el('label', 'k-casilla' + (marcada ? ' marcada' : ''))
        const input = el('input', 'k-chk'); input.type = 'checkbox'; input.checked = marcada
        const tx = el('span', 'k-casilla-texto'); tx.append(el('span', 'k-casilla-nombre', nombre))
        label.append(input, el('span', 'k-caja'), tx)
        if (detalle) label.append(el('span', 'k-casilla-precio', detalle))
        input.addEventListener('change', () => { label.classList.toggle('marcada', input.checked); onChange(input.checked) })
        return label
    }

    function erroresEn(cont, lista) {
        cont.replaceChildren()
        if (!lista.length) { cont.hidden = true; return }
        const ul = el('ul')
        for (const e of lista) ul.append(el('li', '', e))
        cont.append(ul); cont.hidden = false
        cont.scrollIntoView({block: 'nearest', behavior: 'smooth'})
    }

    async function cargar() {
        try {
            A.datos = await api('GET', '/api/admin/catalogo')
            if (A.filtro && !A.datos.categorias.some(c => c.id === A.filtro)) A.filtro = 0
            A.render()
        } catch (e) {
            $('a-vista').replaceChildren(el('p', 'a-vacio', (e.errores || ['No se pudo cargar el catálogo'])[0]))
        }
    }

    async function subirImagen(archivo, carpeta) {
        if (archivo.size > 3 * 1024 * 1024) throw new Error('La imagen pesa más de 3 MB')
        const r = await fetch('/api/admin/imagenes' + (carpeta ? '?carpeta=' + carpeta : ''), {method: 'POST', headers: {'Content-Type': archivo.type, 'X-Nombre': encodeURIComponent(archivo.name)}, body: archivo})
        if (r.status === 401) { window.location.href = '/login'; throw new Error('Sesión expirada') }
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error((j.errores || ['No se pudo subir la imagen'])[0])
        return j.imagen
    }
    const fechaCorta = (f) => window.UI.fecha(f, {day: 'numeric', month: 'short', year: 'numeric'})
    const sumarDias = (f, n) => { const [y, m, d] = f.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, d + n)); return x.toISOString().slice(0, 10) }
    function campoCon(etiqueta, input, prefijo) {
        const d = el('div'); const l = el('label', 'k-etiqueta', etiqueta); input.id = prefijo + '-' + etiqueta.replace(/\W/g, ''); l.htmlFor = input.id; d.append(l, input); return d
    }

    const fechaLarga = (f) => window.UI.fecha(f, {day: 'numeric', month: 'short'})
    const diaCorto = (f) => window.UI.fecha(f, {weekday: 'short', day: 'numeric'})
    const entero = new Intl.NumberFormat('es-MX')
    const tip = $('ad-tip')
    function mostrarTip(ev, lineas) {
        tip.replaceChildren(...lineas.map((t, i) => el(i ? 'span' : 'strong', '', t)))
        tip.hidden = false
        const r = ev.currentTarget.getBoundingClientRect()
        tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px'
        tip.style.top = (r.top + window.scrollY - tip.offsetHeight - 10) + 'px'
    }
    const ocultarTip = () => { tip.hidden = true }
    function kpi(etiqueta, valor, nota, clase) {
        const k = el('div', 'ad-kpi' + (clase ? ' ' + clase : ''))
        k.append(el('span', 'ad-kpi-etq', etiqueta), el('strong', 'ad-kpi-valor', valor))
        if (nota) k.append(el('span', 'ad-kpi-nota', nota))
        return k
    }
    function tarjeta(titulo, accion) {
        const c = el('section', 'ad-card')
        const cab = el('div', 'ad-card-cab'); cab.append(el('h3', '', titulo)); if (accion) cab.append(accion)
        c.append(cab); return c
    }
    function cabecera(titulo, sub, acciones) {
        const cab = el('div', 'a-cab'); const t = el('div'); t.append(el('h2', '', titulo)); if (sub) t.append(el('p', '', sub))
        cab.append(t); if (acciones) { const a = el('div', 'ad-cab-acciones'); a.append(...[].concat(acciones)); cab.append(a) }
        return cab
    }

    Object.assign(A, {SIN_IMAGEN, MODOS, foto, abrirModal, confirmar, casilla, erroresEn, cargar, subirImagen, fechaCorta, sumarDias, campoCon, fechaLarga, diaCorto, entero, mostrarTip, ocultarTip, kpi, tarjeta, cabecera})
    return A
})()
