(() => {
    const {enlace, el, boton, api, aviso, abrirModal, cerrarModal, hayModal, dinero, centavos, casilla, urlImagen, enVivo} = window.Caja
    const {tarjeta, grupoP, reloj, duracion, cadaSegundo, datos: pares} = window.UI
    const ESTADO = {disponible: 'Disponible', rentado: 'Rentado', limpieza: 'En limpieza', mantenimiento: 'En mantenimiento'}

    const excedidoTxt = (seg) => { const m = Math.floor(seg / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min' }
    const METODO = {efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia'}
        function devolverRenta(r, {tolerancia = 10, alTerminar} = {}) {
            const {reloj, cadaSegundo} = window.UI
            const restante = (x) => x.limite_ts - reloj.ahora()
            const cargar = () => { if (alTerminar) alTerminar() }
            const datos = {tolerancia}
            const dep = centavos(r.deposito)
            const unidades = r.inflables.filter(i => i.id)
            const danados = new Set()
            let pen = '', motivoPen = '', nota = ''
            const cuerpo = el('div', 'k-modal-cuerpo')
            const exceso = () => { const s = restante(r); return s < 0 ? Math.floor(-s / 60) : 0 }
            const tiempo = el('div', 'tk-dev-tiempo')
            const pintarTiempo = () => {
                const ex = exceso()
                tiempo.className = 'tk-dev-tiempo' + (ex > datos.tolerancia ? ' vencido' : '')
                tiempo.replaceChildren(el('span', '', 'Hora límite ' + r.fin), el('strong', '', ex > 0 ? 'Excedido ' + excedidoTxt(-restante(r)) : 'A tiempo'),
                    ...(ex > datos.tolerancia ? [el('small', '', 'Se enviará el tiempo extra a «Cobrar» para que caja decida si lo cobra.')] : ex > 0 ? [el('small', '', 'Dentro de la tolerancia de ' + datos.tolerancia + ' min: sin tiempo extra.')] : []))
            }
            pintarTiempo()
            const quitarTic = cadaSegundo(() => { if (!tiempo.isConnected) { quitarTic(); return } pintarTiempo() })

            const rev = el('div', 'tk-revision')
            rev.append(el('p', 'k-seccion', 'Revisión de inflables'), el('p', 'k-seccion-nota', 'Sin daños pasa a limpieza; con daños, a mantenimiento con alerta.'))
            for (const u of unidades) {
                const fila = el('div', 'tk-rev-fila')
                fila.append(el('strong', '', u.nombre))
                const seg = el('div', 'k-opciones')
                const nombre = 'rev-' + u.id
                for (const [valor, txt] of [['ok', 'Sin daños'], ['dano', 'Con daños']]) {
                    const inp = el('input', 'k-radio'); inp.type = 'radio'; inp.name = nombre; inp.id = nombre + valor; inp.checked = valor === 'ok'
                    inp.addEventListener('change', () => { if (valor === 'dano') danados.add(u.id); else danados.delete(u.id); actualizar() })
                    const lb = el('label', 'k-opcion', txt); lb.htmlFor = inp.id
                    seg.append(inp, lb)
                }
                fila.append(seg); rev.append(fila)
            }
            const zonaNota = el('div', 'pg-campo')
            const lbN = el('label', 'k-etiqueta', 'Qué daño tiene (para mantenimiento)'); lbN.htmlFor = 'tk-nota'
            const inN = el('input', 'k-campo'); inN.id = 'tk-nota'; inN.maxLength = 200; inN.addEventListener('input', () => { nota = inN.value; actualizar() })
            zonaNota.append(lbN, inN)
            rev.append(zonaNota)

            const zonaDep = el('div', 'pg-panel'); const resultado = el('div', 'pg-cambio ok')
            if (dep > 0) {
                const fila = el('div', 'v-fila')
                const dm = el('div'); const l1 = el('label', 'k-etiqueta', 'Multa (opcional, se descuenta del depósito)'); l1.htmlFor = 'tk-pen'
                const im = el('input', 'k-campo'); im.id = 'tk-pen'; im.type = 'number'; im.min = '0'; im.step = '0.5'; im.inputMode = 'decimal'
                im.addEventListener('input', () => { pen = im.value; actualizar() }); dm.append(l1, im)
                const dt = el('div'); const l2 = el('label', 'k-etiqueta', 'Motivo de la multa'); l2.htmlFor = 'tk-mpen'
                const it = el('input', 'k-campo'); it.id = 'tk-mpen'; it.maxLength = 255; it.addEventListener('input', () => { motivoPen = it.value; actualizar() }); dt.append(l2, it)
                fila.append(dm, dt)
                const res = el('div', 'cobro-resumen'); res.append(el('span', '', 'Depósito en garantía retenido'), el('strong', '', dinero(dep)))
                zonaDep.append(res, fila, resultado,
                    el('p', 'a-ayuda', 'Se reembolsa por la misma forma de pago: ' + (r.pago_info || METODO[r.metodo_pago] || '—') + '.'))
            }
            const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')
            cuerpo.append(tiempo, ...(unidades.length ? [rev] : []), ...(dep > 0 ? [zonaDep] : []), errores)

            const penC = () => centavos(pen || 0)
            const problemas = () => [
                ...(danados.size && nota.trim().length < 3 ? ['nota'] : []),
                ...(dep > 0 && penC() > dep ? ['excede'] : []), ...(dep > 0 && penC() > 0 && motivoPen.trim().length < 3 ? ['motivo'] : [])]
            function actualizar() {
                zonaNota.hidden = danados.size === 0
                if (dep > 0) {
                    const ex = penC() > dep
                    resultado.className = 'pg-cambio ' + (ex ? 'falta' : 'ok')
                    resultado.textContent = ex ? 'La multa no puede ser mayor al depósito (' + dinero(dep) + ')' : 'Reembolso al cliente: ' + dinero(Math.max(0, dep - penC()))
                }
                registrar.disabled = problemas().length > 0
            }
            const registrar = boton('Registrar devolución', 'k-btn k-btn-rojo', async () => {
                const p = dep > 0 ? penC() : 0
                const nombres = (pred) => unidades.filter(pred).map(u => u.nombre).join(', ')
                const si = await window.Confirmar({
                    titulo: 'Confirma la devolución', sub: r.folio + ' · ' + r.cliente,
                    filas: [['Espacio', r.espacio && r.modalidad !== 'domicilio' && r.modalidad !== 'solo_inflables' ? r.espacio : ''], ['A limpieza', nombres(u => !danados.has(u.id))], ['A mantenimiento', danados.size ? nombres(u => danados.has(u.id)) + ' · ' + nota.trim() : ''],
                        ['Tiempo', exceso() > 0 ? 'Excedido ' + excedidoTxt(-restante(r)) + (exceso() > datos.tolerancia ? ' · pasa a «Cobrar»' : ' · dentro de la tolerancia') : 'A tiempo'], ...(dep > 0 ? [['Multa', p ? dinero(p) + ' · ' + motivoPen.trim() : 'Sin multa'], ['Reembolso por', r.pago_info || METODO[r.metodo_pago] || '']] : [])],
                    ...(dep > 0 ? {total: ['Reembolso del depósito', dinero(Math.max(0, dep - p))]} : {}),
                    nota: unidades.length ? 'La renta termina y los inflables regresan al almacén.' : 'La renta termina y el espacio queda libre.', textoOk: 'Confirmar devolución', peligro: danados.size > 0 || p > 0
                })
                if (!si) return
                registrar.disabled = true; errores.hidden = true
                try {
                    const j = await api('POST', '/api/caja/reservaciones/' + r.id + '/devolver', {danados: [...danados], nota: nota.trim(), ...(p > 0 ? {penalizacion: p / 100, motivo: motivoPen.trim()} : {})})
                    cargar(true)
                    const partes = [r.folio + ': devolución registrada']
                    if (j.danados) partes.push(j.danados + ' a mantenimiento')
                    if (j.extra) partes.push('tiempo extra de ' + j.extra.minutos + ' min en «Cobrar» (' + dinero(centavos(j.extra.sugerido)) + ')')
                    aviso(partes.join(' · '))
                    if (j.devolucion) { window.Caja.procesarDevolucion(j.devolucion, () => cargar(true)); return }
                    cerrarModal()
                } catch (e) {
                    const ul = el('ul'); for (const m of e.errores) ul.append(el('li', '', m)); errores.replaceChildren(ul); errores.hidden = false
                    if (e.status === 409) { cerrarModal(); aviso(e.errores[0], true); cargar(true) } else actualizar()
                }
            })
            actualizar()
            abrirModal({titulo: 'Registrar devolución · ' + r.folio, sub: r.cliente + ' · ' + r.zona, cuerpo, tam: 'medio', acciones: [boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal), registrar]})
        }
    window.Caja.devolverRenta = devolverRenta
    window.Caja.devolverRentaPorId = async (id, alTerminar) => {
        try {
            const d = await api('GET', '/api/caja/tracking/renta/' + id)
            window.UI.reloj.sincronizar(d.ahora)
            devolverRenta(d.renta, {tolerancia: d.tolerancia, alTerminar})
        } catch (e) { aviso(e.errores[0], true) }
    }

    window.Caja.vistaTracking = function () {
        const nodo = el('div')
        let datos = {ahora: 0, tolerancia: 10, por_vencer: 30, rentas: [], inflables: []}
        let ultima = '', ultimaClase = ''
        let filtro = ''
        let timer = null

        const cab = el('div', 'a-cab'); const t = el('div')
        t.append(el('h2', '', 'Tracking inflables'))
        const buscar = el('input', 'k-campo ad-buscar'); buscar.type = 'search'; buscar.setAttribute('aria-label', 'Buscar inflable')
        buscar.addEventListener('input', () => { filtro = buscar.value.trim().toLowerCase(); pintar() })
        const bar = el('div', 'cobro-barra'); bar.append(buscar); cab.append(t, bar)
        const lista = el('div', 'tc-lista')
        nodo.append(cab, lista)

        const rentaDe = (id) => datos.rentas.find(r => r.id === id) || null
        const restante = (r) => r.limite_ts - reloj.ahora()
        function clase(u) {
            const r = u.renta ? rentaDe(u.renta) : null
            if (r) { const s = restante(r); return s <= 0 ? 'vencido' : s <= datos.por_vencer * 60 ? 'porvencer' : 'enuso' }
            if (u.proxima) return 'porentregar'
            return u.estado === 'disponible' ? 'disponible' : u.estado === 'rentado' ? 'enuso' : 'fuera'
        }
        const coincide = (u) => {
            if (!filtro) return true
            const r = rentaDe(u.renta || u.proxima)
            return (u.nombre + ' ' + (r ? r.cliente + ' ' + r.folio + ' ' + r.zona : '')).toLowerCase().includes(filtro)
        }

        function temporizador(r, tipo) {
            const w = el('span', 'tk-reloj')
            const pintarT = () => {
                if (tipo === 'inicio') { const s = r.inicio_ts - reloj.ahora(); w.textContent = s > 0 ? 'Empieza en ' + duracion(s) : 'Por empezar'; w.className = 'tk-reloj espera'; return }
                const s = restante(r)
                w.textContent = s <= 0 ? 'Vencido ' + excedidoTxt(-s) : duracion(s)
                w.className = 'tk-reloj ' + (s <= 0 ? 'vencido' : s <= datos.por_vencer * 60 ? 'porvencer' : 'enuso')
                w.setAttribute('aria-label', s <= 0 ? 'Vencido hace ' + duracion(-s) : 'Quedan ' + duracion(s))
            }
            pintarT(); w._tic = pintarT
            return w
        }

        function tarjetaUnidad(u, tipo) {
            const r = rentaDe(u.renta || u.proxima)
            const activa = !!u.renta
            const tono = tipo === 'vencido' ? 'urgente' : tipo === 'porvencer' ? 'proceso' : tipo === 'fuera' ? 'off' : ''
            const etqs = []
            if (r) {
                etqs.push(el('span', 'tk-horas', r.inicio + ' – ' + r.fin))
                etqs.push(temporizador(r, activa ? 'limite' : 'inicio'))
                if (activa && u.estado !== 'rentado') etqs.unshift(window.UI.etiqueta(ESTADO[u.estado] + ': no salió', 'urgente'))
                // Ya era su hora pero el inflable no esta disponible (otra renta sin devolver, limpieza o reparacion)
                if (!activa && r.modalidad !== 'domicilio' && r.inicio_ts <= reloj.ahora() && u.estado !== 'disponible') etqs.unshift(window.UI.etiqueta('No empezó: ' + ESTADO[u.estado].toLowerCase(), 'urgente'))
            } else etqs.push(window.UI.etiqueta(ESTADO[u.estado], u.estado === 'disponible' ? 'ok' : 'off'))
            let rapida = null
            if (activa) rapida = () => boton('Registrar devolución', 'k-btn k-btn-rojo tc-btn-rapido', () => devolverRenta(r, {tolerancia: datos.tolerancia, alTerminar: () => cargar(true)}))
            else if (r && r.modalidad === 'domicilio' && r.toca_entrega) rapida = () => boton('Registrar entrega', 'k-btn k-btn-rojo tc-btn-rapido', () => confirmarEntrega(r))
            return tarjeta({
                clave: 'tk' + u.id + '-' + (r ? r.id : 0), titulo: u.nombre,
                sub: r ? r.cliente + ' · ' + r.zona : (u.estado === 'disponible' ? 'En bodega' : (u.motivo || 'Desde ' + (u.desde || '—'))),
                tono, etiquetas: etqs, rapida, abierta: tipo === 'vencido',
                cuerpo: () => r ? cuerpoRenta(r, activa) : cuerpoInflable(u),
                acciones: () => {
                    const acc = []
                    if (r) acc.push(enlace('Ticket', '/caja/reservaciones/' + r.id + '/ticket'))
                    if (r && r.estado === 'confirmada') acc.push(boton('Cancelar renta', 'a-btn peligro', () => cancelarRenta(r)))
                    return acc
                }
            })
        }
        function cuerpoRenta(r, activa) {
            const f = el('div', 'tk-detalle')
            f.append(pares([
                ['Renta', r.folio], ['Teléfono', r.telefono || null],
                ['Salió', r.entregado && r.entregado !== r.inicio ? r.entregado : null],
                ['Inflables de la renta', r.inflables.length > 1 ? r.inflables.map(i => i.nombre).join(', ') : null],
                ...(r.deposito ? [['Depósito retenido', dinero(centavos(r.deposito))]] : []), ...(r.notas ? [['Notas', r.notas]] : [])
            ]))
            if (!activa && r.modalidad !== 'domicilio') f.append(el('p', 'a-ayuda', 'Empieza sola a las ' + r.inicio + ': el inflable pasa a «Rentado» y arranca la cuenta regresiva.'))
            if (!activa && r.modalidad === 'domicilio' && !r.toca_entrega) f.append(el('p', 'a-ayuda', 'Se entrega el día de la renta.'))
            return f
        }
        function cuerpoInflable(u) {
            const fila = el('div', 'tc-media')
            if (u.imagen) { const img = el('img', 'tc-foto'); img.alt = ''; img.src = urlImagen(u.imagen); img.addEventListener('error', () => img.remove(), {once: true}); fila.append(img) }
            const nota = {disponible: 'Listo para rentar.', limpieza: 'Mantenimiento lo marca disponible al terminar la limpieza.', mantenimiento: 'En reparación: no se puede rentar.', rentado: 'Rentado.'}[u.estado]
            const tx = el('div'); tx.append(el('p', '', nota), ...(u.motivo ? [el('p', 'tc-sub', u.motivo)] : []))
            fila.append(tx); return fila
        }

        async function confirmarEntrega(r) {
            const si = await window.Confirmar({
                titulo: 'Registrar entrega a domicilio', sub: r.folio + ' · ' + r.cliente,
                filas: [['Inflables', r.inflables.map(i => i.nombre).join(', ')], ['Dirección', r.zona], ['Hora límite', r.fin]],
                nota: 'Los inflables pasan a «Rentado» y empieza la cuenta regresiva.', textoOk: 'Confirmar entrega'
            })
            if (!si) return
            try { await api('POST', '/api/caja/reservaciones/' + r.id + '/entregar'); aviso(r.folio + ': entrega registrada'); cargar(true) } catch (e) { aviso(e.errores[0], true); cargar(true) }
        }

        function cancelarRenta(r) {
            const cuerpo = el('div', 'k-modal-cuerpo')
            const lb = el('label', 'k-etiqueta', 'Motivo de la cancelación'); lb.htmlFor = 'tk-motivo'
            const m = el('textarea', 'k-campo rv-motivo'); m.id = 'tk-motivo'; m.maxLength = 255
            cuerpo.append(el('p', 'a-ayuda', 'Se cancela la renta completa y se genera la devolución del total por la misma forma de pago.'), lb, m)
            abrirModal({titulo: 'Cancelar ' + r.folio, sub: r.cliente, cuerpo, acciones: [boton('Volver', 'k-btn k-btn-fantasma', cerrarModal), boton('Cancelar renta', 'k-btn k-btn-peligro', async () => {
                try {
                    const j = await api('PATCH', '/api/caja/reservaciones/' + r.id + '/cancelar', {motivo: m.value.trim()})
                    cerrarModal(); aviso(r.folio + ' cancelada'); cargar(true)
                    if (j.devolucion) window.Caja.procesarDevolucion(j.devolucion, () => cargar(true))
                } catch (e) { aviso(e.errores[0], true) }
            })]})
        }

        const ACTIVOS = [
            ['vencido', 'Tiempo vencido', 'critico', ''],
            ['porvencer', 'Por vencer', 'aviso', 'Quedan 30 min o menos'],
            ['enuso', 'En uso', '', ''],
            ['porentregar', 'Por entregar hoy', '', '']]
        const FILTROS = [['todos', 'Todos'], ['disponible', 'Disponibles'], ['rentado', 'Rentados'], ['limpieza', 'En limpieza'], ['mantenimiento', 'En mantenimiento']]
        const TONO_ESTADO = {disponible: 'ok', rentado: '', limpieza: 'proceso', mantenimiento: 'urgente'}
        let filtroInv = 'todos'

        function mosaico(u) {
            const t = el('div', 'tk-inf' + (u.estado === 'disponible' ? '' : ' es-' + u.estado))
            const foto = el('div', 'tk-inf-foto')
            if (u.imagen) {
                const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.src = urlImagen(u.imagen)
                img.addEventListener('error', () => { img.remove(); foto.textContent = u.nombre.trim().charAt(0).toUpperCase() }, {once: true}); foto.append(img)
            } else foto.textContent = u.nombre.trim().charAt(0).toUpperCase()
            const tx = el('div', 'tk-inf-tx')
            const r = rentaDe(u.renta || u.proxima)
            let detalle = 'Listo para rentar'
            if (u.renta && r) detalle = r.folio + ' · hasta las ' + r.fin
            else if (u.estado === 'limpieza' || u.estado === 'mantenimiento') detalle = u.motivo || (u.desde ? 'Desde ' + u.desde : '')
            else if (u.proxima && r) detalle = 'Hoy a las ' + r.inicio + ' · ' + r.folio
            const arriba = el('div', 'tk-inf-fila'); arriba.append(el('strong', '', u.nombre), window.UI.etiqueta(ESTADO[u.estado], TONO_ESTADO[u.estado]))
            tx.append(arriba, el('span', 'tk-inf-det', detalle))
            t.append(foto, tx)
            t.title = u.nombre + ' · ' + ESTADO[u.estado] + (detalle ? ' · ' + detalle : '')
            return t
        }

        function pintar() {
            const grupos = Object.fromEntries(ACTIVOS.map(o => [o[0], []]))
            const visibles = datos.inflables.filter(coincide)
            for (const u of visibles) { const k = clase(u); if (grupos[k]) grupos[k].push(u) }
            const lim = (u) => { const r = rentaDe(u.renta || u.proxima); return r ? (u.renta ? r.limite_ts : r.inicio_ts) : 0 }
            const hijos = []

            let hayActivos = false
            for (const [k, titulo, tono, nota] of ACTIVOS) {
                const g = grupos[k].sort((a, b) => lim(a) - lim(b))
                if (!g.length) continue
                hayActivos = true
                hijos.push(grupoP('tk-' + k, titulo, g.length, nota, tono), ...g.map(u => tarjetaUnidad(u, k)))
            }
            if (!hayActivos) {
                const calma = el('div', 'tk-calma')
                const tx = el('div')
                tx.append(el('strong', '', filtro ? 'Ninguna renta activa coincide con la búsqueda' : 'Sin rentas de inflables en curso'),
                    el('span', '', filtro ? 'Revisa el inventario abajo.' : 'Aquí aparecen las rentas en uso, por vencer y las entregas de hoy, con su cuenta regresiva.'))
                calma.append(el('span', 'tk-calma-ico', '✓'), tx)
                hijos.push(calma)
            }

            const cuenta = (k) => k === 'todos' ? visibles.length : visibles.filter(u => u.estado === k).length
            if (filtroInv !== 'todos' && !cuenta(filtroInv)) filtroInv = 'todos'
            const cabInv = el('div', 'tk-inv-cab')
            cabInv.append(grupoP('tk-inventario', 'Inventario', null, '', ''))
            const seg = el('div', 'ad-seg tk-filtros'); seg.setAttribute('role', 'tablist'); seg.setAttribute('aria-label', 'Filtrar inventario por estado')
            for (const [k, txt] of FILTROS) {
                const n = cuenta(k)
                if (k !== 'todos' && !n) continue
                const b = boton('', 'ad-seg-btn' + (filtroInv === k ? ' activa' : ''), () => { filtroInv = k; pintar() })
                b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(filtroInv === k))
                b.append(el('span', '', txt), el('span', 'tk-filtro-n', String(n)))
                seg.append(b)
            }
            cabInv.append(seg)
            hijos.push(cabInv)
            const orden = {mantenimiento: 0, limpieza: 1, rentado: 2, disponible: 3}
            const inv = visibles.filter(u => filtroInv === 'todos' || u.estado === filtroInv)
                .sort((a, b) => (orden[a.estado] - orden[b.estado]) || a.nombre.localeCompare(b.nombre, 'es'))
            if (inv.length) { const grid = el('div', 'tk-inv'); grid.append(...inv.map(mosaico)); hijos.push(grid) }
            else hijos.push(el('p', 'tc-vacio', filtro ? 'Ningún inflable coincide con «' + buscar.value.trim() + '».' : 'No hay inflables registrados.'))

            lista.replaceChildren(...hijos)
            ultimaClase = firmaClases()
        }
        const firmaClases = () => datos.inflables.map(u => u.id + clase(u)).join('|')

        // Cada segundo: temporizadores; si una unidad cambia de grupo (p. ej. vence) se reordena
        const detenerTic = cadaSegundo(() => {
            if (firmaClases() !== ultimaClase) { if (!hayModal()) pintar(); return }
            for (const w of lista.querySelectorAll('.tk-reloj')) if (w._tic) w._tic()
        })

        async function cargar(forzar) {
            try {
                const d = await api('GET', '/api/caja/tracking')
                reloj.sincronizar(d.ahora)
                datos = d
            } catch (e) { if (forzar) aviso(e.errores[0], true); return }
            const firma = JSON.stringify([datos.rentas.map(r => [r.id, r.estado]), datos.inflables.map(i => [i.id, i.estado, i.renta, i.proxima])])
            if (forzar || firma !== ultima) { ultima = firma; if (!hayModal() || forzar) pintar() }
        }

        const quitar = [enVivo('inflables', () => cargar(true))]
        cargar(true)
        timer = setInterval(() => { if (!document.hidden) cargar(false) }, 30000)
        return {nodo, detener() { clearInterval(timer); detenerTic(); for (const q of quitar) if (typeof q === 'function') q() }}
    }
})()
