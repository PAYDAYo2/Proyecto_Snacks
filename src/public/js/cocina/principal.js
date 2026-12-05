(() => {
    const {$, el} = window.UI
    const ACCION = {pendiente: ['Empezar', 'en_preparacion'], en_preparacion: ['Marcar listo', 'listo'], listo: ['Entregado', 'entregado']}

    const pedidos = new Map()
    const recientes = new Set()
    let audio = null

    function guardar(c) {
        pedidos.set(c.id, {...c, recibidoEn: Date.now() - c.segundos * 1000})
    }

    async function cargar() {
        try {
            const r = await fetch('/api/cocina/pedidos', {cache: 'no-store'})
            if (r.status === 401 || r.status === 403) { window.location.href = '/login'; return }
            if (!r.ok) throw new Error()
            const lista = await r.json()
            pedidos.clear()
            for (const c of lista) guardar(c)
            render()
        } catch (e) { /* el indicador de conexion ya avisa; se reintenta al reconectar */ }
    }

    function conectar() {
        const es = new EventSource('/api/cocina/stream')
        es.addEventListener('open', () => { cargar(); window.CocinaEventos.cargar() })
        es.addEventListener('nuevo', (ev) => {
            const c = JSON.parse(ev.data)
            const esNuevo = !pedidos.has(c.id)
            guardar(c)
            if (esNuevo) { recientes.add(c.id); setTimeout(() => { recientes.delete(c.id); render() }, 8000); pitar() }
            render()
        })
        es.addEventListener('eventos', (ev) => {
            let d = {}; try { d = JSON.parse(ev.data) } catch (e) { /* sin datos */ }
            if (d.nuevo) avisar('Caja registró una renta con paquete: nueva comanda de evento programada')
            if (d.estado === 'cancelada' && d.reservacion_id) avisar('Caja canceló una renta: su comanda de evento se retiró', true)
            window.CocinaEventos.cargar()
        })
        es.addEventListener('estado', (ev) => {
            const {id, estado} = JSON.parse(ev.data)
            const c = pedidos.get(id)
            if (estado === 'cancelado') {
                if (c) { pedidos.delete(id); avisar('Caja canceló el pedido #' + String(id).padStart(4, '0') + (c.cliente ? ' (' + c.cliente + ')' : '') + ': no lo prepares', true); pitar() }
            } else if (estado === 'entregado') pedidos.delete(id)
            else if (c) c.estado = estado
            else cargar()
            render()
            if (historialAbierto()) cargarHistorial()
        })
        es.addEventListener('error', () => {
            // EventSource no avisa si la sesion expiro: se comprueba aparte
            fetch('/api/cocina/pedidos', {cache: 'no-store'}).then(r => { if (r.status === 401 || r.status === 403) window.location.href = '/login' }).catch(() => {})
        })
    }

    async function avanzar(c, boton) {
        if (ACCION[c.estado][1] === 'entregado') {
            const ok = await window.Confirmar({
                titulo: '¿Entregar el pedido #' + String(c.id).padStart(4, '0') + '?', sub: c.cliente + ' · ' + (c.destino === 'comedor' ? 'Comedor, mesa ' + c.mesa : 'Para llevar'),
                lista: {titulo: 'Verifica que vaya completo', items: c.items.map(i => [i.cantidad + '×', i.nombre + (i.sin.length ? ' · sin ' + i.sin.join(', ') : '') + (i.extras.length ? ' · + ' + i.extras.join(', ') : '')])},
                nota: 'La comanda sale del tablero y pasa al historial.', textoOk: 'Sí, entregado'
            })
            if (!ok) return
        }
        boton.disabled = true
        try {
            const r = await fetch('/api/cocina/pedidos/' + c.id + '/estado', {
                method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({estado: ACCION[c.estado][1]})
            })
            if (r.status === 401 || r.status === 403) { window.location.href = '/login'; return }
            if (!r.ok) {
                const j = await r.json().catch(() => ({}))
                if (j.errores) avisar(j.errores[0], true)
                await cargar()
            }
            // si fue bien, el cambio llega (tambien a esta pantalla) por el canal en vivo
        } catch (e) { boton.disabled = false }
    }

    function pitar(fuerte) {
        if (!audio) return
        try {
            const t = audio.currentTime
            for (const [i, hz] of (fuerte ? [988, 1319, 988, 1319, 1568] : [880, 1175]).entries()) {
                const o = audio.createOscillator(), g = audio.createGain()
                o.type = 'sine'; o.frequency.value = hz
                g.gain.setValueAtTime(0.0001, t + i * 0.22); g.gain.exponentialRampToValueAtTime(0.35, t + i * 0.22 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.2)
                o.connect(g); g.connect(audio.destination); o.start(t + i * 0.22); o.stop(t + i * 0.22 + 0.22)
            }
        } catch (e) { /* sin audio disponible */ }
    }
    // El navegador solo deja reproducir sonido despues del primer toque en la pantalla
    function prepararAudio() {
        if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)() } catch (e) { return false } }
        if (audio.state === 'suspended') audio.resume()
        return true
    }
    document.addEventListener('pointerdown', prepararAudio, {once: true})

    const minutos = (c) => Math.floor((Date.now() - c.recibidoEn) / 60000)
    function textoTiempo(c) { const m = minutos(c); return m < 1 ? 'Ahora' : m + ' min' }
    function claseTiempo(c) { const m = minutos(c); return 'tc-etq' + (c.estado !== 'listo' ? (m >= 15 ? ' urgente' : m >= 10 ? ' proceso' : '') : '') }
    const ESTADO_TXT = {pendiente: ['Por preparar', 'urgente'], en_preparacion: ['Preparando', 'proceso'], listo: ['Listo', 'ok']}

    const avisar = (texto, error) => window.UI.aviso(texto, error, 7000)
    const folio = (id) => '#' + String(id).padStart(4, '0')

    function chips(item) {
        const cont = el('div', 'c-mods')
        for (const n of item.incluye || []) cont.append(el('span', 'c-chip incluye', n))
        for (const n of item.sin) cont.append(el('span', 'c-chip sin', 'SIN ' + n))
        for (const n of item.extras) cont.append(el('span', 'c-chip extra', '+ ' + n))
        for (const n of item.toppings) cont.append(el('span', 'c-chip topping', '+ ' + n))
        return cont
    }
    function listaProductos(items) {
        const ul = el('ul', 'tc-items kds-items-lista')
        for (const it of items) {
            const li = el('li'); const b = el('div')
            const nom = el('strong', 'c-prod', it.nombre); if (it.combo) nom.append(el('span', 'kds-combo', 'Combo'))
            b.append(nom)
            if (it.sin.length || it.extras.length || it.toppings.length || (it.incluye || []).length) b.append(chips(it))
            li.append(el('span', 'tc-cant', it.cantidad + '×'), b); ul.append(li)
        }
        return ul
    }

    const abiertas = new Set()
    function tarjeta(c) {
        const piezas = c.items.reduce((s, i) => s + i.cantidad, 0)
        const abierta = abiertas.has(c.id)
        const card = el('article', 'kb-ticket ' + c.estado + (recientes.has(c.id) ? ' tc-nueva' : '') + (abierta ? ' abierta' : ''))
        card.setAttribute('aria-label', 'Comanda ' + folio(c.id))
        const cab = el('header', 'kb-cab')
        const t = el('span', claseTiempo(c) + ' kb-tiempo', textoTiempo(c)); t.dataset.tiempo = c.id
        const id = el('div', 'kb-id'); id.append(el('strong', '', folio(c.id)), el('span', 'kb-destino ' + c.destino, c.destino === 'comedor' ? 'Mesa ' + c.mesa : 'Para llevar'))
        cab.append(id, ...(recientes.has(c.id) ? [el('span', 'tc-etq urgente', 'Nuevo')] : []), t)

        const conCambios = c.items.some(i => i.sin.length || i.extras.length || i.toppings.length)
        const detalleId = 'kb-det-' + c.id
        const tog = el('button', 'kb-toggle'); tog.type = 'button'
        tog.setAttribute('aria-expanded', String(abierta)); tog.setAttribute('aria-controls', detalleId)
        const tx = el('span', 'kb-toggle-tx')
        tx.append(el('span', 'kb-cliente', (c.cliente || 'Sin nombre') + ' · ' + piezas + (piezas === 1 ? ' producto' : ' productos')),
            el('span', 'kb-resumen', c.items.map(i => i.cantidad + '× ' + i.nombre).join(', ')))
        tog.append(tx, ...(conCambios ? [el('span', 'kb-cambios', 'Con cambios')] : []), el('span', 'kb-chevron'))
        const det = listaProductos(c.items); det.id = detalleId; det.hidden = !abierta
        tog.addEventListener('click', () => {
            const abrir = !abiertas.has(c.id)
            abrir ? abiertas.add(c.id) : abiertas.delete(c.id)
            det.hidden = !abrir; card.classList.toggle('abierta', abrir); tog.setAttribute('aria-expanded', String(abrir))
        })
        const b = el('button', 'k-btn kds-accion kb-accion ' + c.estado, ACCION[c.estado][0]); b.type = 'button'
        b.addEventListener('click', () => avanzar(c, b))
        card.append(cab, tog, det, b)
        return card
    }

    function render() {
        const todos = [...pedidos.values()].sort((a, b) => a.recibidoEn - b.recibidoEn)
        for (const id of abiertas) if (!pedidos.has(id)) abiertas.delete(id)
        const COLS = [['pendiente', 'Por preparar', 'No hay comandas nuevas.'], ['en_preparacion', 'En preparación', 'Nada en preparación.'], ['listo', 'Listos para entregar', 'Nada por entregar.']]
        const tablero = el('div', 'kb-tablero')
        for (const [estado, titulo, vacio] of COLS) {
            const lista = todos.filter(c => c.estado === estado)
            const col = el('section', 'kb-col ' + estado); col.setAttribute('aria-label', titulo)
            const h = el('h2', 'kb-col-cab'); h.append(el('span', '', titulo), el('span', 'kb-col-n', String(lista.length)))
            col.append(h, ...(lista.length ? lista.map(tarjeta) : [el('p', 'kb-vacio', vacio)]))
            tablero.append(col)
        }
        $('c-lista').replaceChildren(tablero)
        const nuevos = todos.filter(c => c.estado === 'pendiente').length
        document.title = (nuevos ? '(' + nuevos + ') ' : '') + 'Cocina'
        pintarMenu()
    }

    setInterval(() => {
        for (const c of pedidos.values()) {
            const t = document.querySelector('[data-tiempo="' + c.id + '"]')
            if (t) { t.textContent = textoTiempo(c); t.className = claseTiempo(c) + ' kb-tiempo' }
        }
    }, 15000)

    const hist = {fecha: '', hoy: '', filtro: 'todas', buscar: '', datos: null}
    const historialAbierto = () => !$('v-historial').hidden
    const vistaDeHash = () => ['#historial', '#eventos'].includes(location.hash) ? location.hash.slice(1) : 'comandas'
    function pintarMenu() {
        if (!window.Lateral) return
        const nuevos = [...pedidos.values()].filter(c => c.estado === 'pendiente').length
        const ev = window.CocinaEventos.cuenta()
        window.Lateral.pintar([
            ['Servicio', [['comandas', 'Comandas', 'comandas', nuevos || null, true], ['eventos', 'Eventos', 'eventos', ev || null, window.CocinaEventos.hayAlerta()]]],
            ['Registro', [['historial', 'Historial', 'historial']]]
        ], vistaDeHash())
    }
    function mostrarVista() {
        const v = vistaDeHash()
        $('v-comandas').hidden = v !== 'comandas'; $('v-historial').hidden = v !== 'historial'; $('v-eventos').hidden = v !== 'eventos'
        pintarMenu()
        if (v === 'historial') cargarHistorial()
    }
    window.addEventListener('hashchange', () => { mostrarVista(); window.scrollTo(0, 0) })
    const moverDia = (f, n) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10) }

    async function cargarHistorial() {
        try {
            const r = await fetch('/api/cocina/historial' + (hist.fecha ? '?fecha=' + encodeURIComponent(hist.fecha) : ''), {cache: 'no-store'})
            if (r.status === 401 || r.status === 403) { window.location.href = '/login'; return }
            if (!r.ok) throw new Error()
            hist.datos = await r.json()
            hist.fecha = hist.datos.fecha; hist.hoy = hist.datos.hoy
            $('c-fecha').value = hist.fecha; $('c-fecha').max = hist.hoy
            $('c-dia-sig').disabled = hist.fecha >= hist.hoy
            pintarHistorial()
        } catch (e) {
            $('c-hist-lista').replaceChildren(el('p', 'tc-vacio', 'No se pudo cargar el historial. Intenta de nuevo.'))
        }
    }

    function pintarHistorial() {
        const d = hist.datos
        if (!d) return
        const ch = $('c-hist-chips'); ch.replaceChildren()
        for (const [id, txt] of [['todas', 'Todas'], ['entregado', 'Entregadas'], ['cancelado', 'Canceladas']]) {
            const b = el('button', 'ad-preset' + (hist.filtro === id ? ' activa' : ''), txt); b.type = 'button'
            b.addEventListener('click', () => { hist.filtro = id; pintarHistorial() }); ch.append(b)
        }
        const q = hist.buscar
        const lista = d.comandas.filter(c => (hist.filtro === 'todas' || c.estado === hist.filtro) && (!q || String(c.id).padStart(4, '0').includes(q.replace('#', '')) || c.cliente.toLowerCase().includes(q)))
        const cont = $('c-hist-lista')
        if (!lista.length) { cont.replaceChildren(el('p', 'tc-vacio', d.comandas.length ? 'Ninguna comanda coincide.' : 'No hay comandas terminadas este día.')); return }
        cont.replaceChildren(...lista.map(itemHistorial))
    }

    function itemHistorial(c) {
        const ok = c.estado === 'entregado'
        return window.UI.tarjeta({
            clave: 'h' + c.id, id: folio(c.id), titulo: c.cliente, tono: ok ? 'ok' : 'off',
            sub: c.destino === 'comedor' ? 'Comedor · Mesa ' + c.mesa : 'Para llevar',
            etiquetas: [ok ? ['Entregada ' + (c.entregado || ''), 'ok'] : ['Cancelada ' + (c.cancelado || ''), 'off'], ok && c.minutos !== null ? [c.minutos + ' min', ''] : null],
            cuerpo: () => {
                const tl = el('div', 'c-hist-tiempos')
                const paso = (txt, h) => { const x = el('span', h ? '' : 'vacio'); x.append(el('small', '', txt), el('strong', '', h || '—')); return x }
                if (ok) tl.append(paso('Pagado', c.pagado), paso('Preparación', c.preparacion), paso('Listo', c.listo), paso('Entregado', c.entregado))
                else tl.append(paso('Pagado', c.pagado), paso('Cancelado', c.cancelado))
                return [listaProductos(c.items), tl, ok ? null : el('p', 'tc-nota', 'Cancelado en caja antes de prepararse' + (c.motivo ? ': ' + c.motivo : ''))]
            }
        })
    }

    $('c-fecha').addEventListener('change', () => { if ($('c-fecha').value) { hist.fecha = $('c-fecha').value; cargarHistorial() } })
    $('c-dia-ant').addEventListener('click', () => { if (hist.fecha) { hist.fecha = moverDia(hist.fecha, -1); cargarHistorial() } })
    $('c-dia-sig').addEventListener('click', () => { if (hist.fecha && hist.fecha < hist.hoy) { hist.fecha = moverDia(hist.fecha, 1); cargarHistorial() } })
    $('c-hist-buscar').addEventListener('input', () => { hist.buscar = $('c-hist-buscar').value.trim().toLowerCase(); pintarHistorial() })

    window.CocinaEventos.iniciar({avisar, pitar, alCambiar: pintarMenu})
    mostrarVista()
    render()
    cargar()
    conectar()
})()
