(() => {
    const {$, moneda, el, boton, api, aviso} = window.UI
    const A = window.Admin
    const {cabecera, diaCorto, entero, fechaLarga, kpi, mostrarTip, ocultarTip, sumarDias} = A

    async function vistaResumen(migas) {
        const vista = $('a-vista')
        let r
        try { r = await api('GET', '/api/admin/resumen') } catch (e) { vista.replaceChildren(migas, el('p', 'a-vacio', (e.errores || ['No se pudo cargar el resumen'])[0])); return }
        if (A.pestana !== 'resumen') return
        const v = el('div')
        const hoyTxt = window.UI.fecha(r.hoy, {weekday: 'long', day: 'numeric', month: 'long'})
        v.append(cabecera('Resumen', hoyTxt.charAt(0).toUpperCase() + hoyTxt.slice(1), []))

        const pend = r.pendientes || {}
        const atencion = [
            [pend.rentas_vencidas, 'renta con tiempo vencido', 'rentas con tiempo vencido', 'Registrar devolución en Caja', '/caja#inflables'],
            [pend.devoluciones, 'devolución por procesar', 'devoluciones por procesar', 'Reembolsar en Caja', '/caja#devoluciones'],
            [pend.extras, 'cobro de tiempo extra', 'cobros de tiempo extra', 'Pendiente en Caja › Cobrar', '/caja#cobros'],
            [r.inflables.mantenimiento, 'inflable en mantenimiento', 'inflables en mantenimiento', 'No se puede rentar', '/mantenimiento'],
            [r.inflables.limpieza, 'inflable en limpieza', 'inflables en limpieza', 'No se puede rentar', '/mantenimiento']
        ].filter(x => x[0] > 0)
        if (atencion.length) {
            v.append(el('h2', 'ad-sec-tit', 'Requiere atención'))
            const lista = el('div', 'ad-op')
            for (const [n, uno, varios, nota, destino] of atencion) {
                const a = el('a', 'ad-op-item alerta'); a.href = destino
                const tx = el('div'); tx.append(el('strong', '', n === 1 ? uno.charAt(0).toUpperCase() + uno.slice(1) : varios.charAt(0).toUpperCase() + varios.slice(1)), el('span', '', nota))
                a.append(tx, el('span', 'ad-op-valor', String(n))); lista.append(a)
            }
            v.append(lista)
        }

        const dif = r.ventas.ayer ? Math.round((r.ventas.total - r.ventas.ayer) * 100 / r.ventas.ayer) : null
        const kpis = el('div', 'ad-kpis')
        kpis.append(
            kpi('Ventas de hoy', moneda.format(r.ventas.total), (dif === null ? '' : (dif >= 0 ? '+' : '') + dif + '% vs. ayer · ') + r.ventas.pedidos + (r.ventas.pedidos === 1 ? ' pedido' : ' pedidos'), 'principal'),
            kpi('Ticket promedio', moneda.format(r.ventas.ticket), ''),
            kpi('Reembolsos', moneda.format(r.reembolsos.total), r.reembolsos.n ? r.reembolsos.n + (r.reembolsos.n === 1 ? ' pedido' : ' pedidos') : ''),
            kpi('Rentas de hoy', entero.format(r.rentas_hoy || 0), r.rentas_proximas + ' en los próximos 7 días')
        )
        v.append(el('h2', 'ad-sec-tit', 'Hoy'), kpis)

        const graf = el('div', 'ad-card-grafica')
        const max = Math.max(...r.serie.map(d => d.total), 1)
        const paso = Math.pow(10, Math.floor(Math.log10(max))) / 2
        const tope = Math.ceil(max / paso) * paso
        const area = el('div', 'ad-barras')
        const guias = el('div', 'ad-guias')
        for (const f of [1, .5, 0]) { const g = el('div', 'ad-guia'); g.style.bottom = (f * 100) + '%'; g.append(el('span', '', f ? moneda.format(tope * f).replace(/\.00$/, '') : '$0')); guias.append(g) }
        area.append(guias)
        const cols = el('div', 'ad-cols')
        for (const d of r.serie) {
            const col = el('div', 'ad-col' + (d.dia === r.hoy ? ' hoy' : ''))
            col.tabIndex = 0
            const barra = el('div', 'ad-barra'); barra.style.height = Math.max(d.total ? 2 : 0, d.total * 100 / tope) + '%'
            if (d.dia === r.hoy && d.total) barra.append(el('span', 'ad-barra-valor', moneda.format(d.total).replace(/\.00$/, '')))
            const pista = el('div', 'ad-pista'); pista.append(barra)
            col.append(pista, el('span', 'ad-col-dia', d.dia === r.hoy ? 'Hoy' : diaCorto(d.dia)))
            const lineas = [diaCorto(d.dia), moneda.format(d.total), d.pedidos + (d.pedidos === 1 ? ' pedido' : ' pedidos')]
            col.addEventListener('mouseenter', (ev) => mostrarTip(ev, lineas)); col.addEventListener('focus', (ev) => mostrarTip(ev, lineas))
            col.addEventListener('mouseleave', ocultarTip); col.addEventListener('blur', ocultarTip)
            cols.append(col)
        }
        area.append(cols); graf.append(area)

        const top = el('div')
        if (!r.top.length) top.append(el('p', 'ad-vacio-chico', 'Aún no hay ventas en este periodo.'))
        const maxTop = Math.max(...r.top.map(t => t.piezas), 1)
        r.top.forEach((t, i) => {
            const fila = el('div', 'ad-top')
            const nom = el('div', 'ad-top-nombre'); nom.append(el('span', 'ad-top-pos', String(i + 1)), el('span', '', t.nombre))
            const datosT = el('div', 'ad-top-A.datos'); datosT.append(el('strong', '', entero.format(t.piezas) + ' pzs'), el('span', '', moneda.format(t.total)))
            const pista = el('div', 'ad-top-pista'); const b = el('div', 'ad-top-barra'); b.style.width = (t.piezas * 100 / maxTop) + '%'; pista.append(b)
            fila.append(nom, datosT, pista); top.append(fila)
        })

        const bloque = (titulo, extra, cuerpo) => {
            const c = el('section', 'ad-bloque'); const cab = el('header', 'ad-bloque-cab'); cab.append(el('h3', '', titulo)); if (extra) cab.append(extra)
            c.append(cab, cuerpo); return c
        }
        const totalSemana = r.serie.reduce((t, d) => t + d.total, 0)
        const rejilla = el('div', 'ad-res-rejilla')
        rejilla.append(bloque('Ventas', el('strong', 'ad-bloque-total', moneda.format(totalSemana)), graf), bloque('Lo más vendido', null, top))
        const verMas = el('a', 'ad-sec-link', 'Ver ventas e historiales'); verMas.href = '#historiales'
        const tit7 = el('div', 'ad-sec-fila'); tit7.append(el('h2', 'ad-sec-tit', 'Últimos 7 días'), verMas)
        v.append(tit7, rejilla)
        vista.replaceChildren(migas, v)
    }

    const hist = {tipo: 'ventas', preset: '7', desde: '', hasta: '', q: '', filtros: {}, pagina: 1, hoy: ''}
    const TIPOS_HIST = {
        ventas: {titulo: 'Ventas', url: '/api/admin/historial/ventas', buscar: 'Folio, cliente o cajero',
            filtros: [['estado', 'Estado', [['', 'Todos los estados'], ['pagado', 'Pagado'], ['reembolsado', 'Reembolsado'], ['cancelado', 'Cancelado sin pago'], ['pendiente', 'Por cobrar']]], ['metodo', 'Forma de pago', [['', 'Todas las formas de pago'], ['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['transferencia', 'Transferencia']]]]},
        rentas: {titulo: 'Rentas', url: '/api/admin/historial/rentas', buscar: 'Folio, cliente o teléfono', nota: 'Por fecha del evento',
            filtros: [['estado', 'Estado', [['', 'Todos los estados'], ['confirmada', 'Confirmada'], ['en_curso', 'En curso'], ['finalizada', 'Finalizada'], ['cancelada', 'Cancelada']]], ['modalidad', 'Modalidad', [['', 'Todas las modalidades'], ['con_alimentos', 'Con alimentos'], ['sin_alimentos', 'Sin alimentos'], ['solo_inflables', 'Solo inflables'], ['domicilio', 'A domicilio']]]]},
        devoluciones: {titulo: 'Devoluciones', url: '/api/admin/historial/devoluciones', buscar: 'Folio, cliente, concepto o referencia',
            filtros: [['estado', 'Estado', [['', 'Todos los estados'], ['pendiente', 'Por procesar'], ['en_proceso', 'En proceso'], ['completada', 'Completada']]], ['metodo', 'Forma', [['', 'Todas las formas'], ['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['transferencia', 'Transferencia']]]]},
        inflables: {titulo: 'Inflables', url: '/api/admin/historial/inflables', buscar: 'Inflable, persona o motivo',
            filtros: [['estado', 'Estado nuevo', [['', 'Todos los cambios'], ['rentado', 'A rentado'], ['limpieza', 'A limpieza'], ['mantenimiento', 'A mantenimiento'], ['disponible', 'A disponible']]]]},
        actividad: {titulo: 'Actividad', url: '/api/admin/historial/actividad', buscar: 'Usuario, acción o detalle',
            filtros: [['tipo', 'Tipo', [['', 'Toda la actividad'], ['acceso', 'Accesos'], ['fallidos', 'Intentos fallidos'], ['configuracion', 'Cambios de configuración']]]]}
    }
    const PILL = {
        pagado: 'ok', reembolsado: 'warn', cancelado: 'off', pendiente: 'neutral',
        confirmada: 'neutral', en_curso: 'warn', finalizada: 'ok', cancelada: 'off',
        disponible: 'ok', rentado: 'neutral', limpieza: 'warn', mantenimiento: 'off',
        en_proceso: 'warn', completada: 'ok'
    }
    const pill = (txt, clase) => el('span', 'ad-pill ' + (clase || 'neutral'), txt)
    function rangoPreset(p, hoy) {
        if (p === 'hoy') return [hoy, hoy]
        if (p === '7') return [sumarDias(hoy, -6), hoy]
        if (p === '30') return [sumarDias(hoy, -29), hoy]
        if (p === 'mes') return [hoy.slice(0, 8) + '01', hoy]
        return null
    }
    function parametros(extra) {
        const p = new URLSearchParams({desde: hist.desde, hasta: hist.hasta})
        if (hist.q) p.set('q', hist.q)
        for (const [k, v] of Object.entries(hist.filtros)) if (v) p.set(k, v)
        for (const [k, v] of Object.entries(extra || {})) p.set(k, v)
        return p.toString()
    }

    function vistaHistoriales(migas) {
        const vista = $('a-vista')
        hist.hoy = A.datos.hoy
        if (!hist.desde) [hist.desde, hist.hasta] = rangoPreset(hist.preset, hist.hoy)
        const T = TIPOS_HIST[hist.tipo]
        const v = el('div')
        const exportar = el('a', 'a-btn ad-btn-icono'); exportar.textContent = 'Exportar CSV'
        v.append(cabecera('Ventas e historiales', '', [exportar]))

        const seg = el('div', 'ad-seg'); seg.setAttribute('role', 'tablist')
        for (const [id, t] of Object.entries(TIPOS_HIST)) {
            const b = boton(t.titulo, 'ad-seg-btn' + (hist.tipo === id ? ' activa' : ''), () => { if (hist.tipo !== id) { hist.tipo = id; hist.filtros = {}; hist.q = ''; hist.pagina = 1; A.render() } })
            b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', hist.tipo === id ? 'true' : 'false'); seg.append(b)
        }
        v.append(seg)

        // Se construye una vez: escribir en la busqueda no pierde el foco
        const barra = el('div', 'ad-filtros')
        const presets = el('div', 'ad-presets')
        const fDesde = el('input', 'ad-campo'); fDesde.type = 'date'; fDesde.value = hist.desde; fDesde.max = hist.hoy; fDesde.setAttribute('aria-label', 'Desde')
        const fHasta = el('input', 'ad-campo'); fHasta.type = 'date'; fHasta.value = hist.hasta; fHasta.max = hist.hoy; fHasta.setAttribute('aria-label', 'Hasta')
        if (hist.tipo === 'rentas') { fDesde.removeAttribute('max'); fHasta.removeAttribute('max') } // las rentas pueden ser futuras
        const pintarPresets = () => {
            presets.replaceChildren()
            for (const [id, txt] of [['hoy', 'Hoy'], ['7', '7 días'], ['30', '30 días'], ['mes', 'Este mes']]) {
                const b = boton(txt, 'ad-preset' + (hist.preset === id ? ' activa' : ''), () => { hist.preset = id; [hist.desde, hist.hasta] = rangoPreset(id, hist.hoy); fDesde.value = hist.desde; fHasta.value = hist.hasta; hist.pagina = 1; pintarPresets(); cargarHist() })
                presets.append(b)
            }
        }
        pintarPresets()
        const alCambiarFecha = () => { if (!fDesde.value || !fHasta.value) return; hist.desde = fDesde.value; hist.hasta = fHasta.value; hist.preset = ''; hist.pagina = 1; pintarPresets(); cargarHist() }
        fDesde.addEventListener('change', alCambiarFecha); fHasta.addEventListener('change', alCambiarFecha)
        const rango = el('div', 'ad-rango'); rango.append(fDesde, el('span', '', '–'), fHasta)
        const selects = T.filtros.map(([clave, etq, opciones]) => {
            const s = el('select', 'ad-campo'); s.setAttribute('aria-label', etq)
            for (const [val, txt] of opciones) { const o = el('option', '', txt); o.value = val; s.append(o) }
            s.value = hist.filtros[clave] || ''
            s.addEventListener('change', () => { hist.filtros[clave] = s.value; hist.pagina = 1; cargarHist() })
            return s
        })
        const buscar = el('input', 'ad-campo ad-buscar'); buscar.type = 'search'; buscar.value = hist.q; buscar.setAttribute('aria-label', 'Buscar')
        let tBuscar = null
        buscar.addEventListener('input', () => { clearTimeout(tBuscar); tBuscar = setTimeout(() => { hist.q = buscar.value.trim(); hist.pagina = 1; cargarHist() }, 300) })
        const f1 = el('div', 'ad-filtros-fila'); f1.append(presets, rango, ...selects, buscar)
        barra.append(f1)
        v.append(barra)

        const resultados = el('div', 'ad-resultados')
        v.append(resultados)
        vista.replaceChildren(migas, v)

        async function cargarHist() {
            exportar.href = T.url + '?' + parametros({formato: 'csv'})
            resultados.classList.add('cargando')
            let r
            try { r = await api('GET', T.url + '?' + parametros({pagina: hist.pagina})) } catch (e) { resultados.classList.remove('cargando'); resultados.replaceChildren(el('p', 'a-vacio', (e.errores || ['No se pudo cargar'])[0])); return }
            if (A.pestana !== 'historiales' || TIPOS_HIST[hist.tipo] !== T) return
            resultados.classList.remove('cargando')
            resultados.replaceChildren(kpisHist(hist.tipo, r.resumen), tablaHist(hist.tipo, r, cargarHist))
        }
        cargarHist()
    }

    function kpisHist(tipo, s) {
        const k = el('div', 'ad-kpis')
        if (tipo === 'ventas') {
            k.append(kpi('Ventas netas', moneda.format(s.netas), s.pagados + (s.pagados === 1 ? ' pedido' : ' pedidos'), 'principal'),
                kpi('Ticket promedio', moneda.format(s.ticket), ''),
                kpi('Reembolsos', moneda.format(s.reembolsado), s.reembolsos ? s.reembolsos + (s.reembolsos === 1 ? ' pedido' : ' pedidos') : ''))
            const m = el('div', 'ad-kpi'); m.append(el('span', 'ad-kpi-etq', 'Formas de pago'))
            const total = s.metodos.reduce((a, x) => a + x.total, 0)
            if (!s.metodos.length) m.append(el('span', 'ad-kpi-nota', 'Sin cobros en el periodo'))
            for (const x of s.metodos) {
                const f = el('div', 'ad-metodo'); const nombre = {efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia'}[x.metodo] || x.metodo
                f.append(el('span', '', nombre), el('strong', '', total ? Math.round(x.total * 100 / total) + '%' : '—'))
                const pista = el('div', 'ad-top-pista'); const b = el('div', 'ad-top-barra'); b.style.width = (total ? x.total * 100 / total : 0) + '%'; pista.append(b); f.append(pista)
                m.append(f)
            }
            k.append(m)
        } else if (tipo === 'rentas') {
            k.append(kpi('Ingresos', moneda.format(s.ingresos), 'Sin depósitos' + (s.tiempo_extra ? ' · ' + moneda.format(s.tiempo_extra) + ' de tiempo extra' : ''), 'principal'), kpi('Rentas', entero.format(s.rentas), s.canceladas ? s.canceladas + (s.canceladas === 1 ? ' cancelada' : ' canceladas') : ''),
                kpi('Depósitos retenidos', moneda.format(s.retenido), 'Por reembolsar'))
            if (s.penalizaciones > 0) k.append(kpi('Multas', moneda.format(s.penalizaciones), ''))
        } else if (tipo === 'devoluciones') {
            k.append(kpi('Total devuelto', moneda.format(s.total), s.n + (s.n === 1 ? ' devolución' : ' devoluciones'), 'principal'), kpi('Por procesar', entero.format(s.pendientes), '', s.pendientes ? 'alerta' : ''), kpi('En proceso', entero.format(s.en_proceso), 'Esperando al banco'))
        } else if (tipo === 'inflables') {
            k.append(kpi('Rentas', entero.format(s.rentados), '', 'principal'), kpi('Limpiezas', entero.format(s.limpiezas), ''), kpi('Mantenimientos', entero.format(s.mantenimientos), s.liberados ? s.liberados + ' liberados' : ''))
        } else {
            k.append(kpi('Inicios de sesión', entero.format(s.accesos), s.personas + (s.personas === 1 ? ' persona' : ' personas'), 'principal'), kpi('Intentos fallidos', entero.format(s.fallidos), '', s.fallidos ? 'alerta' : ''),
                kpi('Cambios de configuración', entero.format(s.cambios), ''))
        }
        return k
    }

    function tablaHist(tipo, r, recargar) {
        const card = el('section', 'ad-hist-lista')
        if (!r.filas.length) { card.append(el('p', 'tc-vacio', 'No hay registros con estos filtros.')); return card }
        const cols = {
            ventas: [['Folio', p => el('strong', '', p.folio)], ['Fecha', p => p.fecha], ['Cliente', p => p.cliente], ['Destino', p => p.destino_txt], ['Estado', p => pill(p.estado_txt, PILL[p.estado])], ['Cocina', p => p.cocina_txt], ['Pago', p => ({efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia'})[p.metodo] || '—'], ['Total', p => el('strong', '', moneda.format(p.total)), 'num']],
            rentas: [['Folio', x => el('strong', '', x.folio)], ['Evento', x => fechaLarga(x.fecha) + ' · ' + x.horario], ['Cliente', x => x.cliente], ['Modalidad', x => x.modalidad_txt], ['Estado', x => pill(x.estado_txt, PILL[x.estado])], ['Atendió', x => x.atendido_por], ['Total', x => el('strong', '', moneda.format(x.total)), 'num']],
            inflables: [['Fecha', x => x.cuando], ['Inflable', x => el('strong', '', x.inflable)], ['Cambio', x => { const d = el('span', 'ad-cambio'); if (x.anterior) d.append(pill(x.anterior_txt, PILL[x.anterior]), el('span', 'ad-flecha', '→')); d.append(pill(x.nuevo_txt, PILL[x.nuevo])); return d }], ['Motivo', x => x.motivo || '—'], ['Renta', x => x.folio || '—'], ['Registró', x => x.usuario]],
            devoluciones: [['Folio', x => el('strong', '', x.folio)], ['Solicitada', x => x.creada], ['Concepto', x => x.concepto], ['Cliente', x => x.cliente], ['Forma', x => x.metodo_txt], ['Devuelto a', x => x.destino || '—'], ['Referencia', x => el('span', 'ad-mono', x.referencia || '—')], ['Estado', x => pill(x.estado_txt, x.estado === 'pendiente' ? 'off' : PILL[x.estado])], ['Monto', x => el('strong', '', moneda.format(x.monto)), 'num']],
            actividad: [['Fecha', x => x.cuando], ['Usuario', x => el('strong', '', x.usuario)], ['Rol', x => x.rol_txt || '—'], ['Acción', x => pill(x.accion, x.accion === 'Intento fallido' ? 'off' : x.tipo === 'acceso' ? 'neutral' : 'ok')], ['Detalle', x => x.detalle || '—'], ['IP', x => el('span', 'ad-mono', x.ip || '—')]]
        }[tipo]
        const TONO = {ok: 'ok', warn: 'proceso', off: 'off', neutral: ''}
        const texto = (c) => c instanceof Node ? c.textContent : c === undefined || c === null ? '' : String(c)
        const clave = {ventas: [0, 2, 4, 7], rentas: [0, 2, 4, 6], inflables: [1, 2, 0], devoluciones: [0, 2, 7, 8], actividad: [1, 3, 0]}[tipo]
        const lista = el('div', 'tc-lista')
        for (const fila of r.filas) {
            const valores = cols.map(([, celda]) => celda(fila))
            const [iId, iTit, iEst, iMonto] = clave
            const est = valores[iEst]
            const tonoEst = est instanceof Node && est.classList ? TONO[[...est.classList].find(c => TONO[c] !== undefined)] || '' : ''
            const etiquetas = [est instanceof Node ? window.UI.etiqueta(texto(est), tonoEst) : [texto(est), '']]
            if (iMonto !== undefined) etiquetas.push(el('span', 'tc-etq monto', texto(valores[iMonto])))
            const conDetalle = tipo === 'ventas' || tipo === 'rentas'
            lista.append(window.UI.tarjeta({
                clave: 'hist-' + tipo + (fila.id || fila.folio || texto(valores[0]) + texto(valores[1])), id: texto(valores[iId]), titulo: texto(valores[iTit]), tono: tonoEst,
                sub: cols.map(([t], i) => [t, i]).filter(([, i]) => !clave.includes(i)).slice(0, 2).map(([, i]) => texto(valores[i])).filter(x => x && x !== '—').join(' · '),
                etiquetas,
                cuerpo: () => window.UI.datos(cols.map(([t], i) => [t, texto(valores[i]) || '—'])),
                acciones: conDetalle ? () => [boton('Ver detalle', 'a-btn', () => tipo === 'ventas' ? detalleVenta(fila.id) : detalleRenta(fila))] : []
            }))
        }
        card.append(lista)
        const desde = (r.pagina - 1) * r.por_pagina + 1, hasta = Math.min(r.total, r.pagina * r.por_pagina), paginas = Math.ceil(r.total / r.por_pagina)
        const pie = el('div', 'ad-paginacion')
        pie.append(el('span', '', entero.format(desde) + '–' + entero.format(hasta) + ' de ' + entero.format(r.total)))
        const nav = el('div', 'ad-pag-nav')
        const ant = boton('Anterior', 'a-btn', () => { hist.pagina--; recargar() }); ant.disabled = r.pagina <= 1
        const sig = boton('Siguiente', 'a-btn', () => { hist.pagina++; recargar() }); sig.disabled = r.pagina >= paginas
        nav.append(ant, el('span', 'ad-pag-num', 'Página ' + r.pagina + ' de ' + paginas), sig)
        pie.append(nav); card.append(pie)
        return card
    }

    function cerrarPanel() { const p = $('ad-panel'); if (p) p.remove() }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarPanel() })
    function abrirPanel(titulo, sub, estado, cuerpo, enlaces) {
        cerrarPanel()
        const fondo = el('div', 'ad-panel-fondo'); fondo.id = 'ad-panel'
        const p = el('aside', 'ad-panel'); p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true'); p.setAttribute('aria-label', titulo)
        const cab = el('div', 'ad-panel-cab')
        const tx = el('div'); tx.append(el('h2', '', titulo)); if (sub) tx.append(el('p', '', sub))
        const x = boton('✕', 'k-cerrar', cerrarPanel); x.setAttribute('aria-label', 'Cerrar')
        cab.append(tx, x)
        if (estado) { const e = el('div', 'ad-panel-estado'); e.append(estado); cab.append(e) }
        const pie = el('div', 'ad-panel-pie')
        for (const [txt, href] of enlaces || []) { const a = el('a', 'a-btn', txt); a.href = href; a.target = '_blank'; a.rel = 'noopener'; pie.append(a) }
        p.append(cab, cuerpo); if (pie.children.length) p.append(pie)
        fondo.append(p); fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrarPanel() })
        document.body.append(fondo)
        x.focus()
    }
    const bloque = (titulo, ...hijos) => { const s = el('section', 'ad-panel-bloque'); s.append(el('h3', '', titulo), ...hijos); return s }
    function datosLista(pares) {
        const dl = el('dl', 'ad-dl')
        for (const [k, val] of pares) { if (val === null || val === undefined || val === '') continue; const d = el('div'); d.append(el('dt', '', k), el('dd', '', String(val))); dl.append(d) }
        return dl
    }

    async function detalleVenta(id) {
        let p
        try { p = await api('GET', '/api/admin/historial/ventas/' + id) } catch (e) { aviso((e.errores || ['No se pudo abrir'])[0], true); return }
        const folio = '#' + String(p.id).padStart(4, '0')
        const estados = {pagado: 'Pagado', reembolsado: 'Reembolsado', cancelado: 'Cancelado sin pago', pendiente: 'Por cobrar'}
        const cuerpo = el('div', 'ad-panel-cuerpo')
        cuerpo.append(bloque('Pedido', datosLista([['Cliente', p.cliente], ['Destino', p.destino === 'comedor' ? 'Comedor · Mesa ' + p.mesa : 'Para llevar'], ['Registrado', p.creado], ['Pagado', p.pagado], ['Cobró', p.cobrado_por]])))
        if (p.pago_estado === 'pagado' || p.pago_estado === 'reembolsado') {
            const tl = el('ol', 'ad-linea')
            for (const [txt, h] of [['Pagado', p.horas.pagado], ['En preparación', p.horas.preparacion], ['Listo', p.horas.listo], ['Entregado', p.horas.entregado]]) {
                const li = el('li', h ? 'hecho' : ''); li.append(el('span', '', txt), el('strong', '', h || '—')); tl.append(li)
            }
            cuerpo.append(bloque('Seguimiento en cocina', tl))
        }
        const items = el('div', 'ad-items')
        for (const it of p.items) {
            const f = el('div', 'ad-item-linea'); const tx = el('div')
            tx.append(el('strong', '', it.cantidad + ' × ' + it.nombre + (it.combo ? ' (combo)' : '')))
            for (const m of it.mods) tx.append(el('span', 'ad-mod' + (m.tipo === 'sin' ? ' sin' : ''), m.tipo === 'sin' ? 'Sin ' + m.nombre : m.tipo === 'incluye' ? m.nombre : '+ ' + m.nombre + (m.precio ? ' (' + moneda.format(m.precio) + ')' : '')))
            f.append(tx, el('span', '', moneda.format(it.subtotal))); items.append(f)
        }
        const tot = el('div', 'ad-item-total'); tot.append(el('span', '', 'Total'), el('strong', '', moneda.format(p.total))); items.append(tot)
        cuerpo.append(bloque('Productos', items))
        if (p.metodo_pago) cuerpo.append(bloque('Pago', datosLista([['Forma de pago', {efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia'}[p.metodo_pago]], ['Detalle', p.pago_info && p.pago_info !== 'Efectivo' ? p.pago_info : null], ['Recibido', p.monto_recibido === null ? null : moneda.format(p.monto_recibido)], ['Cambio', p.cambio === null ? null : moneda.format(p.cambio)], ['Referencia', p.pago_referencia]])))
        if (p.pago_estado === 'reembolsado' || p.pago_estado === 'cancelado') cuerpo.append(bloque('Cancelación', datosLista([['Fecha', p.cancelado], ['Autorizó', p.cancelado_por], ['Motivo', p.cancelacion_motivo], ['Reembolso', p.reembolso === null ? null : moneda.format(p.reembolso)], ['Cómo se reembolsó', p.reembolso_info]])))
        const enlaces = [['Ticket (PDF)', '/caja/pedidos/' + p.id + '/ticket.pdf']]
        if (p.pago_estado === 'pagado') enlaces.push(['Comprobante de pago', '/caja/pedidos/' + p.id + '/comprobante.pdf'])
        if (p.pago_estado === 'reembolsado') enlaces.push(['Comprobante de reembolso', '/caja/pedidos/' + p.id + '/reembolso.pdf'])
        abrirPanel('Pedido ' + folio, p.creado, pill(estados[p.pago_estado], PILL[p.pago_estado]), cuerpo, enlaces)
    }

    function detalleRenta(x) {
        const cuerpo = el('div', 'ad-panel-cuerpo')
        cuerpo.append(bloque('Evento', datosLista([['Fecha', fechaLarga(x.fecha) + ' · ' + x.horario], ['Modalidad', x.modalidad_txt], ['Lugar', x.lugar], ['Paquete', x.paquete], ['Inflables', x.inflables]])))
        cuerpo.append(bloque('Cliente', datosLista([['Nombre', x.cliente], ['Teléfono', x.telefono]])))
        cuerpo.append(bloque('Cobro', datosLista([['Total cobrado', moneda.format(x.total)], ['Depósito', x.deposito ? moneda.format(x.deposito) : null], ['Multa', x.penalizacion ? moneda.format(x.penalizacion) : null], ['Reembolso del depósito', x.reembolso === null ? null : moneda.format(x.reembolso)], ['Forma de pago', {efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia'}[x.metodo]], ['Atendió', x.atendido_por], ['Registrada', x.registrada]])))
        const enlaces = [['Ticket', '/caja/reservaciones/' + x.id + '/ticket'], ['Comprobante de pago', '/caja/reservaciones/' + x.id + '/comprobante.pdf']]
        if (x.estado === 'finalizada' && x.modalidad === 'domicilio') enlaces.push(['Comprobante de devolución', '/caja/reservaciones/' + x.id + '/devolucion.pdf'])
        abrirPanel('Renta ' + x.folio, x.cliente, pill(x.estado_txt, PILL[x.estado]), cuerpo, enlaces)
    }

    Object.assign(A.vistas, {resumen: vistaResumen, historiales: vistaHistoriales})
    A.cerrarPanel = cerrarPanel
})()
