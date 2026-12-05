(() => {
    const {el, boton, api, minutos, fechaCorta, dinero, centavos} = window.Caja
    const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
    const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
    const pad = (n) => String(n).padStart(2, '0')
    const MOD = {con_alimentos: 'Con alimentos', sin_alimentos: 'Sin alimentos', solo_inflables: 'Solo inflables', domicilio: 'A domicilio'}

    // opciones: {fecha: 'YYYY-MM-DD' (seleccionada), alElegir(fecha, reservasDelDia), bloquearPasados: bool}
    window.Caja.calendario = function ({fecha, mesInicial, alElegir, bloquearPasados}) {
        const nodo = el('div', 'cal')
        let datos = null
        let seleccionada = fecha || ''
        let mes = (fecha || mesInicial || '').slice(0, 7)
        let hoy = ''

        async function cargar() {
            nodo.classList.add('cargando')
            try {
                datos = await api('GET', '/api/caja/calendario?mes=' + (mes || ''))
                hoy = datos.hoy; mes = datos.mes
            } catch (e) {
                if (!mes) { datos = null }
                nodo.replaceChildren(el('p', 'a-vacio', (e.errores || ['No se pudo cargar el calendario'])[0])); nodo.classList.remove('cargando'); return
            }
            nodo.classList.remove('cargando'); pintar()
        }
        function irAMes(delta) {
            let [y, m] = mes.split('-').map(Number); m += delta
            if (m < 1) { m = 12; y-- } else if (m > 12) { m = 1; y++ }
            mes = y + '-' + pad(m); cargar()
        }
        function nivel(reservas) {
            if (!reservas || !reservas.length) return 0
            const usado = reservas.filter(r => r.espacio_id).reduce((s, r) => s + (minutos(r.fin) - minutos(r.inicio)), 0)
            const capacidad = datos.minutosPorEspacio * Math.max(1, datos.espacios)
            return usado / capacidad >= 0.6 ? 2 : 1
        }
        function pintar() {
            const [y, m] = mes.split('-').map(Number)
            const cab = el('div', 'cal-cab')
            cab.append(boton('‹', 'a-btn cal-nav', () => irAMes(-1)), el('strong', 'cal-mes', MESES[m - 1] + ' ' + y), boton('›', 'a-btn cal-nav', () => irAMes(1)),
                boton('Hoy', 'a-btn', () => { mes = hoy.slice(0, 7); cargar() }))
            cab.querySelectorAll('.cal-nav')[0].setAttribute('aria-label', 'Mes anterior'); cab.querySelectorAll('.cal-nav')[1].setAttribute('aria-label', 'Mes siguiente')
            const rejilla = el('div', 'cal-rejilla')
            for (const d of DIAS) rejilla.append(el('span', 'cal-dia-nombre', d))
            const primero = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
            for (let i = 0; i < (primero + 6) % 7; i++) rejilla.append(el('span', 'cal-vacio'))
            const total = new Date(Date.UTC(y, m, 0)).getUTCDate()
            for (let d = 1; d <= total; d++) {
                const f = y + '-' + pad(m) + '-' + pad(d)
                const reservas = datos.dias[f] || []
                const n = nivel(reservas)
                const pasado = f < hoy
                const b = el('button', 'cal-dia n' + n + (f === hoy ? ' hoy' : '') + (f === seleccionada ? ' sel' : '') + (pasado ? ' pasado' : ''))
                b.type = 'button'; b.disabled = !!(pasado && bloquearPasados)
                b.append(el('span', 'cal-num', String(d)))
                if (reservas.length) b.append(el('span', 'cal-cuenta', reservas.length + (reservas.length === 1 ? ' renta' : ' rentas')))
                b.setAttribute('aria-label', fechaCorta(f) + (reservas.length ? ', ' + reservas.length + ' reservaciones' : ', libre'))
                b.addEventListener('click', () => { seleccionada = f; pintar(); if (alElegir) alElegir(f, reservas, datos) })
                rejilla.append(b)
            }
            const leyenda = el('div', 'cal-leyenda')
            for (const [c, t] of [['n0', 'Libre'], ['n1', 'Con reservaciones'], ['n2', 'Muy ocupado']]) { const s = el('span'); s.append(el('i', 'cal-punto ' + c), document.createTextNode(t)); leyenda.append(s) }
            nodo.replaceChildren(cab, rejilla, leyenda)
        }
        cargar()
        return {nodo, recargar: cargar, seleccionar: (f) => { seleccionada = f; if (f && f.slice(0, 7) !== mes) { mes = f.slice(0, 7); cargar() } else if (datos) pintar() }}
    }

    window.Caja.detalleDia = function (fecha, reservas, cat) {
        const nodo = el('div', 'cal-detalle')
        nodo.append(el('h3', '', fechaCorta(fecha)))
        if (!reservas.length) { nodo.append(el('p', 'a-vacio', 'Sin reservaciones: todo el día está libre.')); return nodo }
        const ini0 = minutos(cat.horario.min), total = minutos(cat.horario.max) - ini0
        for (const e of cat.espacios) {
            const delEspacio = reservas.filter(r => r.espacio_id === e.id)
            const fila = el('div', 'tl-fila'); fila.append(el('span', 'tl-nombre', e.nombre))
            const barra = el('div', 'tl-barra')
            for (const r of delEspacio) {
                const s = el('span', 'tl-seg', r.folio)
                s.style.left = ((minutos(r.inicio) - ini0) / total * 100) + '%'; s.style.width = ((minutos(r.fin) - minutos(r.inicio)) / total * 100) + '%'
                s.title = r.folio + ' · ' + r.cliente + ' · ' + r.inicio + '–' + r.fin; barra.append(s)
            }
            fila.append(barra); nodo.append(fila)
        }
        const horas = el('div', 'tl-horas'); for (const h of [8, 12, 16, 20]) { const s = el('span', '', h + ':00'); s.style.left = ((h * 60 - ini0) / total * 100) + '%'; horas.append(s) }
        nodo.append(horas)
        const lista = el('div', 'cal-lista')
        for (const r of reservas) {
            const f = el('div', 'cal-item')
            const t = el('div'); t.append(el('strong', '', r.inicio + '–' + r.fin + ' · ' + r.cliente), el('small', '', r.folio + ' · ' + (r.espacio || 'Sin salón') + ' · ' + MOD[r.modalidad] + (r.inflables.length ? ' · ' + r.inflables.join(', ') : '')))
            f.append(t, el('span', 'a-precio', dinero(centavos(r.total)))); lista.append(f)
        }
        nodo.append(lista)
        return nodo
    }
})()
