(() => {
    const {enlace, el, boton, api, aviso, abrirModal, cerrarModal, dinero, centavos, fechaCorta} = window.Caja

    const MODALIDADES = [
        ['con_alimentos', 'Con alimentos', 'Salón con paquete de comida'],
        ['sin_alimentos', 'Sin alimentos', 'Solo instalaciones'],
        ['solo_inflables', 'Solo inflables', 'En el local, sin salón'],
        ['domicilio', 'A domicilio', 'Inflables entregados en casa del cliente']
    ]
    const ESTADOS = [['activas', 'Activas'], ['todas', 'Todas'], ['cancelada', 'Canceladas']]
    const COCINA = {programada: ['Programada', ''], en_preparacion: ['Preparando', 'oro'], lista: ['Lista', 'ok'], entregada: ['Entregada', 'ok'], cancelada: ['Cancelada', 'off']}
    const peso = (n) => dinero(centavos(n))

    let periodo = 'proximas'
    let modalidad = ''
    let estado = 'activas'
    let buscar = ''

    // Una renta en el local que ya paso sigue 'confirmada' en la BD; se muestra como «Realizada»
    function estadoDe(r, hoy) {
        if (r.estado === 'confirmada' && r.fecha < hoy) return ['Realizada', '']
        return {confirmada: ['Confirmada', 'ok'], en_curso: ['En renta', 'oro'], finalizada: ['Finalizada', ''], cancelada: ['Cancelada', 'off']}[r.estado]
    }
    const cancelable = (r, hoy) => r.estado === 'confirmada' && r.fecha >= hoy

    function vistaReservaciones(cat, alCambiar) {
        const nodo = el('div')
        const cab = el('div', 'a-cab'); const t = el('div')
        const sub = el('p', '')
        t.append(el('h2', '', 'Reservaciones/rentas'), sub); cab.append(t)
        const seg = el('div', 'rv-periodo')
        cab.append(seg)
        const barra = el('div', 'rv-filtros')
        const chipsMod = el('div', 'a-chips rv-chips'); const chipsEst = el('div', 'a-chips rv-chips')
        const inp = el('input', 'k-campo rv-buscar'); inp.type = 'search'; inp.setAttribute('aria-label', 'Buscar reservación'); inp.value = buscar
        inp.addEventListener('input', () => { buscar = inp.value.trim().toLowerCase(); pintar() })
        const fila = el('div', 'rv-fila'); fila.append(chipsEst, inp)
        barra.append(chipsMod, fila)
        const cuerpo = el('div', 'tc-lista'); cuerpo.append(el('p', 'tc-vacio', 'Cargando…'))
        nodo.append(cab, barra, cuerpo)

        let lista = []
        const hoy = cat.hoy

        function chip(contenedor, texto, activo, onClick) {
            const b = boton(texto, 'a-chip' + (activo ? ' activa' : ''), onClick); b.setAttribute('aria-pressed', String(activo)); contenedor.append(b)
        }
        function pasaEstado(r) {
            if (estado === 'todas') return true
            if (estado === 'cancelada') return r.estado === 'cancelada'
            return r.estado !== 'cancelada'
        }
        function pasaBusqueda(r) {
            if (!buscar) return true
            return [r.folio, r.cliente, r.telefono].some(x => x && String(x).toLowerCase().includes(buscar))
        }

        function pintarSegmento() {
            seg.replaceChildren()
            for (const [id, txt] of [['proximas', 'Próximas'], ['historial', 'Últimos 60 días']]) {
                const b = boton(txt, 'rv-seg' + (periodo === id ? ' activa' : ''), () => { if (periodo !== id) { periodo = id; cargar() } })
                b.setAttribute('aria-pressed', String(periodo === id)); seg.append(b)
            }
            sub.textContent = periodo === 'historial' ? 'Últimos 60 días y próximas, agrupadas por modalidad.' : 'De hoy en adelante y las que siguen en renta, agrupadas por modalidad.'
        }

        const TONO_E = {Confirmada: 'ok', 'En renta': 'proceso', Finalizada: 'ok', Realizada: '', Cancelada: 'off'}
        function tarjeta(r) {
            const [txtE] = estadoDe(r, hoy)
            const tono = r.estado === 'cancelada' ? 'off' : r.estado === 'en_curso' ? 'proceso' : cancelable(r, hoy) && r.fecha === hoy ? 'urgente' : TONO_E[txtE] || ''
            const lugar = r.espacio ? r.espacio + (r.invitados ? ' · ' + r.invitados + ' invitados' : '') : r.direccion ? r.direccion : r.inflables.map(i => i.nombre).join(', ')
            return window.UI.tarjeta({
                clave: 'rv' + r.id, id: r.folio, titulo: r.cliente, tono,
                sub: fechaCorta(r.fecha) + ' · ' + r.inicio + '–' + r.fin + (lugar ? ' · ' + lugar : ''),
                etiquetas: [r.fecha === hoy && r.estado !== 'cancelada' ? ['Hoy', 'urgente'] : null, [txtE, TONO_E[txtE] || ''], el('span', 'tc-etq monto' + (r.estado === 'cancelada' ? ' rv-tachado' : ''), peso(r.total))],
                cuerpo: () => {
                    const cocina = r.comanda && r.estado !== 'cancelada' ? (COCINA[r.comanda.estado] || ['—'])[0] : null
                    return [window.UI.datos([['Fecha', fechaCorta(r.fecha) + ' · ' + r.inicio + '–' + r.fin], ['Lugar', r.espacio ? r.espacio + (r.invitados ? ' · ' + r.invitados + ' invitados' : '') : null],
                        ['Dirección', r.direccion], ['Paquete', r.paquete], ['Inflables', r.inflables.length ? r.inflables.map(i => i.nombre).join(', ') : null],
                        ['Servicio', r.deposito > 0 ? peso(r.total - r.deposito) : null],
                        ['Depósito en garantía', r.deposito > 0 ? peso(r.deposito) + (r.estado === 'finalizada' ? ' · reembolsado ' + peso(r.reembolso || 0) + (r.penalizacion > 0 ? ' (multa ' + peso(r.penalizacion) + ')' : '') : r.estado === 'cancelada' ? '' : ' · retenido') : null],
                        ['Teléfono', r.telefono], ['Pago', r.pago_info], ['Cocina', cocina]]),
                    r.notas ? el('p', 'tc-nota', r.notas) : null]
                },
                rapida: r.estado === 'en_curso' ? () => boton('Registrar devolución', 'k-btn k-btn-rojo tc-btn-rapido', () => window.Caja.devolverRentaPorId(r.id, () => { if (alCambiar) alCambiar(); cargar() })) : null,
                acciones: () => [enlace('Ticket', '/caja/reservaciones/' + r.id + '/ticket'), enlace('Comprobante', '/caja/reservaciones/' + r.id + '/comprobante.pdf'),
                    r.estado === 'finalizada' && r.deposito > 0 ? enlace('Reembolso del depósito', '/caja/reservaciones/' + r.id + '/devolucion.pdf') : null,
                    cancelable(r, hoy) ? boton('Cancelar', 'a-btn peligro', () => confirmarCancelar(r)) : null]
            })
        }

        const prioridad = (r) => r.estado === 'cancelada' ? 3 : r.estado === 'en_curso' ? 0 : r.fecha >= hoy && r.estado === 'confirmada' ? 1 : 2
        function pintar() {
            const base = lista.filter(r => pasaEstado(r) && pasaBusqueda(r))
            chipsMod.replaceChildren(); chipsEst.replaceChildren()
            chip(chipsMod, 'Todas · ' + base.length, !modalidad, () => { modalidad = ''; pintar() })
            for (const [id, txt] of MODALIDADES) chip(chipsMod, txt + ' · ' + base.filter(r => r.modalidad === id).length, modalidad === id, () => { modalidad = id; pintar() })
            for (const [id, txt] of ESTADOS) chip(chipsEst, txt, estado === id, () => { estado = id; pintar() })

            if (!base.length && !modalidad) { cuerpo.replaceChildren(el('p', 'tc-vacio', buscar ? 'Ninguna reservación coincide con la búsqueda.' : 'No hay reservaciones.')); return }
            const nodos = []
            for (const [id, txt, desc] of MODALIDADES) {
                if (modalidad && modalidad !== id) continue
                const filas = base.filter(r => r.modalidad === id).sort((a, b) => prioridad(a) - prioridad(b) ||
                    (prioridad(a) === 2 ? (b.fecha + b.inicio).localeCompare(a.fecha + a.inicio) : (a.fecha + a.inicio).localeCompare(b.fecha + b.inicio)) || a.id - b.id)
                const activas = filas.filter(r => r.estado !== 'cancelada')
                nodos.push(window.UI.grupo(txt, filas.length, desc + (activas.length ? ' · ' + peso(activas.reduce((s, r) => s + r.total, 0)) : '')))
                nodos.push(...(filas.length ? filas.map(tarjeta) : [el('p', 'tc-vacio', 'Sin reservaciones de esta modalidad.')]))
            }
            cuerpo.replaceChildren(...nodos)
        }

        async function cargar() {
            pintarSegmento()
            try { lista = await api('GET', '/api/caja/reservaciones' + (periodo === 'historial' ? '?historial=1' : '')) } catch (e) { cuerpo.replaceChildren(el('p', 'tc-vacio', e.errores[0])); return }
            pintar()
        }

        function confirmarCancelar(r) {
            const c = el('div', 'k-modal-cuerpo rv-modal')
            c.append(el('p', '', r.cliente + ' · ' + fechaCorta(r.fecha) + ' · ' + r.inicio + '–' + r.fin))
            c.append(el('p', '', 'Se libera el horario' + (r.inflables.length ? ' y los inflables' : '') + '. Lo cobrado (' + peso(r.total) + ') se devuelve por la misma forma de pago: al confirmar se abre la devolución.' + (r.comanda ? ' La comanda del paquete se retira de cocina.' : '')))
            const lab = el('label', 'k-etiqueta', 'Motivo (opcional)'); const mot = el('textarea', 'k-campo rv-motivo'); mot.rows = 2; mot.maxLength = 255
            lab.append(mot); c.append(lab)
            const si = boton('Sí, cancelar', 'k-btn k-btn-rojo', async () => {
                si.disabled = true
                try {
                    const j = await api('PATCH', '/api/caja/reservaciones/' + r.id + '/cancelar', {motivo: mot.value.trim()})
                    cerrarModal(); aviso(r.folio + ' cancelada')
                    if (alCambiar) alCambiar()
                    cargar()
                    if (j.devolucion) window.Caja.procesarDevolucion(j.devolucion, () => cargar())
                } catch (e) { si.disabled = false; aviso(e.errores[0], true) }
            })
            abrirModal({titulo: '¿Cancelar ' + r.folio + '?', cuerpo: c, acciones: [boton('Volver', 'k-btn k-btn-fantasma', cerrarModal), si]})
        }

        cargar()
        return {nodo}
    }

    window.Caja.vistaReservaciones = vistaReservaciones
})()
