(() => {
    const {moneda, el, boton, api, aviso, cerrarModal} = window.UI
    const A = window.Admin
    const {SIN_IMAGEN, abrirModal, cargar, casilla, confirmar, erroresEn} = A

    const urlEvento = (n) => n ? '/img/eventos/' + encodeURIComponent(n) : SIN_IMAGEN
    function fotoEvento(nombre, alt) {
        const f = el('div', 'k-foto'); const img = el('img', 'k-img'); img.alt = alt || ''; img.src = urlEvento(nombre)
        img.addEventListener('error', () => { if (!img.src.endsWith(SIN_IMAGEN)) img.src = SIN_IMAGEN })
        f.append(img); return f
    }
    const TIPOS_EVENTO = {
        espacios: {singular: 'espacio', titulo: 'Espacios', desc: 'Salones que se rentan en caja. La cuota se cobra por hora.', etiquetaPrecio: 'Cuota por hora (MXN)', campo: 'cuota_hora', api: '/api/admin/espacios'},
        inflables: {singular: 'inflable', titulo: 'Inflables', desc: 'Inflables que se rentan en caja, con o sin salón. El precio es por renta.', etiquetaPrecio: 'Precio por renta (MXN)', campo: 'precio', api: '/api/admin/inflables'},
        paquetes: {singular: 'paquete', titulo: 'Paquetes de evento', desc: 'Paquetes con alimentos para la modalidad «con alimentos» de caja. El precio incluye el uso del salón.', etiquetaPrecio: 'Precio del paquete (MXN)', campo: 'precio', api: '/api/admin/paquetes'}
    }

    function vistaEventos(tipo) {
        const T = TIPOS_EVENTO[tipo]
        const v = el('div')
        const cab = el('div', 'a-cab'); const t = el('div'); t.append(el('h2', '', T.titulo), el('p', '', T.desc))
        cab.append(t, boton('Nuevo ' + T.singular, 'k-btn k-btn-rojo', () => editorEvento(tipo, null)))
        v.append(cab)
        const lista = A.datos[tipo] || []
        if (!lista.length) { v.append(el('p', 'a-vacio', 'Aún no hay ' + T.titulo.toLowerCase() + '.')); return v }
        const l = el('div', 'tc-lista')
        const EST = {disponible: ['Disponible', 'ok'], rentado: ['Rentado', 'proceso'], limpieza: ['En limpieza', 'urgente'], mantenimiento: ['En mantenimiento', 'urgente']}
        for (const item of [...lista].sort((a, b) => b.activo - a.activo)) {
            const est = tipo === 'inflables' ? EST[item.estado] || ['—', ''] : null
            const sub = tipo === 'espacios' ? 'Hasta ' + item.capacidad + ' personas' : tipo === 'paquetes' ? 'Hasta ' + item.personas_max + ' personas · ' + (item.items || []).length + ' platillos' : 'Depósito ' + moneda.format(item.deposito)
            l.append(window.UI.tarjeta({
                clave: tipo + item.id, titulo: item.nombre, sub, tono: item.activo ? (est && est[1] === 'urgente' ? 'urgente' : 'ok') : 'off',
                etiquetas: [item.activo ? ['Activo', 'ok'] : ['Desactivado', 'off'], est, el('span', 'tc-etq monto', moneda.format(item[T.campo]) + (tipo === 'espacios' ? '/h' : ''))],
                cuerpo: () => {
                    if (tipo === 'paquetes') return [item.descripcion ? el('p', 'tc-sub', item.descripcion) : null, contenidoPaquete(item.items || [])]
                    const fila = el('div', 'tc-media'); const f = fotoEvento(item.imagen, item.nombre); f.classList.add('tc-foto-caja')
                    fila.append(f, window.UI.datos(tipo === 'espacios' ? [['Cuota por hora', moneda.format(item.cuota_hora)], ['Capacidad', item.capacidad + ' personas'], ['Depósito en garantía', moneda.format(item.deposito || 0)]]
                        : [['Precio por renta', moneda.format(item.precio)], ['Depósito en garantía', moneda.format(item.deposito)], ['Estado', est[0]]]))
                    return fila
                },
                rapida: () => boton('Editar', 'a-btn', () => editorEvento(tipo, item)),
                acciones: () => [boton('Eliminar', 'a-btn peligro', () => eliminarEvento(tipo, item))]
            }))
        }
        v.append(l)
        return v
    }

    function contenidoPaquete(items) {
        const d = el('div', 'pq-contenido')
        const cab = el('div', 'pq-cab'); cab.append(el('span', 'pq-titulo', 'Incluye'), el('span', 'pq-fijo', 'Cantidades fijas'))
        d.append(cab)
        if (!items.length) { d.append(el('p', 'pq-vacio', 'Sin contenido definido: edítalo para indicar las cantidades.')); return d }
        const ul = el('ul', 'pq-lista')
        for (const i of items) { const li = el('li'); li.append(el('b', 'pq-cant', String(i.cantidad)), el('span', '', i.descripcion)); ul.append(li) }
        d.append(ul); return d
    }

    function eliminarEvento(tipo, item) {
        const T = TIPOS_EVENTO[tipo]
        confirmar({
            titulo: '¿Eliminar «' + item.nombre + '»?',
            texto: 'Si ya aparece en reservaciones no se borra: se desactiva y deja de ofrecerse en caja, para conservar el historial y el control de horarios.',
            textoBoton: 'Sí, eliminar',
            onOk: async () => {
                try {
                    const r = await api('DELETE', T.api + '/' + item.id)
                    aviso(r.archivado ? '«' + item.nombre + '» tiene reservaciones: se desactivó' : '«' + item.nombre + '» eliminado')
                    await cargar()
                } catch (e) { aviso(e.errores[0], true) }
            }
        })
    }

    function editorEvento(tipo, original) {
        const T = TIPOS_EVENTO[tipo]
        const e = original ? {...original, items: (original.items || []).map(i => ({...i})), precio: String(original[T.campo]), capacidad: String(original.capacidad || ''), deposito: String(original.deposito === undefined ? '' : original.deposito), descripcion: original.descripcion || '', personas: String(original.personas_max || '')} : {id: null, nombre: '', precio: '', capacidad: '', deposito: '', descripcion: '', personas: '', imagen: null, activo: true, items: []}
        const cuerpo = el('div', 'k-modal-cuerpo'); const form = el('div', 'a-form')
        const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')
        const campoE = (etiqueta, input) => { const d = el('div'); const l = el('label', 'k-etiqueta', etiqueta); input.id = 'ev-' + etiqueta.replace(/\W/g, ''); l.htmlFor = input.id; d.append(l, input); return d }
        const nombre = el('input', 'k-campo'); nombre.type = 'text'; nombre.maxLength = 80; nombre.value = e.nombre; nombre.addEventListener('input', () => { e.nombre = nombre.value })
        const precio = el('input', 'k-campo'); precio.type = 'number'; precio.min = '0'; precio.step = '0.50'; precio.inputMode = 'decimal'; precio.value = e.precio; precio.addEventListener('input', () => { e.precio = precio.value })
        const capacidad = el('input', 'k-campo'); capacidad.type = 'number'; capacidad.min = '1'; capacidad.inputMode = 'numeric'; capacidad.value = e.capacidad; capacidad.addEventListener('input', () => { e.capacidad = capacidad.value })

        const imgBloque = el('div', 'a-img'); let previa = fotoEvento(e.imagen, 'Vista previa')
        const archivo = el('input'); archivo.type = 'file'; archivo.accept = 'image/png,image/jpeg,image/webp'; archivo.hidden = true
        const botones = el('div', 'a-acciones')
        const pintarImagen = () => { const n = fotoEvento(e.imagen, 'Vista previa'); previa.replaceWith(n); previa = n }
        botones.append(boton('Subir imagen', 'a-btn', () => archivo.click()), boton('Quitar imagen', 'a-btn', () => { e.imagen = null; pintarImagen() }))
        archivo.addEventListener('change', async () => {
            const fl = archivo.files[0]; if (!fl) return
            if (fl.size > 3 * 1024 * 1024) { erroresEn(errores, ['La imagen pesa más de 3 MB']); return }
            try {
                const r = await fetch('/api/admin/imagenes?carpeta=eventos', {method: 'POST', headers: {'Content-Type': fl.type, 'X-Nombre': encodeURIComponent(fl.name)}, body: fl})
                const j = await r.json().catch(() => ({}))
                if (!r.ok) throw new Error((j.errores || ['No se pudo subir la imagen'])[0])
                e.imagen = j.imagen; pintarImagen(); erroresEn(errores, [])
            } catch (err) { erroresEn(errores, [err.message]) }
            archivo.value = ''
        })
        imgBloque.append(previa, botones, archivo)

        const deposito = el('input', 'k-campo'); deposito.type = 'number'; deposito.min = '0'; deposito.step = '0.50'; deposito.inputMode = 'decimal'; deposito.value = e.deposito; deposito.addEventListener('input', () => { e.deposito = deposito.value })
        const personas = el('input', 'k-campo'); personas.type = 'number'; personas.min = '1'; personas.inputMode = 'numeric'; personas.value = e.personas; personas.addEventListener('input', () => { e.personas = personas.value })
        const descr = el('textarea', 'k-campo'); descr.maxLength = 255; descr.value = e.descripcion; descr.addEventListener('input', () => { e.descripcion = descr.value })
        form.append(errores, campoE('Nombre', nombre))
        if (tipo === 'espacios') {
            const fila = el('div', 'a-fila2'); fila.append(campoE(T.etiquetaPrecio, precio), campoE('Capacidad (personas)', capacidad)); form.append(fila)
            const fila2 = el('div', 'a-fila2'); fila2.append(campoE('Depósito en garantía (MXN)', deposito)); form.append(fila2)
            form.append(el('p', 'a-ayuda', 'Se cobra aparte del servicio y se reembolsa al entregar el espacio sin daños, por la misma forma de pago. 0 = sin depósito.'))
        }
        else if (tipo === 'paquetes') {
            const fila = el('div', 'a-fila2'); fila.append(campoE(T.etiquetaPrecio, precio), campoE('Personas incluidas', personas)); form.append(fila, campoE('Descripción', descr))
            form.append(editorContenido(e, () => Number(e.personas) || 0, personas))
        }
        else {
            const fila = el('div', 'a-fila2'); fila.append(campoE(T.etiquetaPrecio, precio), campoE('Depósito en garantía (MXN)', deposito)); form.append(fila)
            form.append(el('p', 'a-ayuda', 'Se cobra aparte del servicio en cualquier renta y se reembolsa al devolverlo sin daños, por la misma forma de pago. 0 = sin depósito.'))
        }
        const bImg = el('div'); bImg.append(el('span', 'k-etiqueta', 'Imagen (se muestra en caja)'), imgBloque)
        const vis = el('div', 'k-casillas'); vis.append(casilla('Activo (se ofrece en caja)', '', e.activo, (on) => { e.activo = on }))
        if (tipo !== 'paquetes') form.append(bImg)
        form.append(vis); cuerpo.append(form)

        const guardar = boton('Guardar', 'k-btn k-btn-rojo', async () => {
            guardar.disabled = true
            try {
                const body = {nombre: e.nombre, [T.campo]: e.precio, imagen: e.imagen, activo: e.activo}
                if (tipo === 'espacios') body.capacidad = e.capacidad
                if (tipo === 'inflables' || tipo === 'espacios') body.deposito = e.deposito
                if (tipo === 'paquetes') { body.descripcion = e.descripcion; body.personas_max = e.personas; body.items = e.items.map(i => ({producto_id: i.producto_id || null, descripcion: i.descripcion, cantidad: Number(i.cantidad)})); delete body.imagen }
                await api(e.id ? 'PUT' : 'POST', e.id ? T.api + '/' + e.id : T.api, body)
                cerrarModal(); aviso(e.id ? 'Actualizado' : 'Creado'); await cargar()
            } catch (err) { erroresEn(errores, err.errores || ['No se pudo guardar']); guardar.disabled = false }
        })
        abrirModal({titulo: (e.id ? 'Editar ' : 'Nuevo ') + T.singular, sub: e.id ? e.nombre : '', cuerpo, chico: tipo !== 'paquetes', acciones: [boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal), guardar]})
        nombre.focus()
    }

    function editorContenido(e, personasDe, inputPersonas) {
        const caja = el('div', 'pq-editor')
        const cab = el('div', 'pq-editor-cab')
        const t = el('div'); t.append(el('span', 'k-etiqueta', 'Contenido del paquete'), el('p', 'a-ayuda', 'Indica la cantidad exacta de cada platillo o bebida. Es lo que verá el cliente en su ticket y lo que cocina preparará el día del evento: nunca es ilimitado.'))
        cab.append(t); caja.append(cab)
        const lista = el('div', 'pq-filas')
        const nota = el('div', 'pq-nota')
        const agregar = el('div', 'pq-agregar')
        const selector = el('select', 'k-campo'); selector.setAttribute('aria-label', 'Agregar platillo del menú')
        const libre = el('input', 'k-campo'); libre.type = 'text'; libre.maxLength = 80
        const bLibre = boton('Agregar', 'a-btn', () => {
            const txt = libre.value.trim(); if (txt.length < 2) { libre.focus(); return }
            e.items.push({producto_id: null, descripcion: txt, cantidad: personasDe() || 1}); libre.value = ''; pintar()
        })
        libre.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); bLibre.click() } })
        selector.addEventListener('change', () => {
            const p = A.productoPorId(Number(selector.value)); if (!p) return
            e.items.push({producto_id: p.id, descripcion: p.nombre, cantidad: personasDe() || 1}); pintar()
        })
        const filaLibre = el('div', 'pq-libre'); filaLibre.append(libre, bLibre)
        agregar.append(selector, filaLibre)
        function pintarSelector() {
            selector.replaceChildren()
            const o0 = el('option', '', 'Agregar platillo o bebida del menú…'); o0.value = ''; selector.append(o0)
            for (const c of A.datos.categorias) {
                const ops = A.datos.productos.filter(p => p.categoria_id === c.id && !e.items.some(x => x.producto_id === p.id))
                if (!ops.length) continue
                const g = el('optgroup'); g.label = c.nombre
                for (const p of ops) { const o = el('option', '', p.nombre); o.value = p.id; g.append(o) }
                selector.append(g)
            }
        }
        function pintarNota() {
            const n = personasDe()
            nota.replaceChildren()
            if (!e.items.length) { nota.append(el('span', '', 'Agrega al menos un concepto.')); nota.className = 'pq-nota warn'; return }
            const piezas = e.items.reduce((s, i) => s + (Number(i.cantidad) || 0), 0)
            nota.className = 'pq-nota'
            nota.append(el('strong', '', 'Cantidades fijas · ' + piezas + ' piezas en total'),
                el('span', '', n ? ' Para ' + n + ' personas. Lo que se pida de más se cobra aparte.' : ' Lo que se pida de más se cobra aparte.'))
        }
        function pintar() {
            lista.replaceChildren()
            e.items.forEach((x, idx) => {
                const fila = el('div', 'pq-fila')
                const cant = el('input', 'k-campo pq-num'); cant.type = 'number'; cant.min = '1'; cant.max = '5000'; cant.step = '1'; cant.inputMode = 'numeric'; cant.value = x.cantidad
                cant.setAttribute('aria-label', 'Cantidad de ' + x.descripcion)
                cant.addEventListener('input', () => { x.cantidad = cant.value; pintarNota() })
                const info = el('div', 'pq-info'); info.append(el('strong', '', x.descripcion), el('small', '', x.producto_id ? 'Del menú' : 'Concepto libre'))
                const igualar = boton('= personas', 'a-chip', () => { const n = personasDe(); if (n) { x.cantidad = n; cant.value = n; pintarNota() } }); igualar.title = 'Una pieza por persona'
                const borrar = boton('✕', 'a-borrar', () => { e.items.splice(idx, 1); pintar() }); borrar.setAttribute('aria-label', 'Quitar ' + x.descripcion)
                fila.append(cant, el('span', 'pq-x', '×'), info, igualar, borrar); lista.append(fila)
            })
            pintarSelector(); pintarNota()
        }
        inputPersonas.addEventListener('input', pintarNota)
        caja.append(lista, agregar, nota)
        pintar()
        return caja
    }

    A.vistas.eventos = vistaEventos
})()
