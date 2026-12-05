(() => {
    const {moneda, el, boton, api, aviso, cerrarModal} = window.UI
    const A = window.Admin
    const {abrirModal, campoCon, cargar, casilla, confirmar, erroresEn, fechaCorta, fechaLarga, foto, subirImagen, sumarDias} = A

    const productoPorId = (id) => A.datos.productos.find(p => p.id === id)
    const regularDe = (lista) => lista.reduce((s, x) => { const p = productoPorId(x.producto_id); return s + (p ? Math.round(p.precio * 100) * x.cantidad : 0) }, 0)
    function estadoCombo(c) {
        if (!c.activo) return ['Desactivado', 'off', 'No se muestra en el kiosco']
        if (A.datos.hoy < c.inicio) return ['Programado', 'oro', 'Empieza el ' + fechaCorta(c.inicio)]
        if (A.datos.hoy > c.fin) return ['Vencido', 'off', 'Terminó el ' + fechaCorta(c.fin)]
        if (c.productos.some(x => { const p = productoPorId(x.producto_id); return !p || !p.activo })) return ['Pausado', 'off', 'Incluye un platillo oculto: no se ofrece hasta que vuelva a estar visible']
        const dias = Math.round((Date.parse(c.fin) - Date.parse(A.datos.hoy)) / 86400000)
        return ['Vigente', 'ok', dias === 0 ? 'Último día hoy' : 'Quedan ' + (dias + 1) + ' días']
    }

    function vistaCombos() {
        const v = el('div')
        const cab = el('div', 'a-cab')
        const t = el('div'); t.append(el('h2', '', 'Combos y promociones'), el('p', '', 'Se muestran en el kiosco solo dentro de su vigencia.'))
        cab.append(t, boton('Nuevo combo', 'k-btn k-btn-rojo', () => editorCombo(null)))
        v.append(cab)
        if (!A.datos.combos.length) { v.append(el('p', 'a-vacio', 'Aún no hay combos. Crea el primero para que aparezca en la pestaña «Combos y promos» del kiosco.')); return v }
        const ORDEN = {Vigente: 0, Programado: 1, Pausado: 2, Vencido: 3, Desactivado: 4}
        const TONO = {ok: 'ok', oro: 'proceso', off: 'off'}
        const lista = [...A.datos.combos].sort((a, b) => ORDEN[estadoCombo(a)[0]] - ORDEN[estadoCombo(b)[0]] || a.fin.localeCompare(b.fin))
        const l = el('div', 'tc-lista')
        let grupoActual = ''
        for (const c of lista) {
            const [txt, clase, nota] = estadoCombo(c)
            const g = txt === 'Vigente' ? 'En el kiosco' : txt === 'Programado' ? 'Programados' : 'Fuera del kiosco'
            if (g !== grupoActual) { grupoActual = g; l.append(window.UI.grupo(g, lista.filter(x => { const t = estadoCombo(x)[0]; return (t === 'Vigente' ? 'En el kiosco' : t === 'Programado' ? 'Programados' : 'Fuera del kiosco') === g }).length)) }
            const dias = Math.round((Date.parse(c.fin) - Date.parse(A.datos.hoy)) / 86400000)
            const regular = regularDe(c.productos), combo = Math.round(c.precio * 100)
            l.append(window.UI.tarjeta({
                clave: 'combo' + c.id, titulo: c.nombre, tono: TONO[clase],
                sub: fechaLarga(c.inicio) + ' – ' + fechaLarga(c.fin) + (txt !== 'Vigente' || dias <= 7 ? ' · ' + nota : ''),
                etiquetas: [[txt, TONO[clase]], el('span', 'tc-etq monto', moneda.format(c.precio))],
                cuerpo: () => {
                    const incluye = el('ul', 'tc-items')
                    for (const x of c.productos) { const p = productoPorId(x.producto_id); const li = el('li'); li.append(el('span', 'tc-cant', x.cantidad + '×'), el('span', '', (p ? p.nombre : 'Platillo eliminado') + (p && !p.activo ? ' (oculto)' : ''))); incluye.append(li) }
                    const fila = el('div', 'tc-media'); const f = foto(c.imagen, c.nombre); f.classList.add('tc-foto-caja')
                    fila.append(f, window.UI.datos([['Vigencia', fechaLarga(c.inicio) + ' – ' + fechaLarga(c.fin)], ['Estado', nota], ['Precio regular', moneda.format(regular / 100)],
                        ['Precio del combo', moneda.format(c.precio)], ['Ahorro', regular > combo ? moneda.format((regular - combo) / 100) : '—']]))
                    return [fila, incluye]
                },
                rapida: () => boton('Editar', 'a-btn', () => editorCombo(c)),
                acciones: () => [boton('Eliminar', 'a-btn peligro', () => eliminarCombo(c))]
            }))
        }
        v.append(l)
        return v
    }

    function eliminarCombo(c) {
        confirmar({
            titulo: '¿Eliminar «' + c.nombre + '»?',
            texto: 'Deja de ofrecerse en el kiosco de inmediato. Si ya se vendió, no se borra: se desactiva para conservar el historial de pedidos.',
            textoBoton: 'Sí, eliminar',
            onOk: async () => {
                try { const r = await api('DELETE', '/api/admin/combos/' + c.id); aviso(r.archivado ? '«' + c.nombre + '» ya tiene ventas: se desactivó' : '«' + c.nombre + '» eliminado'); await cargar() }
                catch (e) { aviso(e.errores[0], true) }
            }
        })
    }

    function editorCombo(original) {
        const e = original
            ? {id: original.id, nombre: original.nombre, descripcion: original.descripcion, precio: String(original.precio), imagen: original.imagen, inicio: original.inicio, fin: original.fin, activo: original.activo, productos: original.productos.map(x => ({...x}))}
            : {id: null, nombre: '', descripcion: '', precio: '', imagen: null, inicio: A.datos.hoy, fin: sumarDias(A.datos.hoy, 29), activo: true, productos: []}
        const cuerpo = el('div', 'k-modal-cuerpo'); const form = el('div', 'a-form')
        const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')

        const nombre = el('input', 'k-campo'); nombre.type = 'text'; nombre.maxLength = 100; nombre.value = e.nombre
        nombre.addEventListener('input', () => { e.nombre = nombre.value })
        const descripcion = el('textarea', 'k-campo'); descripcion.maxLength = 255; descripcion.value = e.descripcion
        descripcion.addEventListener('input', () => { e.descripcion = descripcion.value })
        const precio = el('input', 'k-campo'); precio.type = 'number'; precio.min = '0'; precio.step = '0.50'; precio.inputMode = 'decimal'; precio.value = e.precio
        precio.addEventListener('input', () => { e.precio = precio.value; pintarResumen() })

        const imgBloque = el('div', 'a-img'); let previa = foto(e.imagen, 'Vista previa')
        const archivo = el('input'); archivo.type = 'file'; archivo.accept = 'image/png,image/jpeg,image/webp'; archivo.hidden = true
        const pintarImagen = () => { const n = foto(e.imagen, 'Vista previa'); previa.replaceWith(n); previa = n }
        const bts = el('div', 'a-acciones'); bts.append(boton('Subir imagen', 'a-btn', () => archivo.click()), boton('Quitar imagen', 'a-btn', () => { e.imagen = null; pintarImagen() }))
        archivo.addEventListener('change', async () => {
            const f = archivo.files[0]; if (!f) return
            try { e.imagen = await subirImagen(f); pintarImagen(); erroresEn(errores, []) } catch (err) { erroresEn(errores, [err.message]) }
            archivo.value = ''
        })
        imgBloque.append(previa, bts, archivo)

        const ini = el('input', 'k-campo'); ini.type = 'date'; ini.value = e.inicio
        const fin = el('input', 'k-campo'); fin.type = 'date'; fin.value = e.fin; fin.min = e.inicio
        ini.addEventListener('input', () => { e.inicio = ini.value; fin.min = ini.value; pintarVigencia() })
        fin.addEventListener('input', () => { e.fin = fin.value; pintarVigencia() })
        const atajos = el('div', 'a-chips a-chips-chicos')
        for (const [txt, dias] of [['1 semana', 6], ['2 semanas', 13], ['1 mes', 29], ['3 meses', 89]]) {
            atajos.append(boton(txt, 'a-chip', () => { e.inicio = e.inicio || A.datos.hoy; ini.value = e.inicio; e.fin = sumarDias(e.inicio, dias); fin.value = e.fin; fin.min = e.inicio; pintarVigencia() }))
        }
        const notaVig = el('p', 'a-ayuda')
        const pintarVigencia = () => {
            if (!e.inicio || !e.fin) { notaVig.textContent = 'Elige las dos fechas.'; return }
            if (e.fin < e.inicio) { notaVig.textContent = 'La fecha de fin es anterior a la de inicio.'; return }
            const dias = Math.round((Date.parse(e.fin) - Date.parse(e.inicio)) / 86400000) + 1
            notaVig.textContent = (A.datos.hoy < e.inicio ? 'Programado: aparecerá en el kiosco a partir del ' + fechaCorta(e.inicio) + '.' : A.datos.hoy > e.fin ? 'Con estas fechas el combo ya está vencido.' : 'Vigente hoy en el kiosco.') + ' Dura ' + dias + (dias === 1 ? ' día' : ' días') + ' (fechas incluidas).'
        }
        pintarVigencia()

        const listaProd = el('div', 'a-combo-lista')
        const selector = el('select', 'k-campo'); selector.setAttribute('aria-label', 'Agregar platillo al combo')
        const resumen = el('div', 'a-combo-resumen')
        function pintarSelector() {
            selector.replaceChildren()
            const o0 = el('option', '', 'Elige un platillo para agregar…'); o0.value = ''; selector.append(o0)
            for (const c of A.datos.categorias) {
                const opciones = A.datos.productos.filter(p => p.categoria_id === c.id && !e.productos.some(x => x.producto_id === p.id))
                if (!opciones.length) continue
                const g = el('optgroup'); g.label = c.nombre
                for (const p of opciones) { const o = el('option', '', p.nombre + ' · ' + moneda.format(p.precio) + (p.activo ? '' : ' (oculto)')); o.value = p.id; g.append(o) }
                selector.append(g)
            }
        }
        function pintarProductos() {
            listaProd.replaceChildren()
            if (!e.productos.length) listaProd.append(el('p', 'a-ayuda', 'Aún no agregas platillos. Un combo necesita al menos 2 piezas.'))
            e.productos.forEach((x, idx) => {
                const p = productoPorId(x.producto_id)
                const fila = el('div', 'a-combo-fila')
                const info = el('div'); info.append(el('strong', '', p ? p.nombre : 'Platillo eliminado'), el('small', '', p ? moneda.format(p.precio) + ' c/u' + (p.activo ? '' : ' · oculto en el kiosco') : ''))
                const qty = el('div', 'k-qty')
                const menos = boton('−', 'k-mini', () => { if (x.cantidad > 1) { x.cantidad--; pintarProductos() } }); menos.setAttribute('aria-label', 'Una pieza menos')
                const mas = boton('+', 'k-mini', () => { if (x.cantidad < 10) { x.cantidad++; pintarProductos() } }); mas.setAttribute('aria-label', 'Una pieza más')
                qty.append(menos, el('span', 'k-cant', String(x.cantidad)), mas)
                const borrar = boton('✕', 'a-borrar', () => { e.productos.splice(idx, 1); pintarProductos() }); borrar.setAttribute('aria-label', 'Quitar del combo')
                fila.append(info, qty, borrar); listaProd.append(fila)
            })
            pintarSelector(); pintarResumen()
        }
        function pintarResumen() {
            const regular = regularDe(e.productos), combo = Math.round(Number(e.precio || 0) * 100)
            resumen.replaceChildren()
            const fila = (txt, valor, clase) => { const d = el('div', 'v-linea' + (clase ? ' ' + clase : '')); d.append(el('span', '', txt), el('span', '', valor)); return d }
            resumen.append(fila('Precio normal (por separado)', moneda.format(regular / 100)), fila('Precio del combo', combo ? moneda.format(combo / 100) : '—'))
            if (combo && regular) {
                const ahorro = regular - combo
                resumen.append(ahorro > 0 ? fila('El cliente ahorra', moneda.format(ahorro / 100) + ' (' + Math.round(ahorro * 100 / regular) + '%)', 'ok') : fila('El combo no es más barato que por separado', '', 'mal'))
            }
        }
        selector.addEventListener('change', () => { const id = Number(selector.value); if (id) { e.productos.push({producto_id: id, cantidad: 1}); pintarProductos() } })
        pintarProductos()

        const fila1 = el('div', 'a-fila2'); fila1.append(campoCon('Nombre del combo', nombre, 'cb'), campoCon('Precio del combo (MXN)', precio, 'cb'))
        const fila2 = el('div', 'a-fila2'); fila2.append(campoCon('Vigente desde', ini, 'cb'), campoCon('Vigente hasta (inclusive)', fin, 'cb'))
        const secVig = el('section', 'a-seccion'); secVig.append(el('h3', 'k-seccion', 'Vigencia'), fila2, atajos, notaVig)
        const secProd = el('section', 'a-seccion'); secProd.append(el('h3', 'k-seccion', 'Platillos que incluye'), el('p', 'a-ayuda', 'Si un platillo se oculta, el combo se pausa automáticamente.'), listaProd, selector, resumen)
        const bImg = el('div'); bImg.append(el('span', 'k-etiqueta', 'Imagen'), imgBloque)
        const vis = el('div', 'k-casillas'); vis.append(casilla('Activo (se ofrece en el kiosco durante su vigencia)', '', e.activo, (on) => { e.activo = on }))
        form.append(errores, fila1, campoCon('Descripción', descripcion, 'cb'), bImg, vis, secVig, secProd)
        cuerpo.append(form)

        const guardar = boton('Guardar combo', 'k-btn k-btn-rojo', async () => {
            guardar.disabled = true
            try {
                await api(e.id ? 'PUT' : 'POST', e.id ? '/api/admin/combos/' + e.id : '/api/admin/combos', {nombre: e.nombre, descripcion: e.descripcion, precio: e.precio, imagen: e.imagen, inicio: e.inicio, fin: e.fin, activo: e.activo, productos: e.productos})
                cerrarModal(); aviso(e.id ? 'Combo actualizado' : 'Combo creado'); await cargar()
            } catch (err) { erroresEn(errores, err.errores || ['No se pudo guardar']); guardar.disabled = false }
        })
        abrirModal({titulo: e.id ? 'Editar combo' : 'Nuevo combo', sub: e.id ? e.nombre : 'Agrupa platillos con un precio especial y fechas de vigencia', cuerpo, acciones: [boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal), guardar]})
        nombre.focus()
    }

    Object.assign(A, {estadoCombo, productoPorId})
    A.vistas.combos = vistaCombos
})()
