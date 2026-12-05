// Mientras un inflable esta en limpieza o mantenimiento, caja no lo puede rentar en ninguna fecha
(() => {
    const {$, el, boton, api, aviso, cerrarModal, hayModal} = window.UI
    const abrirModal = (o) => window.UI.abrirModal({...o, tam: 'chico'})
    const ESTADO = {disponible: ['Disponible', 'ok'], rentado: ['Rentado (fuera)', 'oro'], limpieza: ['Por limpiar', 'off'], mantenimiento: ['En mantenimiento', 'off']}
    const TXT = {disponible: 'Disponible', rentado: 'Rentado', limpieza: 'En limpieza', mantenimiento: 'En mantenimiento'}
    const RAPIDOS = {
        disponible: ['Lavado y secado', 'Desinfectado', 'Reparado y probado'],
        limpieza: ['Se ensució en el local', 'Limpieza programada'],
        mantenimiento: ['Costura rota', 'Fuga de aire', 'Falla del soplador', 'Mancha que no sale', 'Revisión de seguridad']
    }
    let datos = {inflables: [], historial: [], hoy: ''}
    let ultima = ''

    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarModal() })

    const hace = (min) => min === null ? '' : min < 1 ? 'recién' : min < 60 ? 'hace ' + min + ' min' : min < 1440 ? 'hace ' + Math.floor(min / 60) + ' h' : 'hace ' + Math.floor(min / 1440) + ' d'
    const fechaCorta = (f) => window.UI.fecha(f, {weekday: 'short', day: 'numeric', month: 'short'})
    const TONO = {mantenimiento: 'urgente', limpieza: 'urgente', rentado: 'proceso', disponible: 'ok'}
    const esAlerta = (i) => i.estado === 'mantenimiento' && i.ultimo && /^Dañado en devolución/.test(i.ultimo.motivo || '')
    function proximaTxt(p) { return p ? 'Próxima renta: ' + (p.dias === 0 ? 'HOY ' + p.inicio : p.dias === 1 ? 'mañana ' + p.inicio : fechaCorta(p.fecha) + ' ' + p.inicio) + ' · ' + p.folio : '' }

    function tarjeta(i) {
        const [txt] = ESTADO[i.estado]
        const pendiente = i.estado === 'limpieza' || i.estado === 'mantenimiento'
        const p = i.proxima
        const prisa = pendiente && p && p.dias <= 1 ? [p.dias === 0 ? 'Se renta HOY ' + p.inicio : 'Se renta mañana', p.dias === 0 ? 'urgente' : 'proceso'] : null
        const alerta = esAlerta(i)
        return window.UI.tarjeta({
            clave: 'm' + i.id, titulo: i.nombre, tono: alerta || (pendiente && p && p.dias === 0) ? 'urgente' : pendiente ? 'proceso' : '', abierta: alerta || (pendiente && p && p.dias === 0),
            sub: [i.desde ? hace(i.minutos) : '', pendiente && i.ultimo && i.ultimo.motivo ? i.ultimo.motivo : '', !prisa ? proximaTxt(p) : ''].filter(Boolean).join(' · '),
            etiquetas: [alerta ? ['Falla reportada', 'urgente'] : null, prisa, [txt, TONO[i.estado]]],
            cuerpo: () => {
                const fila = el('div', 'tc-media')
                if (i.imagen) { const img = el('img', 'tc-foto'); img.alt = ''; img.src = '/img/eventos/' + encodeURIComponent(i.imagen); img.addEventListener('error', () => img.remove(), {once: true}); fila.append(img) }
                fila.append(window.UI.datos([['Registró', i.ultimo && i.ultimo.usuario && i.estado !== 'disponible' ? i.ultimo.usuario : null], ['Próxima renta', p ? proximaTxt(p).replace('Próxima renta: ', '') : 'Sin rentas próximas']]))
                return fila
            },
            rapida: i.estado === 'limpieza' ? () => boton('Limpieza terminada', 'k-btn k-btn-rojo tc-btn-rapido', () => abrirCambio(i, 'disponible'))
                : i.estado === 'mantenimiento' ? () => boton('Reparado', 'k-btn k-btn-rojo tc-btn-rapido', () => abrirCambio(i, 'disponible')) : null,
            acciones: () => i.estado === 'limpieza' ? [boton('Necesita reparación', 'a-btn', () => abrirCambio(i, 'mantenimiento'))]
                : i.estado === 'mantenimiento' ? [boton('Pasar a limpieza', 'a-btn', () => abrirCambio(i, 'limpieza'))]
                    : i.estado === 'disponible' ? [boton('Enviar a limpieza', 'a-btn', () => abrirCambio(i, 'limpieza')), boton('Enviar a mantenimiento', 'a-btn', () => abrirCambio(i, 'mantenimiento'))]
                        : [el('p', 'tc-sub', 'En renta con un cliente.')]
        })
    }

    function abrirCambio(i, nuevo) {
        const cuerpo = el('div', 'k-modal-cuerpo')
        const obligatorio = nuevo === 'mantenimiento'
        const inp = el('input', 'k-campo'); inp.type = 'text'; inp.maxLength = 255; inp.id = 'm-motivo'
        const l = el('label', 'k-etiqueta', obligatorio ? 'Qué necesita (obligatorio)' : 'Nota (opcional)'); l.htmlFor = 'm-motivo'
        const chips = el('div', 'a-chips a-chips-chicos')
        for (const r of RAPIDOS[nuevo] || []) chips.append(boton(r, 'a-chip', () => { inp.value = r; refrescar() }))
        const efecto = nuevo === 'disponible' ? 'Quedará disponible para renta.' : 'No se podrá rentar hasta marcarlo disponible.'
        cuerpo.append(el('p', '', '«' + i.nombre + '»: ' + TXT[i.estado] + ' → ' + TXT[nuevo]), el('p', 'a-ayuda', efecto), l, inp, chips)
        const ok = boton(nuevo === 'disponible' ? 'Marcar disponible' : 'Confirmar', 'k-btn k-btn-rojo', async () => {
            ok.disabled = true
            try {
                await api('POST', '/api/mantenimiento/inflables/' + i.id + '/estado', {estado: nuevo, motivo: inp.value.trim()})
                cerrarModal(); aviso('«' + i.nombre + '» ahora está: ' + TXT[nuevo]); cargar(true)
            } catch (e) { cerrarModal(); aviso(e.errores[0], true); cargar(true) }
        })
        function refrescar() { ok.disabled = obligatorio && inp.value.trim().length < 3 }
        inp.addEventListener('input', refrescar); refrescar()
        abrirModal({titulo: nuevo === 'disponible' ? 'Marcar disponible' : nuevo === 'limpieza' ? 'Enviar a limpieza' : 'Enviar a mantenimiento', sub: i.nombre, cuerpo, acciones: [boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal), ok]})
        inp.focus()
    }

    const VISTAS = {pendientes: ['Inflables', ''], historial: ['Historial', 'Últimos cambios de estado.']}
    const vistaDeHash = () => location.hash.slice(1) === 'historial' ? 'historial' : 'pendientes'
    window.addEventListener('hashchange', () => { pintar(); window.scrollTo(0, 0) })
    const cuenta = (e) => datos.inflables.filter(i => i.estado === e).length
    const bloqueaHoy = (i) => (i.estado === 'limpieza' || i.estado === 'mantenimiento') && i.proxima && i.proxima.dias === 0
    const urgencia = (a, b) => (a.proxima ? a.proxima.dias : 999) - (b.proxima ? b.proxima.dias : 999)

    function pintar() {
        const vista = vistaDeHash()
        const [titulo, sub] = VISTAS[vista]
        const pend = cuenta('limpieza') + cuenta('mantenimiento')
        window.Lateral.pintar([['Mantenimiento', [['pendientes', 'Inflables', 'pendientes', pend || null, true], ['historial', 'Historial', 'historial']]]], vista)
        $('m-titulo').textContent = titulo; $('m-sub').textContent = sub; $('m-sub').hidden = !sub
        document.title = titulo + ' · Mantenimiento'

        const cont = $('m-vista')
        const {grupoP} = window.UI
        const vacio = (t) => el('p', 'tc-vacio', t)
        if (vista === 'historial') {
            cont.replaceChildren(...(datos.historial.length ? datos.historial.map((h, n) => window.UI.tarjeta({
                clave: 'mh' + n + h.cuando + h.inflable, titulo: h.inflable + ': ' + (h.anterior ? TXT[h.anterior] + ' → ' : '') + TXT[h.nuevo],
                sub: h.cuando + ' · ' + h.usuario, tono: h.nuevo === 'disponible' ? 'ok' : h.nuevo === 'rentado' ? 'proceso' : 'urgente',
                etiquetas: [[TXT[h.nuevo], h.nuevo === 'disponible' ? 'ok' : h.nuevo === 'rentado' ? 'proceso' : 'urgente']],
                cuerpo: () => window.UI.datos([['Cuándo', h.cuando], ['Quién', h.usuario], ['Renta', h.folio || '—'], ['Motivo', h.motivo || '—']])
            })) : [vacio('Aún no hay cambios.')]))
        } else if (vista === 'pendientes') {
            const de = (e) => datos.inflables.filter(i => i.estado === e)
            const prioridad = (i) => (esAlerta(i) || bloqueaHoy(i) ? 0 : 1)
            const dias = (i) => i.proxima ? i.proxima.dias : 999
            const pend = [...de('mantenimiento'), ...de('limpieza')].sort((a, b) => prioridad(a) - prioridad(b) || dias(a) - dias(b) || (a.estado === 'mantenimiento' ? -1 : 1))
            const urg = pend.filter(i => prioridad(i) === 0).length
            const normales = [...de('rentado'), ...de('disponible')]
            const normal = el('details', 'tk-plegado'); normal.append(el('summary', '', 'Ver ' + normales.length + ' inflables'), ...normales.map(tarjeta))
            cont.replaceChildren(
                grupoP('m-alertas', 'Por atender', pend.length, urg ? urg + (urg === 1 ? ' urgente' : ' urgentes') : '', urg ? 'critico' : pend.length ? 'aviso' : ''),
                ...(pend.length ? pend.map(tarjeta) : [vacio('Nada pendiente: todo se puede rentar.')]),
                grupoP('m-normal', 'Operando con normalidad', normales.length, pend.length ? '' : 'Todo en orden', 'ok'), ...(normales.length ? [normal] : []))
        }
    }

    async function cargar(forzar) {
        try { datos = await api('GET', '/api/mantenimiento/inflables') } catch (e) { if (forzar) aviso(e.errores ? e.errores[0] : 'Sin conexión', true); return }
        const firma = JSON.stringify([datos.inflables.map(i => [i.id, i.estado, i.proxima && i.proxima.folio]), datos.historial.length])
        if (forzar || firma !== ultima) { ultima = firma; if (!hayModal()) pintar() }
    }

    function conectar() {
        if (!window.EventSource) return
        const es = new EventSource('/api/mantenimiento/stream')
        es.addEventListener('open', () => cargar(false))
        es.addEventListener('inflables', () => cargar(false))
        es.addEventListener('error', () => { fetch('/api/mantenimiento/inflables', {cache: 'no-store'}).then(r => { if (r.status === 401 || r.status === 403) window.location.href = '/login' }).catch(() => {}) })
    }

    cargar(true)
    conectar()
    setInterval(() => { if (!document.hidden && !hayModal()) cargar(false) }, 60000)
})()
