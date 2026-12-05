// Se devuelve por la MISMA forma del pago original: el metodo viene fijo del servidor.
(() => {
    const {enlace, el, boton, api, aviso, abrirModal, cerrarModal, hayModal, dinero, centavos, enVivo} = window.Caja
    const BANCOS_CLABE = {'002': 'Citibanamex', '012': 'BBVA', '014': 'Santander', '021': 'HSBC', '030': 'BanBajío', '036': 'Inbursa', '044': 'Scotiabank', '058': 'Banregio', '072': 'Banorte', '127': 'Banco Azteca', '137': 'BanCoppel', '638': 'Nu México', '646': 'STP', '722': 'Mercado Pago'}
    function clabeValida(c) {
        if (!/^\d{18}$/.test(c)) return false
        let suma = 0
        for (let i = 0; i < 17; i++) suma += (Number(c[i]) * [3, 7, 1][i % 3]) % 10
        return (10 - (suma % 10)) % 10 === Number(c[17])
    }
    const pdf = (d) => '/caja/devoluciones/' + d.id + '/comprobante.pdf'
    function campo(etiqueta, input, id, ayuda) {
        const d = el('div', 'dv-campo'); const l = el('label', 'k-etiqueta', etiqueta); input.id = id; l.htmlFor = id; d.append(l, input)
        if (ayuda) d.append(ayuda)
        return d
    }
    function lista(pares) {
        const dl = el('dl', 'ad-dl')
        for (const [k, v] of pares) { if (v === null || v === undefined || v === '') continue; const f = el('div'); f.append(el('dt', '', k), el('dd', '', String(v))); dl.append(f) }
        return dl
    }

    function encabezado(d) {
        const caja = el('div', 'dv-monto')
        const izq = el('div'); izq.append(el('span', '', 'Monto a devolver'), el('strong', '', dinero(centavos(d.monto))))
        const der = el('div', 'dv-forma')
        der.append(el('span', '', 'Forma de devolución'), el('strong', '', d.metodo_txt), el('small', '', 'Igual al pago original · no se puede cambiar'))
        caja.append(izq, der)
        return caja
    }

    function procesarDevolucion(d, alTerminar) {
        const fin = () => { if (alTerminar) alTerminar() }
        if (!d || d.estado !== 'pendiente') { if (d) verDetalle(d, fin); return }
        const cuerpo = el('div', 'k-modal-cuerpo dv-cuerpo')
        const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')
        cuerpo.append(encabezado(d), lista([['Concepto', d.concepto], ['Cliente', d.cliente], ['Pago original', d.pago_original], ['Referencia del pago', d.pago_referencia]]))
        const form = el('div', 'dv-form'); cuerpo.append(form, errores)
        let datos = () => ({})
        let listo = () => false
        const ok = boton('Procesar devolución', 'k-btn k-btn-rojo', enviar)
        const refrescar = () => { ok.disabled = !listo() }

        if (d.metodo === 'efectivo') {
            const nombre = el('input', 'k-campo'); nombre.type = 'text'; nombre.maxLength = 100; nombre.value = d.cliente
            const chk = el('input'); chk.type = 'checkbox'; chk.id = 'dv-entregado'
            const lab = el('label', 'dv-check'); lab.htmlFor = 'dv-entregado'; lab.append(chk, el('span', '', 'Entregué ' + dinero(centavos(d.monto)) + ' en efectivo al cliente'))
            form.append(el('h3', 'k-seccion', 'Entrega en caja'), campo('Nombre de quien recibe', nombre, 'dv-recibio'), lab)
            nombre.addEventListener('input', refrescar); chk.addEventListener('change', refrescar)
            datos = () => ({recibio: nombre.value.trim(), entregado: chk.checked})
            listo = () => nombre.value.trim().length >= 3 && chk.checked
            ok.textContent = 'Confirmar entrega'
        } else if (d.metodo === 'tarjeta') {
            const u4 = el('input', 'k-campo dv-digitos'); u4.type = 'text'; u4.inputMode = 'numeric'; u4.maxLength = 4; u4.autocomplete = 'off'
            const estado = el('p', 'dv-ayuda')
            const titular = el('input', 'k-campo'); titular.type = 'text'; titular.maxLength = 100; titular.autocomplete = 'off'
            form.append(el('h3', 'k-seccion', 'Reverso a la tarjeta del pago'),
                el('p', 'dv-ayuda', 'Pide al cliente la tarjeta con la que pagó' + (d.tarjeta_ultimos4 ? ' (termina en ' + d.tarjeta_ultimos4 + ')' : '') + '. El reverso solo se puede hacer a esa misma tarjeta.'),
                campo('Últimos 4 dígitos de la tarjeta', u4, 'dv-u4', estado), campo('Titular de la tarjeta', titular, 'dv-titular'))
            const coincide = () => /^\d{4}$/.test(u4.value) && (!d.tarjeta_ultimos4 || u4.value === d.tarjeta_ultimos4)
            u4.addEventListener('input', () => {
                u4.value = u4.value.replace(/\D/g, '')
                estado.className = 'dv-ayuda' + (u4.value.length === 4 ? (coincide() ? ' ok' : ' mal') : '')
                estado.textContent = u4.value.length < 4 ? '' : coincide() ? 'Coincide con la tarjeta del pago.' : 'No coincide con la tarjeta del pago.'
                refrescar()
            })
            titular.addEventListener('input', refrescar)
            datos = () => ({ultimos4: u4.value, titular: titular.value.trim()})
            listo = () => coincide() && titular.value.trim().length >= 3
            ok.textContent = 'Enviar reverso al banco'
        } else {
            const clabe = el('input', 'k-campo dv-digitos'); clabe.type = 'text'; clabe.inputMode = 'numeric'; clabe.maxLength = 22; clabe.autocomplete = 'off'
            const estado = el('p', 'dv-ayuda')
            const banco = el('input', 'k-campo'); banco.type = 'text'; banco.maxLength = 60
            const titular = el('input', 'k-campo'); titular.type = 'text'; titular.maxLength = 100; titular.autocomplete = 'off'
            const fila = el('div', 'a-fila2'); fila.append(campo('Banco', banco, 'dv-banco'), campo('Titular de la cuenta', titular, 'dv-titular'))
            form.append(el('h3', 'k-seccion', 'Transferencia a la cuenta del cliente'),
                el('p', 'dv-ayuda', 'El cliente pagó por transferencia: pídele la CLABE de la cuenta donde quiere recibir su dinero.'),
                campo('CLABE interbancaria', clabe, 'dv-clabe', estado), fila)
            const limpia = () => clabe.value.replace(/\D/g, '')
            clabe.addEventListener('input', () => {
                const c = limpia().slice(0, 18)
                clabe.value = c.replace(/^(\d{3})(\d{0,3})(\d{0,11})(\d{0,1}).*/, (m, a, b, cc, dd) => [a, b, cc, dd].filter(Boolean).join(' '))
                const detectado = c.length >= 3 ? BANCOS_CLABE[c.slice(0, 3)] : null
                if (detectado) { banco.value = detectado; banco.readOnly = true } else if (banco.readOnly) { banco.value = ''; banco.readOnly = false }
                const valida = clabeValida(c)
                estado.className = 'dv-ayuda' + (c.length === 18 ? (valida ? ' ok' : ' mal') : '')
                estado.textContent = c.length < 18 ? c.length + ' de 18 dígitos' : valida ? 'CLABE válida' + (detectado ? ' · ' + detectado : '') : 'CLABE no válida: revisa los dígitos con el cliente.'
                refrescar()
            })
            banco.addEventListener('input', refrescar); titular.addEventListener('input', refrescar)
            datos = () => ({clabe: limpia(), banco: banco.value.trim(), titular: titular.value.trim()})
            listo = () => clabeValida(limpia()) && banco.value.trim().length >= 2 && titular.value.trim().length >= 3
            ok.textContent = 'Enviar transferencia'
        }

        async function enviar() {
            const x = datos()
            const filas = d.metodo === 'efectivo' ? [['Recibe', x.recibio]]
                : d.metodo === 'tarjeta' ? [['Tarjeta', '•••• ' + x.ultimos4], ['Titular', x.titular]]
                : [['CLABE', x.clabe.replace(/^(\d{3})(\d{3})(\d{11})(\d)$/, '$1 $2 $3 $4')], ['Banco', x.banco], ['Titular', x.titular]]
            const si = await window.Confirmar({
                titulo: 'Verifica la devolución', sub: d.folio + ' · ' + d.concepto,
                filas: [['Cliente', d.cliente], ['Forma', d.metodo_txt + ' (igual al pago original)'], ...filas],
                total: ['Monto a devolver', dinero(centavos(d.monto))],
                aviso: d.metodo === 'efectivo' ? 'Confirma que ya entregaste el efectivo: la devolución quedará como completada.' : 'Revisa los datos con el cliente: una vez enviada al banco no se puede corregir.',
                textoOk: ok.textContent
            })
            if (!si) return
            ok.disabled = true; errores.hidden = true
            try {
                const r = await api('POST', '/api/caja/devoluciones/' + d.id + '/procesar', datos())
                verDetalle(r, fin, true)
            } catch (e) {
                const ul = el('ul'); for (const m of e.errores) ul.append(el('li', '', m)); errores.replaceChildren(ul); errores.hidden = false
                if (e.status === 409) { cerrarModal(); aviso(e.errores[0], true); fin() } else refrescar()
            }
        }
        refrescar()
        abrirModal({
            titulo: 'Devolución ' + d.folio, sub: d.concepto + ' · ' + d.cliente, cuerpo, tam: 'medio',
            acciones: [boton('Dejar pendiente', 'k-btn k-btn-fantasma', () => { cerrarModal(); aviso(d.folio + ' quedó en Devoluciones, por procesar'); fin() }), ok]
        })
        const primero = form.querySelector('input'); if (primero) primero.focus()
    }

    function verDetalle(d, alCerrar, recien) {
        const cuerpo = el('div', 'k-modal-cuerpo dv-cuerpo')
        const estado = el('div', 'dv-estado ' + d.estado)
        const mensajes = {
            pendiente: ['Por procesar', 'Falta ' + (d.metodo === 'efectivo' ? 'entregar el efectivo.' : 'capturar los datos bancarios del cliente.')],
            en_proceso: [d.metodo === 'tarjeta' ? 'Reverso enviado al banco' : 'Transferencia enviada', 'El banco está procesando la devolución. Se marcará como completada en cuanto la confirme.'],
            completada: ['Devolución completada', d.metodo === 'efectivo' ? 'Efectivo entregado en caja.' : 'El banco confirmó el abono al cliente.']
        }[d.estado]
        estado.append(el('strong', '', mensajes[0]), el('span', '', mensajes[1]))
        cuerpo.append(estado, encabezado(d))
        const destino = d.metodo === 'efectivo' ? [['Recibió', d.recibio], ['Folio de entrega', d.referencia]]
            : d.metodo === 'tarjeta' ? [['Reverso a', d.cuenta], ['Titular', d.titular], ['Folio de reverso', d.referencia]]
                : [['Banco', d.banco], ['Cuenta', d.cuenta], ['Titular', d.titular], ['Clave de rastreo', d.referencia]]
        cuerpo.append(lista([['Concepto', d.concepto], ['Cliente', d.cliente], ['Pago original', d.pago_original], ...(d.estado === 'pendiente' ? [] : destino), ['Motivo', d.motivo],
            ['Solicitada', d.creada + (d.solicitada_por ? ' · ' + d.solicitada_por : '')], ['Procesada', d.procesada ? d.procesada + ' · ' + d.procesada_por : null], ['Completada', d.completada]]))
        const cerrar = () => { cerrarModal(); if (alCerrar) alCerrar() }
        const acciones = [boton('Cerrar', 'k-btn k-btn-fantasma', cerrar)]
        if (d.estado === 'pendiente') acciones.push(boton('Procesar ahora', 'k-btn k-btn-rojo', () => procesarDevolucion(d, alCerrar)))
        else acciones.push(enlace('Comprobante (PDF)', pdf(d), 'k-btn k-btn-rojo'))
        abrirModal({titulo: (recien ? 'Devolución registrada · ' : 'Devolución ') + d.folio, sub: d.concepto, cuerpo, tam: 'medio', acciones})
    }

    function vistaDevoluciones() {
        const nodo = el('div')
        let datos = {resumen: null, devoluciones: []}
        let filtro = 'todas', buscar = '', ultima = '', timer = null
        const cab = el('div', 'a-cab'); const t = el('div')
        t.append(el('h2', '', 'Devoluciones'), el('p', '', 'Cada devolución se hace por la misma forma del pago original.'))
        const inp = el('input', 'ad-campo ad-buscar'); inp.type = 'search'; inp.setAttribute('aria-label', 'Buscar devolución')
        inp.addEventListener('input', () => { buscar = inp.value.trim().toLowerCase(); pintar() })
        const acc = el('div', 'ad-cab-acciones'); acc.append(inp); cab.append(t, acc)
        const kpis = el('div', 'ad-kpis'), chips = el('div', 'ad-seg'), cuerpo = el('div', 'tc-lista')
        nodo.append(cab, kpis, chips, cuerpo)

        const FILTROS = [['todas', 'Todas'], ['pendiente', 'Por procesar'], ['en_proceso', 'En proceso'], ['completada', 'Completadas']]
        const kpi = (etq, valor, nota, clase) => { const k = el('div', 'ad-kpi' + (clase ? ' ' + clase : '')); k.append(el('span', 'ad-kpi-etq', etq), el('strong', 'ad-kpi-valor', valor), el('span', 'ad-kpi-nota', nota)); return k }

        function pintar() {
            const r = datos.resumen
            if (r) kpis.replaceChildren(
                kpi('Por procesar', String(r.pendientes), dinero(centavos(r.pendiente_total)) + ' por devolver', r.pendientes ? 'principal alerta' : 'principal'),
                kpi('En proceso con el banco', String(r.en_proceso), dinero(centavos(r.en_proceso_total)) + ' en tránsito'),
                kpi('Completadas hoy', String(r.hoy), dinero(centavos(r.hoy_total)) + ' devueltos'),
                kpi('Efectivo entregado hoy', dinero(centavos(r.hoy_efectivo)), 'Salió de la caja'))
            chips.replaceChildren()
            for (const [id, txt] of FILTROS) {
                const n = id === 'todas' ? datos.devoluciones.length : datos.devoluciones.filter(d => d.estado === id).length
                const b = boton(txt + ' · ' + n, 'ad-seg-btn' + (filtro === id ? ' activa' : ''), () => { filtro = id; pintar() }); chips.append(b)
            }
            const vis = datos.devoluciones.filter(d => (filtro === 'todas' || d.estado === filtro) && (!buscar || (d.folio + ' ' + d.cliente + ' ' + d.concepto).toLowerCase().includes(buscar.replace('#', ''))))
            if (!vis.length) { cuerpo.replaceChildren(el('p', 'tc-vacio', filtro === 'pendiente' && !buscar ? 'No hay devoluciones por procesar.' : 'No hay devoluciones con este filtro.')); return }
            const nodos = []
            for (const [estado, titulo] of [['pendiente', 'Por procesar'], ['en_proceso', 'En proceso con el banco'], ['completada', 'Completadas']]) {
                const grupo = vis.filter(d => d.estado === estado)
                if (grupo.length) nodos.push(window.UI.grupo(titulo, grupo.length), ...grupo.map(tarjeta))
            }
            cuerpo.replaceChildren(...nodos)
        }
        const TONO = {pendiente: 'urgente', en_proceso: 'proceso', completada: 'ok'}
        function tarjeta(d) {
            return window.UI.tarjeta({
                clave: 'dv' + d.id, id: d.folio, titulo: d.concepto, tono: TONO[d.estado],
                sub: d.cliente + ' · ' + d.metodo_txt + ' · ' + d.creada,
                etiquetas: [[d.estado_txt, TONO[d.estado]], el('span', 'tc-etq monto', dinero(centavos(d.monto)))],
                cuerpo: () => lista([['Cliente', d.cliente], ['Pago original', d.pago_original], ['Forma de devolución', d.metodo_txt], ['Cuenta', d.cuenta], ['Recibió', d.recibio],
                    ['Referencia', d.referencia], ['Motivo', d.motivo], ['Solicitada', d.creada + (d.solicitada_por ? ' · ' + d.solicitada_por : '')], ['Procesada', d.procesada ? d.procesada + ' · ' + d.procesada_por : null], ['Completada', d.completada]]),
                rapida: d.estado === 'pendiente' ? () => boton('Procesar', 'k-btn k-btn-rojo tc-btn-rapido', () => procesarDevolucion(d, () => cargar(true))) : null,
                acciones: () => [
                    d.estado === 'pendiente' ? null : enlace('Comprobante (PDF)', pdf(d)),
                    boton('Ver detalle', 'a-btn', () => verDetalle(d, () => cargar(true)))]
            })
        }

        async function cargar(forzar) {
            try { datos = await api('GET', '/api/caja/devoluciones') } catch (e) { if (forzar) aviso(e.errores[0], true); return }
            const firma = JSON.stringify(datos.devoluciones.map(d => [d.id, d.estado]))
            if (forzar || firma !== ultima) { ultima = firma; pintar() }
            if (window.Caja._devPendientes) window.Caja._devPendientes(datos.resumen.pendientes)
        }
        const dejar = enVivo('devolucion', () => { if (!hayModal()) cargar(false) })
        pintar(); cargar(true)
        timer = setInterval(() => { if (!document.hidden && !hayModal()) cargar(false) }, 15000)
        return {nodo, detener: () => { clearInterval(timer); dejar() }}
    }

    window.Caja.procesarDevolucion = procesarDevolucion
    window.Caja.vistaDevoluciones = vistaDevoluciones
})()
