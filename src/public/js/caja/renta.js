(() => {
    const {el, boton, api, abrirModal, cerrarModal, moneda, centavos, dinero, minutos, casilla, bloquear, setDetalle, urlImagen, fechaCorta} = window.Caja
    const MODALIDAD = {con_alimentos: 'Con alimentos', sin_alimentos: 'Sin alimentos', solo_inflables: 'Solo inflables', domicilio: 'Inflables a domicilio'}

    window.Caja.vistaRenta = function (cat, {fecha: fechaInicial, alRegistrar}) {
        const f = {nombre: '', nombres: '', apellidos: '', telefono: '', dir: {calle: '', numero: '', interior: '', colonia: '', cp: '', ciudad: 'Irapuato', referencias: ''}, fecha: fechaInicial || '', inicio: '14:00', fin: '18:00', invitados: '', espacio: null, modalidad: null, direccion: '', paquete: null, inflables: new Set(), quitados: new Set(), notas: ''}
        let ocupado = {espacios: [], inflables: []}
        let temporizador = null
        const ui = {tiles: [], tPaq: {}, tEsp: {}, tInf: {}, sec: {}}

        function seccion(id, titulo, abierta) {
            const det = el('details', 'v-sec'); det.open = !!abierta
            const sum = el('summary'); const est = el('span', 'v-sec-estado', '○'); const val = el('span', 'v-sec-valor', 'Pendiente')
            sum.append(est, el('span', 'v-sec-titulo', titulo), val, el('span', 'v-chev', '▾'))
            const cuerpo = el('div', 'v-sec-cuerpo'); det.append(sum, cuerpo)
            det.addEventListener('toggle', () => { if (det.open) for (const o of Object.values(ui.sec)) if (o.det !== det) o.det.open = false })
            ui.sec[id] = {det, set: (texto, ok) => { val.textContent = texto; est.textContent = ok ? '✓' : '○'; det.classList.toggle('lista', !!ok) }}
            return {det, cuerpo}
        }
        function campo(etiqueta, input, clase) {
            const d = el('div', clase || ''); const l = el('label', 'k-etiqueta', etiqueta); input.id = 'v-' + etiqueta.replace(/\W/g, ''); l.htmlFor = input.id; d.append(l, input); return d
        }
        const nombreCompleto = () => [f.nombres.trim(), f.apellidos.trim()].filter(Boolean).join(' ')
        const digitosTel = () => f.telefono.replace(/\D/g, '')
        const FALTA_DIR = [['calle', 'calle', 3], ['numero', 'número', 1], ['colonia', 'colonia', 3], ['ciudad', 'ciudad', 3]]
        const faltaDir = () => FALTA_DIR.filter(([k, , min]) => f.dir[k].trim().length < min).map(x => x[1]).concat(f.dir.cp && !/^\d{5}$/.test(f.dir.cp) ? ['C.P. de 5 dígitos'] : [])
        function direccionTexto() {
            const d = f.dir, t = (v) => v.trim()
            if (!t(d.calle)) return ''
            return [t(d.calle) + ' ' + t(d.numero) + (t(d.interior) ? ' Int. ' + t(d.interior) : ''), t(d.colonia) ? 'Col. ' + t(d.colonia) : '', t(d.cp) ? 'C.P. ' + t(d.cp) : '', t(d.ciudad)].filter(Boolean).join(', ') + (t(d.referencias) ? ' · Ref: ' + t(d.referencias) : '')
        }
        function entrada(tipo, valor, onInput, extra = {}) {
            const i = el('input', 'k-campo'); i.type = tipo; i.value = valor; Object.assign(i, extra); i.addEventListener('input', () => onInput(i.value)); return i
        }
        function horas(valor, onChange) {
            const s = el('select', 'k-campo')
            const [h0, m0] = cat.horario.min.split(':').map(Number), [h1, m1] = cat.horario.max.split(':').map(Number)
            for (let m = h0 * 60 + m0; m <= h1 * 60 + m1; m += 30) {
                const t = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); const o = el('option', '', t); o.value = t; s.append(o)
            }
            s.value = valor; s.addEventListener('change', () => onChange(s.value)); return s
        }
        const tile = (t) => { ui.tiles.push(t); return t.label }

        const col = el('div')
        const sCli = seccion('cliente', 'Cliente', false)
        const filaCli = el('div', 'v-cliente')
        const inpTel = entrada('tel', '', v => {
            const d = v.replace(/\D/g, '').slice(0, 15)
            inpTel.value = d.length <= 10 ? d.replace(/^(\d{3})(\d{0,3})(\d{0,4}).*/, (m, a, b, c) => [a, b, c].filter(Boolean).join(' ')) : d
            f.telefono = inpTel.value; actualizar()
        }, {maxLength: 18, inputMode: 'tel', autocomplete: 'off'})
        const cTel = campo('Teléfono', inpTel); inpTel.required = true
        filaCli.append(
            campo('Nombre(s)', entrada('text', '', v => { f.nombres = v; f.nombre = nombreCompleto(); actualizar() }, {maxLength: 50, autocomplete: 'off', autocapitalize: 'words'})),
            campo('Apellidos', entrada('text', '', v => { f.apellidos = v; f.nombre = nombreCompleto(); actualizar() }, {maxLength: 60, autocomplete: 'off', autocapitalize: 'words'})),
            cTel)
        sCli.cuerpo.append(filaCli)

        const sFecha = seccion('fecha', 'Fecha y horario', false)
        const inpFecha = entrada('date', f.fecha, v => { f.fecha = v; disponibilidad() }, {min: cat.hoy})
        const inpInv = entrada('number', '', v => { f.invitados = v; actualizar() }, {min: 1, inputMode: 'numeric'})
        ui.campoInv = campo('Invitados', inpInv)
        const fila = el('div', 'v-fila'); fila.append(campo('Fecha del evento', inpFecha), campo('Hora de inicio', horas(f.inicio, v => { f.inicio = v; disponibilidad() })), campo('Hora de fin', horas(f.fin, v => { f.fin = v; disponibilidad() })))
        ui.avisoDisp = el('div', 'v-aviso error'); ui.avisoDisp.hidden = true
        const detCal = el('details', 'v-mini'); detCal.append(el('summary', '', 'Ver calendario de fechas ocupadas'))
        let cal = null
        detCal.addEventListener('toggle', () => {
            if (detCal.open && !cal) {
                cal = window.Caja.calendario({fecha: f.fecha || '', mesInicial: cat.hoy, bloquearPasados: true, alElegir: (d) => { f.fecha = d; inpFecha.value = d; disponibilidad() }})
                detCal.append(cal.nodo)
            }
        })
        ui.avisoQuit = el('div', 'v-aviso'); ui.avisoQuit.hidden = true
        sFecha.cuerpo.append(fila, ui.avisoDisp, ui.avisoQuit, detCal)

        const sMod = seccion('modalidad', 'Modalidad', false)
        const gMod = el('div', 'k-casillas v-una')
        for (const [valor, nombre, detalle] of [
            ['con_alimentos', 'Con alimentos', 'Salón + paquete con comida (el paquete incluye el uso del salón)'],
            ['sin_alimentos', 'Sin alimentos', 'Solo instalaciones: cuota del salón por hora, con o sin inflables'],
            ['solo_inflables', 'Solo inflables', 'Renta de inflables sin rentar el salón (se usan en el local)'],
            ['domicilio', 'Inflables a domicilio', 'Se entregan en la dirección del cliente; se cobra un depósito en garantía reembolsable']]) {
            gMod.append(tile(casilla({tipo: 'radio', name: 'modalidad', nombre, detalle, onChange: () => { f.modalidad = valor; actualizar(); siguiente('modalidad') }})))
        }
        sMod.cuerpo.append(gMod)

        const sEnt = seccion('entrega', 'Dirección de entrega', false)
        const dirIn = (k, extra) => entrada('text', f.dir[k], v => { f.dir[k] = v; actualizar() }, {autocomplete: 'off', ...extra})
        const inpCp = dirIn('cp', {maxLength: 5, inputMode: 'numeric'})
        inpCp.addEventListener('input', () => { inpCp.value = inpCp.value.replace(/\D/g, '').slice(0, 5); f.dir.cp = inpCp.value; actualizar() })
        const gDir = el('div', 'v-direccion')
        gDir.append(
            campo('Calle', dirIn('calle', {maxLength: 100}), 'v-dir-ancho'),
            campo('Núm. exterior', dirIn('numero', {maxLength: 10})),
            campo('Núm. interior', dirIn('interior', {maxLength: 10})),
            campo('Colonia', dirIn('colonia', {maxLength: 80}), 'v-dir-ancho'),
            campo('Código postal', inpCp),
            campo('Ciudad', dirIn('ciudad', {maxLength: 60})),
            campo('Referencias para el repartidor', dirIn('referencias', {maxLength: 120}), 'v-dir-ref'))
        sEnt.cuerpo.append(gDir, el('p', 'a-ayuda', 'El depósito en garantía se reembolsa al devolver los inflables sin daños.'))

        const sEsp = seccion('espacio', 'Espacio e invitados', false)
        const gEsp = el('div', 'k-casillas v-una')
        for (const e of cat.espacios) {
            const t = casilla({tipo: 'radio', name: 'espacio', nombre: e.nombre, imagen: urlImagen(e.imagen), detalle: moneda.format(e.cuota_hora) + ' por hora · hasta ' + e.capacidad + ' personas' + (e.deposito ? ' · depósito ' + moneda.format(e.deposito) + ' (reembolsable)' : ''), onChange: () => { f.espacio = e.id; actualizar(); siguiente('espacio') }})
            ui.tEsp[e.id] = t; gEsp.append(tile(t))
        }
        const filaInv = el('div', 'v-fila v-inv'); filaInv.append(ui.campoInv)
        sEsp.cuerpo.append(filaInv, gEsp)

        const sPaq = seccion('paquete', 'Paquete', false)
        const gPaq = el('div', 'k-casillas v-una')
        for (const p of cat.paquetes) {
            const t = casilla({tipo: 'radio', name: 'paquete', nombre: p.nombre, detalle: 'Hasta ' + p.personas_max + ' personas', precio: p.precio, onChange: () => { f.paquete = p.id; actualizar(); siguiente('paquete') }})
            const cont = el('span', 'v-paq-items')
            if (p.items && p.items.length) {
                cont.append(el('span', 'v-paq-fijo', 'Cantidades fijas'))
                for (const i of p.items) { const chip = el('span', 'v-paq-item'); chip.append(el('b', '', String(i.cantidad)), document.createTextNode(' ' + i.descripcion)); cont.append(chip) }
            } else cont.append(el('span', 'v-paq-fijo off', 'Sin contenido definido'))
            t.label.querySelector('.k-casilla-texto').append(cont)
            t.label.classList.add('v-paq')
            ui.tPaq[p.id] = t; gPaq.append(tile(t))
        }
        sPaq.cuerpo.append(gPaq, el('p', 'a-ayuda', 'Las cantidades de cada paquete son fijas. El paquete se envía a cocina como comanda programada y se prepara el día del evento.'))

        const sInf = seccion('inflables', 'Inflables', false)
        const gInf = el('div', 'k-casillas v-una')
        for (const i of cat.inflables) {
            const t = casilla({tipo: 'checkbox', nombre: i.nombre, imagen: urlImagen(i.imagen), precio: i.precio, onChange: (on) => { if (on) f.inflables.add(i.id); else f.inflables.delete(i.id); f.quitados.clear(); actualizar() }})
            ui.tInf[i.id] = t; gInf.append(tile(t))
        }
        ui.avisoInf = el('div', 'v-aviso'); ui.avisoInf.hidden = true
        sInf.cuerpo.append(cat.inflables.length ? gInf : el('p', 'a-ayuda', 'No hay inflables registrados.'), ui.avisoInf)

        const sPago = seccion('pago', 'Pago', false)
        const pago = window.Caja.formularioPago({total: 0, cat, alCambiar: () => actualizar()})
        sPago.cuerpo.append(pago.nodo, campo('Notas (opcional)', entrada('text', '', v => { f.notas = v }, {maxLength: 255})))

        const barra = el('div', 'a-cab'); const tit = el('div'); tit.append(el('h2', '', 'Nueva reservación/renta'))
        barra.append(tit)
        col.append(barra, sMod.det, sEsp.det, sPaq.det, sInf.det, sCli.det, sEnt.det, sFecha.det, sPago.det)
        function siguiente(desde) {
            const orden = ['modalidad', 'espacio', 'paquete', 'inflables', 'cliente']
            for (const id of orden.slice(orden.indexOf(desde) + 1)) {
                const s = ui.sec[id]
                if (s.det.hidden || s.det.classList.contains('lista')) continue
                s.det.open = true; return
            }
            ui.sec[desde].det.open = false
        }

        const panel = el('aside', 'v-resumen')
        ui.lineas = el('div', 'v-lineas'); ui.total = el('strong', '', dinero(0))
        ui.desglose = el('div', 'v-desglose'); ui.desglose.hidden = true
        ui.servicio = el('strong', '', dinero(0)); ui.deposito = el('strong', '', dinero(0))
        const dS = el('div', 'v-linea'); dS.append(el('span', '', 'Total del servicio'), ui.servicio)
        const dD = el('div', 'v-linea'); const tD = el('span'); tD.append(document.createTextNode('Depósito en garantía'), el('small', '', 'Reembolsable al entregar sin daños, por la misma forma de pago')); dD.append(tD, ui.deposito)
        ui.desglose.append(dS, dD)
        const tot = el('div', 'v-total'); ui.totalTxt = el('span', '', 'Total a cobrar'); tot.append(ui.totalTxt, ui.total)
        ui.pendientes = el('ul', 'v-pendientes'); ui.error = el('div', 'a-errores'); ui.error.hidden = true; ui.error.setAttribute('role', 'alert')
        ui.cobrar = boton('Revisar y cobrar', 'k-btn k-btn-rojo k-btn-grande', revisar)
        const pie = el('div', 'v-pie'); pie.append(ui.pendientes, ui.error, ui.cobrar)
        panel.append(el('h2', 'v-resumen-cab', 'Resumen de la renta'), ui.lineas, ui.desglose, tot, pie)
        const wrap = el('div', 'v-wrap'); wrap.append(col, panel)

        // Calculo identico al del servidor (el servidor es quien manda al cobrar)
        function calcular() {
            const lineas = [], pend = []
            const dom = f.modalidad === 'domicilio'
            const solo = f.modalidad === 'solo_inflables' || dom
            const esp = cat.espacios.find(e => e.id === f.espacio), paq = cat.paquetes.find(p => p.id === f.paquete)
            const inv = Number(f.invitados), ini = minutos(f.inicio), fin = minutos(f.fin), dur = fin - ini
            let total = 0
            if (f.nombres.trim().length < 2) pend.push(['Nombre(s) del cliente', 'cliente'])
            if (f.apellidos.trim().length < 2) pend.push(['Apellidos del cliente', 'cliente'])
            if (!digitosTel()) pend.push(['Teléfono del cliente', 'cliente']); else if (!/^\d{10,15}$/.test(digitosTel())) pend.push(['Teléfono: 10 a 15 dígitos', 'cliente'])
            if (!f.fecha) pend.push(['Fecha del evento', 'fecha']); else if (f.fecha < cat.hoy) pend.push(['La fecha no puede ser anterior a hoy', 'fecha'])
            if (dur <= 0) pend.push(['La hora de fin debe ser posterior al inicio', 'fecha']); else if (dur < cat.horario.duracionMin) pend.push(['Duración mínima: 1 hora', 'fecha'])
            if (f.modalidad && !solo && (!Number.isInteger(inv) || inv < 1)) pend.push(['Número de invitados', 'espacio'])
            if (!f.modalidad) pend.push(['Modalidad', 'modalidad'])
            if (f.modalidad && !solo) { if (!esp) pend.push(['Espacio', 'espacio']); else if (inv > esp.capacidad) pend.push(['El espacio admite hasta ' + esp.capacidad + ' personas', 'espacio']) }
            if (f.modalidad === 'con_alimentos' && !paq) pend.push(['Paquete', 'paquete'])
            if (solo && f.inflables.size === 0) pend.push(['Elige al menos un inflable', 'inflables'])
            if (dom && faltaDir().length) pend.push(['Dirección: falta ' + faltaDir().join(', '), 'entrega'])
            if (esp && f.modalidad === 'sin_alimentos' && dur > 0) { const c = Math.round(centavos(esp.cuota_hora) * dur / 60); total += c; lineas.push(['Uso del salón · ' + esp.nombre, (dur / 60) + ' h × ' + moneda.format(esp.cuota_hora) + '/h', c]) }
            else if (esp && f.modalidad === 'con_alimentos') lineas.push(['Uso del salón · ' + esp.nombre, 'Incluido en el paquete', 0])
            if (paq && f.modalidad === 'con_alimentos') { total += centavos(paq.precio); lineas.push([paq.nombre, (paq.items || []).map(i => i.cantidad + ' ' + i.descripcion).join(' · ') || ('Hasta ' + paq.personas_max + ' personas'), centavos(paq.precio)]) }
            let deposito = !solo && esp ? centavos(esp.deposito || 0) : 0
            for (const i of cat.inflables) if (f.inflables.has(i.id)) { total += centavos(i.precio); lineas.push(['Inflable: ' + i.nombre, '', centavos(i.precio)]); deposito += centavos(i.deposito || 0) }
            const servicio = total
            total += deposito
            return {lineas, pend, total, servicio, solo, dom, deposito, esp, paq, inv, dur}
        }

        function actualizar() {
            const c = calcular()
            const inv = Number(f.invitados) || 0
            for (const [id, oculta] of [['espacio', c.solo || !f.modalidad], ['paquete', f.modalidad !== 'con_alimentos'], ['inflables', !f.modalidad], ['entrega', !c.dom]]) {
                ui.sec[id].det.hidden = oculta
            }
            ui.campoInv.hidden = c.solo
            for (const p of cat.paquetes) {
                const exceso = inv > p.personas_max; bloquear(ui.tPaq[p.id], exceso ? 'Excede su capacidad (' + p.personas_max + ' personas)' : '')
                if (exceso && f.paquete === p.id) { f.paquete = null; ui.tPaq[p.id].input.checked = false }
            }
            for (const e of cat.espacios) {
                const oc = ocupado.espacios.includes(e.id), exceso = !c.solo && inv > e.capacidad
                bloquear(ui.tEsp[e.id], oc ? 'Ocupado en ese horario' : (exceso ? 'Excede su capacidad (' + e.capacidad + ' personas)' : ''))
                if ((oc || exceso) && f.espacio === e.id) { f.espacio = null; ui.tEsp[e.id].input.checked = false }
            }
            if (f.espacio === null && !c.solo) {
                const libres = cat.espacios.filter(e => !ocupado.espacios.includes(e.id) && inv <= e.capacidad)
                if (cat.espacios.length === 1 && libres.length === 1) { f.espacio = libres[0].id; ui.tEsp[libres[0].id].input.checked = true }
            }
            for (const i of cat.inflables) {
                if (!ui.tInf[i.id]) continue
                setDetalle(ui.tInf[i.id], i.deposito ? 'Depósito en garantía ' + moneda.format(i.deposito) + ' (reembolsable)' : '')
                // Limpieza o mantenimiento bloquean cualquier fecha; 'rentado' solo bloquea hoy
                const taller = i.estado === 'limpieza' || i.estado === 'mantenimiento'
                const fuera = i.estado === 'rentado' && f.fecha && f.fecha === cat.hoy
                const oc = ocupado.inflables.includes(i.id) || taller || !!fuera
                bloquear(ui.tInf[i.id], taller ? (i.estado === 'limpieza' ? 'En limpieza · no disponible' : 'En mantenimiento · no disponible') : fuera ? 'Rentado actualmente (no disponible hoy)' : (oc ? 'Ya rentado en ese horario' : ''))
                if (oc && f.inflables.has(i.id)) { f.inflables.delete(i.id); ui.tInf[i.id].input.checked = false; f.quitados.add(i.nombre) }
            }
            // Si un inflable se quita solo por choque de horario se avisa, para no cobrar sin darse cuenta
            ui.avisoInf.hidden = f.quitados.size === 0
            ui.avisoInf.textContent = 'Se quitó de la renta porque no está disponible (horario ocupado, rentado o en limpieza/mantenimiento): ' + [...f.quitados].join(', ') + '.'
            ui.avisoQuit.hidden = ui.avisoInf.hidden; ui.avisoQuit.textContent = 'En esta fecha no está disponible y se quitó de la renta: ' + [...f.quitados].join(', ') + '. Elige otro en «Inflables».'
            ui.avisoDisp.hidden = !(!c.solo && ocupado.espacios.length && cat.espacios.every(e => ocupado.espacios.includes(e.id)))
            ui.avisoDisp.textContent = 'No hay espacio disponible en ese horario. Cambia la fecha o la hora.'
            for (const t of ui.tiles) t.label.classList.toggle('marcada', t.input.checked)

            const r2 = calcular()
            pago.setTotal(r2.total)
            const pp = pago.problemas()
            const ORDEN_SEC = ['modalidad', 'espacio', 'paquete', 'inflables', 'cliente', 'entrega', 'fecha', 'pago']
            const pend = [...r2.pend, ...pp.map(p => [p, 'pago'])].sort((x, y) => ORDEN_SEC.indexOf(x[1]) - ORDEN_SEC.indexOf(y[1]))
            ui.lineas.replaceChildren(...(r2.lineas.length ? r2.lineas.map(([n, d, v]) => {
                const l = el('div', 'v-linea'); const tx = el('span'); tx.append(document.createTextNode(n)); if (d) tx.append(el('small', '', d))
                l.append(tx, el('span', '', v ? dinero(v) : '—')); return l
            }) : [el('p', 'a-ayuda', 'Elige la modalidad para ver el cobro.')]))
            ui.total.textContent = dinero(r2.total)
            ui.desglose.hidden = r2.deposito <= 0
            ui.servicio.textContent = dinero(r2.servicio); ui.deposito.textContent = dinero(r2.deposito)
            ui.totalTxt.textContent = r2.deposito > 0 ? 'Total a cobrar hoy (servicio + depósito)' : 'Total a cobrar'
            ui.pendientes.replaceChildren(...(pend.length ? [el('li', 'v-falta', 'Falta completar:'), ...pend.slice(0, 6).map(([t, s]) => { const li = el('li'); const b = boton(t, 'v-ir', () => { const d = ui.sec[s].det; d.hidden = false; d.open = true; d.scrollIntoView({behavior: 'smooth', block: 'center'}) }); li.append(b); return li })] : []))
            ui.pendientes.hidden = pend.length === 0
            ui.cobrar.disabled = pend.length > 0

            const dur = r2.dur
            const cliOk = f.nombres.trim().length >= 2 && f.apellidos.trim().length >= 2 && /^\d{10,15}$/.test(digitosTel())
            ui.sec.cliente.set(nombreCompleto() ? nombreCompleto() + (f.telefono ? ' · ' + f.telefono : '') : 'Pendiente', cliOk)
            const fechaOk = !!f.fecha && f.fecha >= cat.hoy && dur >= cat.horario.duracionMin
            ui.sec.fecha.set(f.fecha ? fechaCorta(f.fecha) + ' · ' + f.inicio + '–' + f.fin : 'Pendiente', fechaOk)
            ui.sec.modalidad.set(f.modalidad ? MODALIDAD[f.modalidad] : 'Pendiente', !!f.modalidad)
            ui.sec.entrega.set(direccionTexto() || 'Pendiente', faltaDir().length === 0)
            ui.sec.espacio.set(r2.esp ? r2.esp.nombre + (f.invitados ? ' · ' + f.invitados + ' invitados' : '') : 'Pendiente', !!r2.esp && r2.inv >= 1)
            ui.sec.paquete.set(r2.paq ? r2.paq.nombre + ' · ' + moneda.format(r2.paq.precio) : 'Pendiente', !!r2.paq)
            const sumInf = cat.inflables.filter(i => f.inflables.has(i.id)).reduce((s, i) => s + centavos(i.precio), 0)
            ui.sec.inflables.set(f.inflables.size ? f.inflables.size + (f.inflables.size === 1 ? ' inflable' : ' inflables') + ' · ' + dinero(sumInf) : (r2.solo ? 'Pendiente' : 'Opcional'), r2.solo ? f.inflables.size > 0 : f.inflables.size > 0)
            ui.sec.pago.set(pago.resumen() ? pago.resumen() + (pp.length ? ' · faltan datos' : ' · listo') : 'Pendiente', pago.resumen() !== '' && pp.length === 0)
        }

        // Aviso previo: el servidor vuelve a comprobar los choques al cobrar
        function disponibilidad() {
            clearTimeout(temporizador)
            temporizador = setTimeout(async () => {
                if (!f.fecha || minutos(f.fin) <= minutos(f.inicio)) { ocupado = {espacios: [], inflables: []}; actualizar(); return }
                try { ocupado = await api('GET', '/api/caja/disponibilidad?fecha=' + encodeURIComponent(f.fecha) + '&inicio=' + f.inicio + '&fin=' + f.fin) } catch (e) { ocupado = {espacios: [], inflables: []} }
                actualizar()
            }, 250)
            actualizar()
        }

        async function revisar() {
            const c = calcular()
            const filas = [
                ['Cliente', nombreCompleto() + (f.telefono ? ' · ' + f.telefono : '')],
                ['Fecha', fechaCorta(f.fecha) + ' · ' + f.inicio + ' a ' + f.fin + ' h'],
                ['Modalidad', MODALIDAD[f.modalidad]],
                ['Espacio', c.esp && !c.solo ? c.esp.nombre + ' · ' + f.invitados + ' invitados' : ''],
                ['Entrega en', c.dom ? direccionTexto() : ''],
                ['Paquete', c.paq ? c.paq.nombre : ''],
                ['Inflables', cat.inflables.filter(i => f.inflables.has(i.id)).map(i => i.nombre).join(', ')],
                ['Servicio', c.deposito ? dinero(c.servicio) : ''],
                ['Depósito en garantía', c.deposito ? dinero(c.deposito) + ' · se reembolsa al entregar, por la misma forma de pago' : ''],
                ['Pago', (() => { const l = pago.leer(); if (l.metodo === 'efectivo') return 'Efectivo · recibe ' + moneda.format(l.recibido) + ' · cambio ' + dinero(Math.max(0, centavos(l.recibido) - c.total)); if (l.metodo === 'tarjeta') return 'Tarjeta terminación ' + l.tarjeta.numero.slice(-4); return 'Transferencia · ' + l.transferencia.banco + ' · ref ' + l.transferencia.referencia })()],
                ['Notas', f.notas.trim()]
            ]
            const ok = await window.Confirmar({
                titulo: 'Revisa la renta antes de cobrar', sub: 'Confirma los datos con el cliente: al cobrar se registra la renta y se aparta el horario.',
                filas,
                lista: c.paq && c.paq.items && c.paq.items.length ? {titulo: 'Contenido del ' + c.paq.nombre, etiqueta: 'Cantidades fijas', items: c.paq.items.map(i => [i.cantidad, i.descripcion])} : null,
                total: [c.deposito ? 'Total a cobrar (servicio + depósito)' : 'Total a cobrar', dinero(c.total)],
                nota: c.paq ? 'El paquete se enviará a cocina como comanda programada para el ' + fechaCorta(f.fecha) + '. Cocina recibe una alerta 2 horas antes del evento.' : null,
                textoOk: 'Confirmar y cobrar · ' + dinero(c.total)
            })
            if (ok) cobrar()
        }

        async function cobrar() {
            ui.cobrar.disabled = true; ui.error.hidden = true
            const dom = f.modalidad === 'domicilio'
            const solo = f.modalidad === 'solo_inflables' || dom
            try {
                const r = await api('POST', '/api/caja/reservaciones', {
                    cliente_nombres: f.nombres, cliente_apellidos: f.apellidos, cliente_telefono: digitosTel(), fecha: f.fecha, hora_inicio: f.inicio, hora_fin: f.fin, invitados: solo ? 0 : f.invitados,
                    modalidad: f.modalidad, espacio_id: solo ? null : f.espacio, paquete_id: f.modalidad === 'con_alimentos' ? f.paquete : null, inflables: [...f.inflables], direccion: dom ? {...f.dir} : null, pago: pago.leer(), notas: f.notas
                })
                pago.limpiar()
                const cuerpo = el('div', 'k-modal-cuerpo')
                if (r.deposito > 0) cuerpo.append(el('p', 'a-ayuda', 'Incluye ' + dinero(centavos(r.deposito)) + ' de depósito en garantía: se reembolsa al registrar la devolución (entrega del espacio o de los inflables), por la misma forma de pago.'))
                cuerpo.append(el('p', 'cobro-ok', 'Cobrado: ' + dinero(centavos(r.total)) + ' · ' + r.pago_info), ...(r.cambio !== null && r.cambio !== undefined ? [el('p', 'cobro-ok-cambio', 'Cambio a entregar: ' + dinero(centavos(r.cambio)))] : []))
                const comp = el('a', 'k-btn k-btn-rojo', 'Comprobante de pago (PDF)'); comp.href = '/caja/reservaciones/' + r.id + '/comprobante.pdf'; comp.target = '_blank'; comp.rel = 'noopener'
                const tk = el('a', 'k-btn k-btn-fantasma', 'Ver ticket'); tk.href = '/caja/reservaciones/' + r.id + '/ticket'; tk.target = '_blank'; tk.rel = 'noopener'
                abrirModal({titulo: 'Renta registrada · ' + r.folio, sub: f.nombre, cuerpo, tam: 'chico', acciones: [boton('Nueva reservación/renta', 'k-btn k-btn-fantasma', () => { cerrarModal(); if (alRegistrar) alRegistrar() }), tk, comp]})
            } catch (e) {
                const ul = el('ul'); for (const m of (e.errores || ['No se pudo registrar'])) ul.append(el('li', '', m))
                ui.error.replaceChildren(ul); ui.error.hidden = false
                if (e.status === 409) disponibilidad()
                actualizar()
            }
        }

        actualizar()
        if (f.fecha) disponibilidad()
        window.Caja._alCambiarInflables = () => { if (wrap.isConnected) disponibilidad() }
        return wrap
    }
})()
