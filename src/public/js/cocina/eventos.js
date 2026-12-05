// Aviso superior el dia del evento: franja desde 2 h antes, banda roja los ultimos 30 min, banda oscura en curso
window.CocinaEventos = (() => {
    const {$, el} = window.UI
    const ESTADO = {programada: ['Programada', 'neutral'], en_preparacion: ['En preparación', 'warn'], lista: ['Lista para entregar', 'ok'], entregada: ['Entregada', 'ok'], cancelada: ['Cancelada', 'off']}
    const ACCION = {programada: ['Empezar a preparar', 'en_preparacion'], en_preparacion: ['Marcar como lista', 'lista'], lista: ['Marcar como entregada', 'entregada']}
    const ACTIVA = ['programada', 'en_preparacion', 'lista']
    const URGENTE = 30 * 60

    let datos = {eventos: [], hoy: '', aviso_minutos: 120}
    let base = Date.now()
    let opciones = {}
    let abierto = null
    const sonados = new Set() // "id:nivel" que ya sonaron (cada nivel suena una vez)
    let primeraCarga = true

    const segInicio = (e) => e.seg_inicio - Math.floor((Date.now() - base) / 1000)
    const segFin = (e) => e.seg_fin - Math.floor((Date.now() - base) / 1000)
    const enAlerta = (e) => ACTIVA.includes(e.estado) && e.es_hoy && segInicio(e) <= datos.aviso_minutos * 60 && segFin(e) > 0
    const nivel = (e) => segInicio(e) <= 0 ? 'curso' : segInicio(e) <= URGENTE ? 'urgente' : 'aviso'
    const piezas = (e) => e.items.reduce((s, i) => s + i.cantidad, 0)
    const porId = (id) => datos.eventos.find(e => e.id === id)
    const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1)
    const fechaLarga = (f) => window.UI.fecha(f, {weekday: 'long', day: 'numeric', month: 'long'})
    const moverDia = (f, n) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10) }
    const restar = (h, min) => { const [a, b] = h.split(':').map(Number); const t = Math.max(0, a * 60 + b - min); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') }
    function duracion(seg) {
        const s = Math.max(0, seg), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
        return h ? h + ' h ' + String(m).padStart(2, '0') + ' min' : Math.max(1, m) + ' min'
    }
    const cuenta = (e) => segInicio(e) > 0 ? duracion(segInicio(e)) : 'En curso'

    async function cargar() {
        try {
            const r = await fetch('/api/cocina/eventos', {cache: 'no-store'})
            if (r.status === 401 || r.status === 403) { window.location.href = '/login'; return }
            if (!r.ok) throw new Error()
            datos = await r.json(); base = Date.now()
            pintar()
        } catch (e) { /* se reintenta en la siguiente sincronizacion */ }
    }

    // Los pasos intermedios se aplican directo; la entrega (sale de la pantalla) pide confirmacion
    async function avanzar(e, boton) {
        const estado = ACCION[e.estado][1]
        if (estado === 'entregada') {
            const ok = await window.Confirmar({
                titulo: '¿Entregar el ' + e.paquete + '?', sub: e.folio + ' · ' + e.cliente + ' · ' + (e.espacio || 'evento'),
                lista: {titulo: 'Verifica que vaya completo', etiqueta: piezas(e) + ' piezas', items: e.items.map(i => [i.cantidad, i.descripcion])},
                nota: 'La comanda sale del aviso y queda como entregada.', textoOk: 'Sí, entregada'
            })
            if (!ok) return
        }
        if (boton) boton.disabled = true
        try {
            const r = await fetch('/api/cocina/eventos/' + e.id + '/estado', {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({estado})})
            if (r.status === 401 || r.status === 403) { window.location.href = '/login'; return }
            const j = await r.json().catch(() => ({}))
            if (!r.ok) { if (opciones.avisar) opciones.avisar((j.errores || ['No se pudo actualizar'])[0], true) }
            else if (opciones.avisar) opciones.avisar(e.folio + ': ' + ESTADO[estado][0].toLowerCase())
            if (r.ok && estado === 'entregada') cerrarPanel()
        } catch (err) { /* sin conexion */ }
        await cargar()
    }

    function pintarAviso() {
        const zona = $('c-alertas'); if (!zona) return
        const lista = datos.eventos.filter(enAlerta).sort((a, b) => segInicio(a) - segInicio(b))
        for (const e of lista) {
            const clave = e.id + ':' + (nivel(e) === 'aviso' ? 'a' : 'u')
            if (!sonados.has(clave)) { sonados.add(clave); if (!primeraCarga && opciones.pitar) opciones.pitar(nivel(e) !== 'aviso') }
        }
        primeraCarga = false
        zona.hidden = lista.length === 0
        if (!lista.length) { zona.replaceChildren(); return }
        const e = lista[0], n = nivel(e)
        const a = el('div', 'kds-aviso ' + n + ' ' + e.estado)
        if (n !== 'aviso') a.setAttribute('role', 'alert')
        if (n === 'aviso') {
            const ico = el('span', 'kds-aviso-ico'); ico.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/></svg>'
            const txt = el('span', 'kds-aviso-txt')
            txt.append(document.createTextNode('Evento a las '), el('b', '', e.inicio), document.createTextNode(' · ' + e.paquete + ' · ' + (e.invitados ? e.invitados + ' personas' : e.cliente) + (e.espacio ? ' · ' + e.espacio : '')))
            const est = e.estado !== 'programada' ? el('span', 'ad-pill ' + ESTADO[e.estado][1], ESTADO[e.estado][0]) : null
            const f = el('span', 'kds-aviso-faltan', 'Faltan')
            const c = el('strong', 'kds-aviso-cuenta', cuenta(e)); c.dataset.cuenta = e.id
            a.append(ico, txt, ...(est ? [est] : []), f, c, botonVer(e, 'Ver comanda', 'kds-aviso-btn'))
        } else {
            const reloj = el('div', 'kds-banda-reloj')
            const c = el('strong', '', cuenta(e)); c.dataset.cuenta = e.id
            reloj.append(el('span', '', n === 'curso' ? 'Evento' : 'Evento en'), c)
            const info = el('div', 'kds-banda-info')
            const tit = el('div', 'kds-banda-tit'); tit.append(el('span', '', e.paquete))
            if (e.estado !== 'programada') tit.append(el('span', 'kds-banda-estado', ESTADO[e.estado][0]))
            info.append(tit, el('span', 'kds-banda-meta', [e.inicio + ' – ' + e.fin, e.invitados ? e.invitados + ' personas' : '', e.espacio || '', piezas(e) + ' piezas'].filter(Boolean).join(' · ')))
            const txtBtn = e.estado === 'programada' ? 'Ver comanda y preparar' : e.estado === 'en_preparacion' ? 'Ver comanda' : 'Ver y entregar'
            a.append(reloj, el('span', 'kds-banda-sep'), info, botonVer(e, txtBtn, 'kds-banda-btn'))
        }
        if (lista.length > 1) { const mas = el('a', 'kds-aviso-mas', '+' + (lista.length - 1) + ' evento' + (lista.length > 2 ? 's' : '')); mas.href = '#eventos'; a.append(mas) }
        zona.replaceChildren(a)
    }
    function botonVer(e, texto, clase) {
        const b = el('button', clase, texto); b.type = 'button'
        b.addEventListener('click', () => abrirPanel(e.id))
        return b
    }

    function abrirPanel(id) { abierto = id; pintarPanel(); const b = document.querySelector('.kds-panel .kds-panel-accion, .kds-panel .kds-cerrar'); if (b) b.focus() }
    function cerrarPanel() { abierto = null; const p = $('ev-panel'); if (p) p.remove() }
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && abierto && !document.querySelector('.cf-fondo')) cerrarPanel() })

    function pintarPanel() {
        const previo = $('ev-panel')
        const e = abierto ? porId(abierto) : null
        if (!e) { if (previo) previo.remove(); abierto = null; return }
        const capa = el('div', 'kds-panel-capa'); capa.id = 'ev-panel'
        capa.addEventListener('click', (ev) => { if (ev.target === capa) cerrarPanel() })
        const p = el('aside', 'kds-panel'); p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true'); p.setAttribute('aria-label', 'Comanda de evento ' + e.folio)
        const cab = el('div', 'kds-panel-cab')
        const fila = el('div', 'kds-panel-fila')
        const cerrar = el('button', 'kds-cerrar'); cerrar.type = 'button'; cerrar.setAttribute('aria-label', 'Cerrar'); cerrar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
        cerrar.addEventListener('click', cerrarPanel)
        fila.append(el('span', 'kds-panel-tag', 'Comanda de evento · ' + e.folio), el('span', 'ad-pill ' + ESTADO[e.estado][1], ESTADO[e.estado][0]), cerrar)
        const datosEv = el('div', 'kds-panel-datos')
        const dato = (k, v) => { const d = el('div'); d.append(el('span', '', k), el('strong', '', v)); return d }
        datosEv.append(dato('Horario', e.inicio + ' – ' + e.fin), dato('Personas', e.invitados ? String(e.invitados) : '—'), dato('Lugar', e.espacio || '—'))
        cab.append(fila, el('h2', 'kds-panel-titulo', e.paquete), el('p', 'kds-panel-cliente', e.cliente + (e.es_hoy ? '' : ' · ' + capital(fechaLarga(e.fecha)))), datosEv)
        const cuerpo = el('div', 'kds-panel-cuerpo')
        const sub = el('div', 'kds-panel-sub'); sub.append(el('span', '', 'A preparar'), el('span', 'kds-fijo', piezas(e) + ' piezas · cantidades fijas'))
        const ul = el('ul', 'kds-panel-items')
        for (const i of e.items) { const li = el('li'); li.append(el('b', '', String(i.cantidad)), el('span', '', i.descripcion)); ul.append(li) }
        if (!e.items.length) ul.append(el('li', 'kds-vacio-item', 'Paquete sin contenido registrado: consulta con caja'))
        cuerpo.append(sub, ul)
        if (e.notas) cuerpo.append(el('p', 'kds-panel-nota', 'Nota de caja: ' + e.notas))
        if (e.preparacion || e.lista || e.entregada) cuerpo.append(el('p', 'kds-panel-pasos', [e.preparacion ? 'Preparación ' + e.preparacion : '', e.lista ? 'Lista ' + e.lista : '', e.entregada ? 'Entregada ' + e.entregada : ''].filter(Boolean).join(' · ') + (e.actualizado_por ? ' · ' + e.actualizado_por : '')))
        const pie = el('div', 'kds-panel-pie')
        const r = el('div', 'kds-panel-reloj')
        if (ACTIVA.includes(e.estado) && e.es_hoy) { const c = el('strong', '', cuenta(e)); c.dataset.cuenta = e.id; r.append(el('span', '', segInicio(e) > 0 ? 'Empieza en' : 'Evento'), c) }
        else r.append(el('span', '', e.es_hoy ? 'Hoy' : 'Fecha'), el('strong', 'chico', e.es_hoy ? e.inicio + ' h' : capital(fechaLarga(e.fecha))))
        pie.append(r)
        if (ACCION[e.estado]) {
            if (e.estado === 'programada' && !e.es_hoy) pie.append(el('span', 'kds-panel-espera', 'Se prepara el día del evento'))
            else { const b = el('button', 'kds-panel-accion ' + e.estado, ACCION[e.estado][0]); b.type = 'button'; b.addEventListener('click', () => avanzar(e, b)); pie.append(b) }
        }
        p.append(cab, cuerpo, pie); capa.append(p)
        if (previo) previo.replaceWith(capa); else document.body.append(capa)
    }

    function pintarAgenda() {
        const cont = $('ev-lista'); if (!cont) return
        const hoy = datos.hoy, manana = hoy ? moverDia(hoy, 1) : ''
        const lista = datos.eventos.filter(e => ACTIVA.includes(e.estado) || e.fecha === hoy)
        if (!lista.length) {
            cont.replaceChildren(el('p', 'tc-vacio', 'No hay comandas de evento programadas. Cuando caja registre una renta con paquete de comida aparecerá aquí.'))
            return
        }
        const grupos = new Map()
        for (const e of lista) { if (!grupos.has(e.fecha)) grupos.set(e.fecha, []); grupos.get(e.fecha).push(e) }
        const nodos = []
        for (const [f, evs] of [...grupos.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
            evs.sort((a, b) => !ACTIVA.includes(a.estado) - !ACTIVA.includes(b.estado) || a.inicio.localeCompare(b.inicio))
            const titulo = f === hoy ? 'Hoy' : f === manana ? 'Mañana' : capital(fechaLarga(f))
            nodos.push(window.UI.grupo(titulo, evs.length, f === hoy || f === manana ? capital(fechaLarga(f)) : ''), ...evs.map(fila))
        }
        cont.replaceChildren(...nodos)
    }
    function fila(e) {
        const activa = ACTIVA.includes(e.estado)
        const alerta = enAlerta(e)
        let estTxt = ESTADO[e.estado][0]
        let tono = {programada: '', en_preparacion: 'proceso', lista: 'ok', entregada: 'ok', cancelada: 'off'}[e.estado]
        if (alerta && e.estado === 'programada') { estTxt = segInicio(e) > 0 ? 'Empieza en ' + duracion(segInicio(e)) : 'En curso'; tono = 'urgente' }
        const est = window.UI.etiqueta(estTxt, tono); if (alerta && e.estado === 'programada') est.dataset.cuentaPill = e.id
        return window.UI.tarjeta({
            clave: 'e' + e.id, id: e.inicio, titulo: e.paquete, tono: activa ? (tono || '') : 'off',
            sub: e.folio + ' · ' + e.cliente + (e.invitados ? ' · ' + e.invitados + ' personas' : '') + (e.espacio ? ' · ' + e.espacio : ''),
            etiquetas: [est, [piezas(e) + ' piezas', '']],
            cuerpo: () => {
                const ul = el('ul', 'tc-items')
                for (const i of e.items) { const li = el('li'); li.append(el('span', 'tc-cant', String(i.cantidad)), el('span', '', i.descripcion)); ul.append(li) }
                if (!e.items.length) ul.append(el('li', '', 'Paquete sin contenido registrado: consulta con caja'))
                const pasos = [e.preparacion ? 'Preparación ' + e.preparacion : '', e.lista ? 'Lista ' + e.lista : '', e.entregada ? 'Entregada ' + e.entregada : ''].filter(Boolean).join(' · ')
                return [window.UI.datos([['Horario', e.inicio + ' – ' + e.fin], ['Personas', e.invitados || '—'], ['Lugar', e.espacio || '—'], ['Cliente', e.cliente]]), ul,
                    e.notas ? el('p', 'tc-nota', 'Nota de caja: ' + e.notas) : null,
                    pasos ? el('p', 'tc-sub', pasos + (e.actualizado_por ? ' · ' + e.actualizado_por : '')) : null,
                    activa && e.es_hoy && !alerta && segInicio(e) > 0 ? el('p', 'tc-sub', 'Aviso a las ' + restar(e.inicio, datos.aviso_minutos)) : null]
            },
            acciones: () => {
                if (!activa) return [el('span', 'tc-sub', e.estado === 'entregada' ? 'Entregada ' + (e.entregada || '') : 'Caja canceló la renta')]
                if (!e.es_hoy) return [el('span', 'tc-sub', 'Se prepara el día del evento')]
                return []
            },
            rapida: activa && e.es_hoy ? () => {
                const b = el('button', 'k-btn kds-accion tc-btn-rapido ' + {programada: 'pendiente', en_preparacion: 'en_preparacion', lista: 'listo'}[e.estado], ACCION[e.estado][0]); b.type = 'button'
                b.addEventListener('click', () => avanzar(e, b))
                return b
            } : null
        })
    }

    function pintar() {
        pintarAviso(); pintarAgenda(); pintarPanel()
        if (opciones.alCambiar) opciones.alCambiar()
    }

    let ultimaFirma = ''
    setInterval(() => {
        const firma = datos.eventos.filter(enAlerta).map(e => e.id + nivel(e)).join(',')
        if (firma !== ultimaFirma) { ultimaFirma = firma; pintar(); return }
        for (const e of datos.eventos) {
            for (const n of document.querySelectorAll('[data-cuenta="' + e.id + '"]')) n.textContent = cuenta(e)
            const p = document.querySelector('[data-cuenta-pill="' + e.id + '"]'); if (p) p.textContent = segInicio(e) > 0 ? 'Empieza en ' + duracion(segInicio(e)) : 'En curso'
        }
    }, 1000)
    setInterval(cargar, 5 * 60 * 1000)

    return {
        iniciar(o) { opciones = o || {}; cargar() },
        cargar,
        cuenta: () => datos.eventos.filter(e => e.es_hoy && ACTIVA.includes(e.estado)).length,
        hayAlerta: () => datos.eventos.some(enAlerta)
    }
})()
