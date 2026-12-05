(() => {
    const {moneda, el, boton, api, aviso, cerrarModal} = window.UI
    const A = window.Admin
    const {MODOS, abrirModal, cargar, casilla, confirmar, erroresEn, foto} = A

    function vistaPlatillos() {
        const v = el('div')
        const cab = el('div', 'a-cab')
        const t = el('div'); t.append(el('h2', '', 'Platillos del menú'))
        cab.append(t, boton('Nuevo platillo', 'k-btn k-btn-rojo', () => editorProducto(null)))
        v.append(cab)

        const chips = el('div', 'a-chips')
        for (const [id, nombre] of [[0, 'Todos'], ...A.datos.categorias.map(c => [c.id, c.nombre])]) {
            chips.append(boton(nombre, 'a-chip' + (A.filtro === id ? ' activa' : ''), () => { A.filtro = id; A.render() }))
        }
        // Filtra las tarjetas sin redibujar (no se pierde el foco)
        const buscar = el('input', 'ad-campo ad-buscar'); buscar.type = 'search'; buscar.setAttribute('aria-label', 'Buscar platillo')
        buscar.addEventListener('input', () => {
            const q = buscar.value.trim().toLowerCase()
            for (const c of v.querySelectorAll('.tc')) c.hidden = !!q && !c.dataset.nombre.includes(q)
        })
        const barraP = el('div', 'ad-barra-lista'); barraP.append(chips, buscar)
        v.append(barraP)

        const lista = A.datos.productos.filter(p => !A.filtro || p.categoria_id === A.filtro)
        if (!lista.length) { v.append(el('p', 'a-vacio', 'No hay platillos en esta categoría.')); return v }
        const visibles = lista.filter(p => p.activo), ocultos = lista.filter(p => !p.activo)
        const l = el('div', 'tc-lista')
        l.append(window.UI.grupo('Visibles en el kiosco', visibles.length), ...(visibles.length ? visibles.map(tarjetaProducto) : [el('p', 'tc-vacio', 'Ningún platillo visible.')]))
        if (ocultos.length) l.append(window.UI.grupo('Ocultos', ocultos.length), ...ocultos.map(tarjetaProducto))
        v.append(l)
        return v
    }

    function tarjetaProducto(p) {
        const cat = A.datos.categorias.find(c => c.id === p.categoria_id)
        const base = p.ingredientes.filter(i => i.modo === 'base').length
        const extras = p.ingredientes.filter(i => i.modo === 'extra').length
        const card = window.UI.tarjeta({
            clave: 'prod' + p.id, titulo: p.nombre, tono: p.activo ? 'ok' : 'off',
            sub: (cat ? cat.nombre : 'Sin categoría') + ' · ' + base + ' base · ' + (p.ingredientes.length - base - extras) + ' removibles · ' + extras + ' extras',
            etiquetas: [p.activo ? ['Visible', 'ok'] : ['Oculto', 'off'], el('span', 'tc-etq monto', moneda.format(p.precio))],
            cuerpo: () => {
                const fila = el('div', 'tc-media'); const f = foto(p.imagen, p.nombre); f.classList.add('tc-foto-caja')
                fila.append(f, window.UI.datos([['Categoría', cat ? cat.nombre : 'Sin categoría'], ['Precio', moneda.format(p.precio)],
                    ['Ingredientes', p.ingredientes.map(i => i.nombre).join(', ') || '—'], ['Toppings', p.complementos.length || '—']]))
                return fila
            },
            rapida: () => boton('Editar', 'a-btn', () => editorProducto(p)),
                acciones: () => [boton(p.activo ? 'Ocultar' : 'Mostrar', 'a-btn', () => alternarVisible(p)), boton('Eliminar', 'a-btn peligro', () => eliminarProducto(p))]
        })
        card.dataset.nombre = p.nombre.toLowerCase()
        return card
    }

    async function alternarVisible(p) {
        const si = await window.Confirmar({
            titulo: p.activo ? '¿Ocultar «' + p.nombre + '» del kiosco?' : '¿Mostrar «' + p.nombre + '» en el kiosco?',
            sub: p.activo ? 'Los clientes dejarán de verlo al instante.' : 'Los clientes podrán pedirlo al instante.',
            aviso: p.activo ? 'Los combos que lo incluyen también se pausan mientras esté oculto.' : null,
            textoOk: p.activo ? 'Sí, ocultar' : 'Sí, mostrar', peligro: p.activo
        })
        if (!si) return
        try {
            await api('PATCH', '/api/admin/productos/' + p.id + '/activo', {activo: !p.activo})
            aviso(p.activo ? '«' + p.nombre + '» ya no aparece en el kiosco' : '«' + p.nombre + '» ahora aparece en el kiosco')
            await cargar()
        } catch (e) { aviso(e.errores[0], true) }
    }

    function eliminarProducto(p) {
        confirmar({
            titulo: '¿Eliminar «' + p.nombre + '»?',
            texto: 'Se borrarán también sus ingredientes. Si el platillo ya aparece en pedidos anteriores no se borra: se oculta del kiosco para conservar el historial.',
            textoBoton: 'Sí, eliminar',
            onOk: async () => {
                try {
                    const r = await api('DELETE', '/api/admin/productos/' + p.id)
                    aviso(r.archivado ? '«' + p.nombre + '» tiene pedidos: se ocultó del kiosco' : '«' + p.nombre + '» eliminado')
                    await cargar()
                } catch (e) { aviso(e.errores[0], true) }
            }
        })
    }

    function editorProducto(original) {
        const e = original
            ? {id: original.id, nombre: original.nombre, descripcion: original.descripcion, precio: String(original.precio), categoria_id: original.categoria_id, imagen: original.imagen, activo: original.activo,
               ingredientes: original.ingredientes.map(i => ({...i, precio: String(i.precio)})), complementos: new Set(original.complementos)}
            : {id: null, nombre: '', descripcion: '', precio: '', categoria_id: A.filtro || (A.datos.categorias[0] ? A.datos.categorias[0].id : 0), imagen: null, activo: true, ingredientes: [], complementos: new Set()}

        const cuerpo = el('div', 'k-modal-cuerpo')
        const form = el('div', 'a-form')
        const errores = el('div', 'a-errores'); errores.hidden = true
        errores.setAttribute('role', 'alert')

        const campo = (etiqueta, input) => { const d = el('div'); const l = el('label', 'k-etiqueta', etiqueta); input.id = 'f-' + etiqueta.replace(/\W/g, ''); l.htmlFor = input.id; d.append(l, input); return d }
        const nombre = el('input', 'k-campo'); nombre.type = 'text'; nombre.maxLength = 100; nombre.value = e.nombre
        nombre.addEventListener('input', () => { e.nombre = nombre.value })
        const precio = el('input', 'k-campo'); precio.type = 'number'; precio.min = '0'; precio.step = '0.50'; precio.inputMode = 'decimal'; precio.value = e.precio
        precio.addEventListener('input', () => { e.precio = precio.value })
        const categoria = el('select', 'k-campo')
        for (const c of A.datos.categorias) { const o = el('option', '', c.nombre); o.value = c.id; categoria.append(o) }
        categoria.value = e.categoria_id
        categoria.addEventListener('change', () => { e.categoria_id = Number(categoria.value) })
        const descripcion = el('textarea', 'k-campo'); descripcion.maxLength = 255; descripcion.value = e.descripcion
        descripcion.addEventListener('input', () => { e.descripcion = descripcion.value })

        const imgBloque = el('div', 'a-img')
        let previa = foto(e.imagen, 'Vista previa')
        const archivo = el('input'); archivo.type = 'file'; archivo.accept = 'image/png,image/jpeg,image/webp'; archivo.hidden = true
        const botones = el('div', 'a-acciones')
        const pintarImagen = () => { const n = foto(e.imagen, 'Vista previa'); previa.replaceWith(n); previa = n }
        botones.append(
            boton('Subir imagen', 'a-btn', () => archivo.click()),
            boton('Quitar imagen', 'a-btn', () => { e.imagen = null; pintarImagen() })
        )
        archivo.addEventListener('change', async () => {
            const f = archivo.files[0]
            if (!f) return
            if (f.size > 3 * 1024 * 1024) { erroresEn(errores, ['La imagen pesa más de 3 MB']); return }
            try {
                const r = await fetch('/api/admin/imagenes', {method: 'POST', headers: {'Content-Type': f.type, 'X-Nombre': encodeURIComponent(f.name)}, body: f})
                const j = await r.json().catch(() => ({}))
                if (!r.ok) throw new Error((j.errores || ['No se pudo subir la imagen'])[0])
                e.imagen = j.imagen; pintarImagen(); erroresEn(errores, [])
            } catch (err) { erroresEn(errores, [err.message]) }
            archivo.value = ''
        })
        imgBloque.append(previa, botones, archivo)

        const listaIng = el('div')
        const pintarIngredientes = () => {
            listaIng.replaceChildren()
            if (!e.ingredientes.length) listaIng.append(el('p', 'a-ayuda', 'Este platillo aún no tiene ingredientes configurados.'))
            e.ingredientes.forEach((ing, idx) => {
                const fila = el('div', 'a-ing')
                const n = el('input', 'k-campo'); n.type = 'text'; n.maxLength = 60; n.value = ing.nombre
                n.setAttribute('aria-label', 'Nombre del ingrediente')
                n.addEventListener('input', () => { ing.nombre = n.value })
                const modos = el('div', 'a-modos'); modos.setAttribute('role', 'group')
                for (const [valor, texto] of MODOS) {
                    const b = boton(texto, valor === ing.modo ? 'on' : '', () => { ing.modo = valor; if (valor !== 'extra') ing.precio = '0'; pintarIngredientes() })
                    b.dataset.modo = valor
                    b.setAttribute('aria-pressed', valor === ing.modo ? 'true' : 'false')
                    modos.append(b)
                }
                const p = el('input', 'k-campo'); p.type = 'number'; p.min = '0'; p.step = '0.50'; p.inputMode = 'decimal'; p.value = ing.modo === 'extra' ? ing.precio : ''; p.disabled = ing.modo !== 'extra'
                p.setAttribute('aria-label', 'Precio del extra')
                p.addEventListener('input', () => { ing.precio = p.value })
                const borrar = boton('✕', 'a-borrar', () => { e.ingredientes.splice(idx, 1); pintarIngredientes() })
                borrar.setAttribute('aria-label', 'Quitar ingrediente')
                fila.append(n, modos, p, borrar)
                listaIng.append(fila)
            })
        }
        pintarIngredientes()

        const secIng = el('section', 'a-seccion')
        secIng.append(el('h3', 'k-seccion', 'Ingredientes'))
        secIng.append(el('p', 'a-ayuda', 'Base: fijo, no se muestra al cliente · Removible: el cliente lo puede quitar · Extra: opcional con costo.'))
        secIng.append(listaIng, boton('Agregar ingrediente', 'a-btn', () => { e.ingredientes.push({id: null, nombre: '', modo: 'removible', precio: '0'}); pintarIngredientes() }))

        const secComp = el('section', 'a-seccion')
        secComp.append(el('h3', 'k-seccion', 'Toppings disponibles'))
        const activos = A.datos.complementos.filter(c => c.activo || e.complementos.has(c.id))
        if (!activos.length) secComp.append(el('p', 'a-ayuda', 'Aún no hay toppings. Créalos en la pestaña «Toppings».'))
        else {
            secComp.append(el('p', 'a-ayuda', 'Selecciona los que se ofrecerán con este platillo.'))
            const rejilla = el('div', 'k-casillas')
            for (const c of activos) rejilla.append(casilla(c.nombre + (c.activo ? '' : ' (desactivado)'), moneda.format(c.precio), e.complementos.has(c.id), (on) => { if (on) e.complementos.add(c.id); else e.complementos.delete(c.id) }))
            secComp.append(rejilla)
        }

        form.append(errores, campo('Nombre del platillo', nombre))
        const fila2 = el('div', 'a-fila2'); fila2.append(campo('Categoría', categoria), campo('Precio (MXN)', precio))
        form.append(fila2, campo('Descripción', descripcion))
        const bImg = el('div'); bImg.append(el('span', 'k-etiqueta', 'Imagen'), imgBloque)
        const vis = el('div', 'k-casillas'); vis.append(casilla('Visible en el kiosco', '', e.activo, (on) => { e.activo = on }))
        form.append(bImg, vis, secIng, secComp)
        cuerpo.append(form)

        const guardar = boton('Guardar platillo', 'k-btn k-btn-rojo', async () => {
            guardar.disabled = true
            try {
                const body = {nombre: e.nombre, descripcion: e.descripcion, precio: e.precio, categoria_id: e.categoria_id, imagen: e.imagen, activo: e.activo,
                    ingredientes: e.ingredientes.map(i => ({id: i.id, nombre: i.nombre, modo: i.modo, precio: i.modo === 'extra' ? i.precio : 0})),
                    complementos: [...e.complementos]}
                await api(e.id ? 'PUT' : 'POST', e.id ? '/api/admin/productos/' + e.id : '/api/admin/productos', body)
                cerrarModal()
                aviso(e.id ? 'Platillo actualizado' : 'Platillo creado')
                await cargar()
            } catch (err) {
                erroresEn(errores, err.errores || ['No se pudo guardar'])
                guardar.disabled = false
            }
        })
        abrirModal({titulo: e.id ? 'Editar platillo' : 'Nuevo platillo', sub: e.id ? e.nombre : 'Completa los A.datos y configura sus ingredientes', cuerpo,
            acciones: [boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal), guardar]})
        nombre.focus()
    }

    const cuentaPlatillos = (catId) => A.datos.productos.filter(p => p.categoria_id === catId).length

    function vistaCategorias() {
        const v = el('div')
        const cab = el('div', 'a-cab')
        const t = el('div'); t.append(el('h2', '', 'Categorías del menú'), el('p', '', 'El orden define las pestañas del kiosco.'))
        cab.append(t, boton('Nueva categoría', 'k-btn k-btn-rojo', () => editorCategoria(null)))
        v.append(cab)
        if (!A.datos.categorias.length) { v.append(el('p', 'a-vacio', 'Aún no hay categorías. Crea la primera para poder agregar platillos.')); return v }
        const l = el('div', 'tc-lista')
        A.datos.categorias.forEach((c, idx) => {
            const n = cuentaPlatillos(c.id), visibles = A.datos.productos.filter(p => p.categoria_id === c.id && p.activo).length
            l.append(window.UI.tarjeta({
                clave: 'cat' + c.id, id: String(idx + 1), titulo: c.nombre, tono: n ? 'ok' : '',
                sub: n + (n === 1 ? ' platillo' : ' platillos') + ' · ' + visibles + ' visibles',
                etiquetas: [n ? null : ['Vacía', '']],
                cuerpo: () => el('p', 'tc-sub', 'Pestaña ' + (idx + 1) + ' del kiosco. Usa las flechas para cambiar su posición.'),
                rapida: () => boton('Editar', 'a-btn', () => editorCategoria(c)),
                acciones: () => {
                    const sube = boton('Subir', 'a-btn', () => moverCategoria(c, 'arriba')); sube.disabled = idx === 0
                    const baja = boton('Bajar', 'a-btn', () => moverCategoria(c, 'abajo')); baja.disabled = idx === A.datos.categorias.length - 1
                    return [sube, baja, boton('Ver platillos', 'a-btn', () => { A.filtro = c.id; location.hash = 'platillos' }), boton('Eliminar', 'a-btn peligro', () => eliminarCategoria(c))]
                }
            }))
        })
        v.append(l)
        return v
    }

    async function moverCategoria(c, direccion) {
        try { await api('PATCH', '/api/admin/categorias/' + c.id + '/mover', {direccion}); await cargar() }
        catch (e) { aviso(e.errores[0], true) }
    }

    function eliminarCategoria(c) {
        const n = cuentaPlatillos(c.id)
        if (n > 0) {
            abrirModal({
                titulo: 'No se puede eliminar «' + c.nombre + '»', chico: true,
                cuerpo: el('div', 'k-modal-cuerpo', 'Tiene ' + n + (n === 1 ? ' platillo' : ' platillos') + '. Muévelos a otra categoría o elimínalos, y después podrás borrar esta categoría.'),
                acciones: [
                    boton('Entendido', 'k-btn k-btn-fantasma', cerrarModal),
                    boton('Ver sus platillos', 'k-btn k-btn-rojo', () => { cerrarModal(); A.filtro = c.id; location.hash = 'platillos' })
                ]
            })
            return
        }
        confirmar({
            titulo: '¿Eliminar la categoría «' + c.nombre + '»?',
            texto: 'Está vacía, así que se borra por completo y deja de aparecer en el kiosco.',
            textoBoton: 'Sí, eliminar',
            onOk: async () => {
                try { await api('DELETE', '/api/admin/categorias/' + c.id); aviso('Categoría «' + c.nombre + '» eliminada'); await cargar() }
                catch (e) { aviso(e.errores[0], true) }
            }
        })
    }

    function editorCategoria(original) {
        const e = original ? {id: original.id, nombre: original.nombre} : {id: null, nombre: ''}
        const cuerpo = el('div', 'k-modal-cuerpo'); const form = el('div', 'a-form')
        const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')
        const nombre = el('input', 'k-campo'); nombre.type = 'text'; nombre.maxLength = 60; nombre.value = e.nombre; nombre.id = 'cat-nombre'
        nombre.addEventListener('input', () => { e.nombre = nombre.value })
        const l = el('label', 'k-etiqueta', 'Nombre de la categoría'); l.htmlFor = 'cat-nombre'
        const d = el('div'); d.append(l, nombre)
        form.append(errores, d)
        if (!e.id) form.append(el('p', 'a-ayuda', 'Se agrega al final de la lista.'))
        cuerpo.append(form)
        const guardar = boton('Guardar', 'k-btn k-btn-rojo', async () => {
            guardar.disabled = true
            try {
                await api(e.id ? 'PUT' : 'POST', e.id ? '/api/admin/categorias/' + e.id : '/api/admin/categorias', {nombre: e.nombre})
                cerrarModal(); aviso(e.id ? 'Categoría actualizada' : 'Categoría creada'); await cargar()
            } catch (err) { erroresEn(errores, err.errores || ['No se pudo guardar']); guardar.disabled = false }
        })
        abrirModal({titulo: e.id ? 'Editar categoría' : 'Nueva categoría', chico: true, cuerpo, acciones: [boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal), guardar]})
        nombre.focus()
    }

    function vistaComplementos() {
        const v = el('div')
        const cab = el('div', 'a-cab')
        const t = el('div'); t.append(el('h2', '', 'Toppings'), el('p', '', 'Se asignan a cada platillo desde su edición.'))
        cab.append(t, boton('Nuevo topping', 'k-btn k-btn-rojo', () => editorComplemento(null)))
        v.append(cab)
        const items = A.datos.complementos
        if (!items.length) { v.append(el('p', 'a-vacio', 'Aún no hay toppings.')); return v }
        const l = el('div', 'tc-lista')
        for (const c of [...items].sort((a, b) => b.activo - a.activo)) {
            const usos = A.datos.productos.filter(p => p.complementos.includes(c.id))
            l.append(window.UI.tarjeta({
                clave: 'top' + c.id, titulo: c.nombre, tono: c.activo ? 'ok' : 'off', sub: usos.length + (usos.length === 1 ? ' platillo' : ' platillos'),
                etiquetas: [c.activo ? ['Activo', 'ok'] : ['Desactivado', 'off'], el('span', 'tc-etq monto', moneda.format(c.precio))],
                cuerpo: () => window.UI.datos([['Precio', moneda.format(c.precio)], ['Se ofrece en', usos.map(p => p.nombre).join(', ') || 'Ningún platillo']]),
                rapida: () => boton('Editar', 'a-btn', () => editorComplemento(c)),
                acciones: () => [boton('Eliminar', 'a-btn peligro', () => eliminarComplemento(c))]
            }))
        }
        v.append(l)
        return v
    }

    function eliminarComplemento(c) {
        confirmar({
            titulo: '¿Eliminar «' + c.nombre + '»?',
            texto: 'Dejará de ofrecerse en todos los platillos. Los pedidos anteriores conservan su registro.',
            textoBoton: 'Sí, eliminar',
            onOk: async () => {
                try { await api('DELETE', '/api/admin/complementos/' + c.id); aviso('«' + c.nombre + '» eliminado'); await cargar() }
                catch (e) { aviso(e.errores[0], true) }
            }
        })
    }

    function editorComplemento(original) {
        const e = original ? {...original, precio: String(original.precio)} : {id: null, nombre: '', tipo: 'topping', precio: '', activo: true}
        const cuerpo = el('div', 'k-modal-cuerpo'); const form = el('div', 'a-form')
        const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')
        const nombre = el('input', 'k-campo'); nombre.type = 'text'; nombre.maxLength = 60; nombre.value = e.nombre; nombre.id = 'c-nombre'
        nombre.addEventListener('input', () => { e.nombre = nombre.value })
        const precio = el('input', 'k-campo'); precio.type = 'number'; precio.min = '0'; precio.step = '0.50'; precio.inputMode = 'decimal'; precio.value = e.precio; precio.id = 'c-precio'
        precio.addEventListener('input', () => { e.precio = precio.value })
        const l1 = el('label', 'k-etiqueta', 'Nombre'); l1.htmlFor = 'c-nombre'
        const l2 = el('label', 'k-etiqueta', 'Precio (MXN)'); l2.htmlFor = 'c-precio'
        const d1 = el('div'); d1.append(l1, nombre)
        const d3 = el('div'); d3.append(l2, precio)
        const act = el('div', 'k-casillas'); act.append(casilla('Activo (se puede elegir en el kiosco)', '', e.activo, (on) => { e.activo = on }))
        form.append(errores, d1, d3, act); cuerpo.append(form)
        const guardar = boton('Guardar', 'k-btn k-btn-rojo', async () => {
            guardar.disabled = true
            try {
                await api(e.id ? 'PUT' : 'POST', e.id ? '/api/admin/complementos/' + e.id : '/api/admin/complementos', {nombre: e.nombre, tipo: 'topping', precio: e.precio, activo: e.activo})
                cerrarModal(); aviso(e.id ? 'Actualizado' : 'Creado'); await cargar()
            } catch (err) { erroresEn(errores, err.errores || ['No se pudo guardar']); guardar.disabled = false }
        })
        abrirModal({titulo: e.id ? 'Editar topping' : 'Nuevo topping', chico: true, cuerpo, acciones: [boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal), guardar]})
        nombre.focus()
    }

    Object.assign(A.vistas, {platillos: vistaPlatillos, categorias: vistaCategorias, complementos: vistaComplementos})
})()
