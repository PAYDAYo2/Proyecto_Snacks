(() => {
    const {$, moneda, el, boton, centavos, dinero} = window.UI
    const SEGUNDOS_REINICIO = 20
    const MESA_MAX = 20 // mismo limite que valida el servidor (pedidoController)

    let menu = []
    let categoriaActiva = null
    // clave de linea -> {producto, cantidad, extras, sin, complementos}; un producto con distinta personalizacion es otra linea
    const carrito = new Map()
    let temporizador = null

    const unitarioCent = (item) => centavos(item.producto.precio) + [...item.extras, ...item.complementos].reduce((s, e) => s + centavos(e.precio), 0)
    const ids = (lista) => lista.map(x => x.id).sort((a, b) => a - b).join('.')
    const clave = (p, extras, sin, complementos) => p.combo ? 'combo|' + p.id : [p.id, ids(extras), ids(sin), ids(complementos)].join('|')

    function abrirCarrito() {
        $('carrito').classList.add('abierto')
        $('carrito-fondo').hidden = false
        $('btn-carrito').hidden = true
        $('btn-carrito').setAttribute('aria-expanded', 'true')
    }
    function cerrarCarrito() {
        $('carrito').classList.remove('abierto')
        $('carrito-fondo').hidden = true
        $('btn-carrito').hidden = false
        $('btn-carrito').setAttribute('aria-expanded', 'false')
    }

    function mostrar(id) {
        for (const p of ['pantalla-bienvenida', 'pantalla-menu', 'pantalla-confirmacion']) $(p).hidden = (p !== id)
        window.scrollTo(0, 0)
    }

    async function cargarMenu() {
        $('estado-menu').hidden = false
        $('estado-menu').textContent = 'Cargando menú…'
        try {
            const r = await fetch('/api/menu')
            if (!r.ok) throw new Error()
            menu = await r.json()
            if (menu.length === 0) {
                $('estado-menu').textContent = 'El menú no está disponible por ahora.'
                return
            }
            $('estado-menu').hidden = true
            categoriaActiva = menu[0].id
            menuVersion = versionPendiente
            renderTabs()
            renderProductos()
        } catch (e) {
            $('estado-menu').textContent = ''
            const msg = el('p', 'k-msg-error', 'No se pudo cargar el menú.')
            $('estado-menu').append(msg, boton('Reintentar', 'k-btn k-btn-fantasma', cargarMenu))
        }
    }

    function renderTabs() {
        const cont = $('tabs-categorias')
        cont.replaceChildren()
        for (const c of menu) {
            const b = el('button', 'k-cat' + (c.id === categoriaActiva ? ' activa' : '') + (c.esCombos ? ' combos' : ''))
            b.type = 'button'
            if (c.id === categoriaActiva) b.setAttribute('aria-current', 'true')
            const muestra = c.productos.find(p => p.imagen) || c.productos[0]
            const mini = el('span', 'k-cat-img'); mini.append(visual(muestra, 'k-cat-foto'))
            const tx = el('span', 'k-cat-txt'); tx.append(el('strong', '', c.nombre), el('small', '', c.productos.length + (c.productos.length === 1 ? ' opción' : ' opciones')))
            b.append(mini, tx)
            b.addEventListener('click', () => {
                categoriaActiva = c.id; renderTabs(); renderProductos()
                const cat = document.querySelector('.k-catalogo'); if (cat) cat.scrollTo({top: 0, behavior: 'smooth'})
                window.scrollTo({top: 0, behavior: 'smooth'})
            })
            cont.append(b)
        }
    }

    const SIN_IMAGEN = '/img/sin-imagen.svg'
    function visual(p, clase = 'k-img') {
        const img = el('img', clase)
        img.alt = p.nombre
        img.loading = 'lazy'
        img.src = p.imagen ? '/img/productos/' + encodeURIComponent(p.imagen) : SIN_IMAGEN
        img.addEventListener('error', () => {
            if (!img.src.endsWith(SIN_IMAGEN)) img.src = SIN_IMAGEN
        })
        return img
    }

    function foto(p) {
        const f = el('div', 'k-foto')
        f.append(visual(p))
        return f
    }

    const fechaCorta = (f) => window.UI.fecha(f, {day: 'numeric', month: 'long'})

    function tarjetaCombo(p) {
        const card = el('article', 'k-producto k-combo')
        const f = foto(p)
        f.append(el('span', 'k-cinta', 'Combo'))
        const cuerpo = el('div', 'k-producto-cuerpo')
        cuerpo.append(el('h3', 'k-nombre', p.nombre))
        const ul = el('ul', 'k-incluye')
        for (const x of p.incluye) ul.append(el('li', '', x.cantidad + ' × ' + x.nombre))
        cuerpo.append(ul)
        const ahorro = centavos(p.precio_regular) - centavos(p.precio)
        if (ahorro > 0) {
            const linea = el('div', 'k-precio-linea')
            linea.append(el('span', 'k-precio-antes', moneda.format(p.precio_regular)), el('span', 'k-ahorro', 'Ahorras ' + dinero(ahorro)))
            cuerpo.append(linea)
        }
        cuerpo.append(el('p', 'k-vigencia', 'Válido hasta el ' + fechaCorta(p.vence)))
        const pie = el('div', 'k-pie-prod')
        pie.append(el('div', 'k-precio', moneda.format(p.precio)), boton('Agregar', 'k-btn k-btn-rojo k-agregar', () => tocarProducto(p)))
        cuerpo.append(pie)
        card.append(f, cuerpo)
        tocable(card, p)
        return card
    }

    function tocable(card, p) {
        card.classList.add('tocable')
        card.addEventListener('click', (e) => { if (!e.target.closest('button')) tocarProducto(p) })
    }

    function renderProductos() {
        const cont = $('grid-productos')
        cont.replaceChildren()
        const cat = menu.find(c => c.id === categoriaActiva)
        if (!cat) return
        $('cat-titulo').textContent = cat.nombre
        $('cat-sub').textContent = cat.esCombos ? 'Precio especial por tiempo limitado' : cat.productos.length + (cat.productos.length === 1 ? ' opción' : ' opciones')
        for (const p of cat.productos) {
            if (p.combo) { cont.append(tarjetaCombo(p)); continue }
            const card = el('article', 'k-producto')
            const pie = el('div', 'k-pie-prod')
            pie.append(
                el('div', 'k-precio', moneda.format(p.precio)),
                boton('Agregar', 'k-btn k-btn-rojo k-agregar', () => tocarProducto(p))
            )
            const cuerpo = el('div', 'k-producto-cuerpo')
            cuerpo.append(el('h3', 'k-nombre', p.nombre), el('p', 'k-desc', p.descripcion || ''), pie)
            const f = foto(p)
            if (esPersonalizable(p)) f.append(el('span', 'k-etq-personaliza', 'Personalizable'))
            card.append(f, cuerpo)
            tocable(card, p)
            cont.append(card)
        }
    }

    function tocarProducto(p) {
        if (p.combo) agregar(p)
        else if (esPersonalizable(p)) abrirAsistente(p)
        else agregar(p)
    }

    const toppingsDe = (p) => (p.complementos || []).filter(c => c.tipo === 'topping')

    function esPersonalizable(p) {
        return (p.ingredientes || []).some(i => i.modo !== 'base') || toppingsDe(p).length > 0
    }

    function agregar(producto, extras = [], sin = [], complementos = []) {
        const k = clave(producto, extras, sin, complementos)
        const item = carrito.get(k)
        if (item) item.cantidad = Math.min(20, item.cantidad + 1)
        else carrito.set(k, {producto, cantidad: 1, extras, sin, complementos})
        renderCarrito()
    }

    function cambiarCantidad(k, delta) {
        const item = carrito.get(k)
        if (!item) return
        item.cantidad += delta
        if (item.cantidad <= 0) carrito.delete(k)
        else if (item.cantidad > 20) item.cantidad = 20
        renderCarrito()
    }

    function renderCarrito() {
        const cont = $('carrito-items')
        cont.replaceChildren()
        let total = 0
        let piezas = 0

        if (carrito.size === 0) {
            const v = el('div', 'k-vacio')
            v.append(el('strong', '', 'Tu pedido está vacío'), el('span', '', 'Toca un producto para agregarlo.'))
            cont.append(v)
        }
        for (const [k, item] of carrito) {
            const {producto, cantidad} = item
            const unitario = unitarioCent(item)
            total += unitario * cantidad
            piezas += cantidad
            const fila = el('div', 'k-item')
            const info = el('div', 'k-item-info')
            info.append(el('div', 'k-item-nombre', producto.nombre), el('div', 'k-apagado', dinero(unitario) + ' c/u'))
            if (producto.combo) {
                const mods = el('div', 'k-mods')
                for (const x of producto.incluye) mods.append(el('div', 'k-mod incluye', '• ' + x.cantidad + '× ' + x.nombre))
                info.append(mods)
            } else if (item.extras.length || item.sin.length || item.complementos.length) {
                const mods = el('div', 'k-mods')
                for (const e of item.extras) mods.append(el('div', 'k-mod extra', '+ ' + e.nombre + ' (' + moneda.format(e.precio) + ')'))
                for (const c of item.complementos) mods.append(el('div', 'k-mod extra', 'Topping · ' + c.nombre + ' (' + moneda.format(c.precio) + ')'))
                for (const i of item.sin) mods.append(el('div', 'k-mod sin', 'Sin ' + i.nombre.toLowerCase()))
                info.append(mods)
            }

            const ctrl = el('div', 'k-qty')
            const menos = boton('−', 'k-mini', () => cambiarCantidad(k, -1))
            const mas = boton('+', 'k-mini', () => cambiarCantidad(k, +1))
            menos.setAttribute('aria-label', 'Quitar uno')
            mas.setAttribute('aria-label', 'Agregar uno')
            ctrl.append(menos, el('span', 'k-cant', String(cantidad)), mas)

            fila.append(visual(producto, 'k-item-img'), info, el('div', 'k-subtotal', dinero(unitario * cantidad)), ctrl)
            cont.append(fila)
        }
        const t = $('carrito-total')
        t.textContent = dinero(total)
        t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump')
        $('carrito-cuenta').textContent = String(piezas)
        $('fab-cuenta').textContent = String(piezas)
        $('fab-total').textContent = dinero(total)
        const fab = $('btn-carrito')
        fab.classList.remove('bump'); void fab.offsetWidth; fab.classList.add('bump')
        $('btn-confirmar').disabled = carrito.size === 0
        $('btn-confirmar').textContent = carrito.size ? 'Revisar pedido · ' + dinero(total) : 'Revisar pedido'
    }

    function cerrarModal() {
        const m = $('modal')
        if (m) m.remove()
    }

    function abrirModal(tarjeta) {
        cerrarModal()
        const fondo = el('div', 'k-modal')
        fondo.id = 'modal'
        fondo.setAttribute('role', 'dialog')
        fondo.setAttribute('aria-modal', 'true')
        fondo.append(tarjeta)
        document.body.append(fondo)
        const foco = tarjeta.querySelector('.k-btn-rojo') || tarjeta.querySelector('button')
        if (foco) foco.focus({preventScroll: true})
    }

    function armarTarjeta(clase, cab, cuerpo, pie) {
        const t = el('div', 'k-modal-card ' + clase)
        const c = el('div', 'k-modal-cab')
        const textos = el('div')
        textos.append(el('h2', 'k-modal-titulo', cab.titulo))
        if (cab.sub) textos.append(el('p', 'k-modal-sub', cab.sub))
        c.append(textos)
        if (cab.total > 1) {
            const dots = el('div', 'k-pasos')
            for (let i = 0; i < cab.total; i++) dots.append(el('span', i === cab.paso ? 'on' : ''))
            c.append(dots)
        }
        const p = el('div', 'k-modal-pie')
        if (pie.resumen) p.append(pie.resumen)
        const acc = el('div', 'acciones')
        acc.append(...pie.acciones)
        p.append(acc)
        t.append(c, cuerpo, p)
        return t
    }

    function tarjetaCasilla({nombre, detalle, precio, marcada, bloqueada, quitable, onChange}) {
        const label = el('label', 'k-casilla' + (marcada ? ' marcada' : '') + (bloqueada ? ' bloqueada' : '') + (quitable ? ' quitable' : ''))
        const input = el('input', 'k-chk')
        input.type = 'checkbox'
        input.checked = marcada
        input.disabled = !!bloqueada
        const textos = el('span', 'k-casilla-texto')
        textos.append(el('span', 'k-casilla-nombre', nombre))
        if (detalle) textos.append(el('span', 'k-casilla-detalle', detalle))
        label.append(input, el('span', 'k-caja'), textos)
        if (precio) label.append(el('span', 'k-casilla-precio', '+ ' + moneda.format(precio)))
        input.addEventListener('change', () => {
            label.classList.toggle('marcada', input.checked)
            onChange(input.checked)
        })
        return label
    }

    function seccionCasillas(titulo, nota, tarjetas) {
        const bloque = el('section', 'k-bloque')
        bloque.append(el('h3', 'k-seccion', titulo))
        if (nota) bloque.append(el('p', 'k-seccion-nota', nota))
        const rejilla = el('div', 'k-casillas')
        rejilla.append(...tarjetas)
        bloque.append(rejilla)
        return bloque
    }

    function abrirAsistente(producto) {
        const ingredientes = (producto.ingredientes || []).filter(i => i.modo !== 'base')
        const complementos = toppingsDe(producto)
        const pasos = []
        if (ingredientes.length) pasos.push('ingredientes')
        if (complementos.length) pasos.push('complementos')
        if (!pasos.length) { agregar(producto); return }

        const quitados = new Set()
        const extrasSel = new Set()
        const compSel = new Set()
        let paso = 0
        let valorResumen = null
        const tarjeta = el('div', 'k-modal-card')

        const seleccion = () => ({
            extras: ingredientes.filter(i => i.modo === 'extra' && extrasSel.has(i.id)),
            sin: ingredientes.filter(i => i.modo === 'removible' && quitados.has(i.id)),
            complementos: complementos.filter(c => compSel.has(c.id))
        })
        const suma = () => {
            const s = seleccion()
            return centavos(producto.precio) + [...s.extras, ...s.complementos].reduce((t, x) => t + centavos(x.precio), 0)
        }
        const actualizarResumen = () => { if (valorResumen) valorResumen.textContent = dinero(suma()) }
        function finalizar() {
            const s = seleccion()
            agregar(producto, s.extras, s.sin, s.complementos)
            cerrarModal()
        }

        function pasoIngredientes() {
            const cuerpo = el('div', 'k-modal-cuerpo')
            const incluidos = ingredientes.filter(i => i.modo === 'removible').map(i => tarjetaCasilla(
                {nombre: i.nombre, marcada: !quitados.has(i.id), quitable: true, onChange: (on) => { if (on) quitados.delete(i.id); else quitados.add(i.id) }}
            ))
            if (incluidos.length) cuerpo.append(seccionCasillas('Incluido en tu ' + producto.nombre, 'Desmarca lo que no quieras en tu pedido.', incluidos))
            const extras = ingredientes.filter(i => i.modo === 'extra').map(i => tarjetaCasilla({
                nombre: i.nombre, precio: i.precio, marcada: extrasSel.has(i.id),
                onChange: (on) => { if (on) extrasSel.add(i.id); else extrasSel.delete(i.id); actualizarResumen() }
            }))
            if (extras.length) cuerpo.append(seccionCasillas('Agrega más', 'Cada extra se suma a tu total.', extras))
            return cuerpo
        }

        function pasoComplementos() {
            const cuerpo = el('div', 'k-modal-cuerpo')
            const tarjetas = complementos.map(c => tarjetaCasilla({
                nombre: c.nombre, precio: c.precio, marcada: compSel.has(c.id),
                onChange: (on) => { if (on) compSel.add(c.id); else compSel.delete(c.id); actualizarResumen() }
            }))
            if (tarjetas.length) cuerpo.append(seccionCasillas('Toppings', null, tarjetas))
            return cuerpo
        }

        function pintar() {
            const actual = pasos[paso]
            const esUltimo = paso === pasos.length - 1
            const cuerpo = actual === 'ingredientes' ? pasoIngredientes() : pasoComplementos()

            valorResumen = el('strong', '', dinero(suma()))
            const resumen = el('div', 'k-resumen', 'Precio: ')
            resumen.append(valorResumen)

            const acciones = [paso === 0
                ? boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal)
                : boton('Atrás', 'k-btn k-btn-fantasma', () => { paso--; pintar() })]
            if (!esUltimo) acciones.push(boton('Agregar toppings', 'k-btn k-btn-fantasma', () => { paso++; pintar() }))
            acciones.push(boton('Agregar al pedido', 'k-btn k-btn-rojo', finalizar))

            const cab = actual === 'ingredientes'
                ? {titulo: 'Personaliza tu ' + producto.nombre, sub: 'Quita o agrega ingredientes'}
                : {titulo: 'Toppings', sub: 'Opcional · se suman a tu total'}
            tarjeta.replaceChildren(...armarTarjeta('', {...cab, paso, total: pasos.length}, cuerpo, {resumen, acciones}).children)
        }

        pintar()
        abrirModal(tarjeta)
    }

    function abrirCancelar() {
        const cuerpo = el('div', 'k-modal-cuerpo', 'Se borrará todo lo que agregaste.')
        const acciones = [
            boton('Seguir pidiendo', 'k-btn k-btn-fantasma', cerrarModal),
            boton('Sí, cancelar', 'k-btn k-btn-rojo', () => { cerrarModal(); reiniciar() })
        ]
        abrirModal(armarTarjeta('chico', {titulo: '¿Cancelar tu pedido?'}, cuerpo, {acciones}))
    }

    function limpiarErrores() {
        for (const id of ['nombre', 'mesa']) $(id).classList.remove('is-invalid')
        $('err-nombre').textContent = $('err-mesa').textContent = $('err-destino').textContent = ''
        $('err-general').hidden = true
    }

    function destinoSeleccionado() {
        const r = document.querySelector('input[name="destino"]:checked')
        return r ? r.value : null
    }

    function validar() {
        limpiarErrores()
        let ok = true
        if ($('nombre').value.trim().length < 2) {
            $('nombre').classList.add('is-invalid')
            $('err-nombre').textContent = 'Ingresa tu nombre para continuar'
            ok = false
        }
        const destino = destinoSeleccionado()
        if (!destino) {
            $('err-destino').textContent = "Elige 'Para llevar' o 'Comedor'"
            ok = false
        } else if (destino === 'comedor') {
            const mesa = Number($('mesa').value)
            if (!Number.isInteger(mesa) || mesa < 1 || mesa > MESA_MAX) {
                $('mesa').classList.add('is-invalid')
                $('err-mesa').textContent = 'Ingresa tu número de mesa (1 a ' + MESA_MAX + ')'
                ok = false
            }
        }
        return ok
    }

    const piezasCarrito = () => [...carrito.values()].reduce((s, i) => s + i.cantidad, 0)
    const totalCarrito = () => [...carrito.values()].reduce((s, i) => s + unitarioCent(i) * i.cantidad, 0)

    function sugerencias() {
        const enCarrito = new Set([...carrito.values()].filter(i => !i.producto.combo).map(i => i.producto.id))
        const lleva = (re) => [...carrito.values()].some(i => {
            if (i.producto.combo) return i.producto.incluye.some(x => menu.some(c => re.test(c.nombre) && c.productos.some(p => p.id === x.producto_id)))
            return menu.some(c => re.test(c.nombre) && c.productos.some(p => p.id === i.producto.id))
        })
        for (const [re, titulo] of [[/bebida/i, '¿Le agregas una bebida?'], [/dipp|aderezo|salsa/i, '¿Un dipp para acompañar?']]) {
            if (lleva(re)) continue
            const cat = menu.find(c => !c.esCombos && re.test(c.nombre))
            const lista = cat ? cat.productos.filter(p => !enCarrito.has(p.id) && !esPersonalizable(p)).slice(0, 3) : []
            if (lista.length) return {titulo, lista}
        }
        return null
    }

    function abrirResumen() {
        if (!validar()) return
        if (carrito.size === 0) return
        const tarjeta = el('div', 'k-modal-card k-resumen-card')
        let enviando = false

        function pintar() {
            if (carrito.size === 0) { cerrarModal(); abrirCarrito(); return }
            const destino = destinoSeleccionado()
            const cuerpo = el('div', 'k-modal-cuerpo')

            const datos = el('div', 'k-conf-datos')
            const dato = (etq, valor) => { const d = el('div', 'k-conf-dato'); d.append(el('span', '', etq), el('strong', '', valor)); return d }
            datos.append(
                dato('A nombre de', $('nombre').value.trim()),
                dato('¿Dónde lo vas a comer?', destino === 'comedor' ? 'Comer aquí · Mesa ' + Number($('mesa').value) : 'Para llevar'),
                boton('Cambiar', 'k-btn k-btn-fantasma k-conf-cambiar', () => { cerrarModal(); abrirCarrito(); $('nombre').focus() })
            )
            cuerpo.append(datos)

            const lista = el('div', 'k-conf-lista')
            for (const [k, item] of carrito) {
                const unitario = unitarioCent(item)
                const fila = el('div', 'k-conf-item')
                const info = el('div', 'k-item-info')
                info.append(el('div', 'k-item-nombre', item.producto.nombre + (item.producto.combo ? ' · COMBO' : '')), el('div', 'k-apagado', item.cantidad + ' × ' + dinero(unitario)))
                const mods = el('div', 'k-mods')
                if (item.producto.combo) for (const x of item.producto.incluye) mods.append(el('div', 'k-mod incluye', '• ' + x.cantidad + '× ' + x.nombre))
                for (const e of item.extras) mods.append(el('div', 'k-mod extra', '+ ' + e.nombre))
                for (const c of item.complementos) mods.append(el('div', 'k-mod extra', 'Topping · ' + c.nombre))
                for (const i of item.sin) mods.append(el('div', 'k-mod sin', 'Sin ' + i.nombre.toLowerCase()))
                if (mods.children.length) info.append(mods)
                const ctrl = el('div', 'k-qty')
                const menos = boton('−', 'k-mini', () => { cambiarCantidad(k, -1); pintar() }); menos.setAttribute('aria-label', 'Quitar uno')
                const mas = boton('+', 'k-mini', () => { cambiarCantidad(k, +1); pintar() }); mas.setAttribute('aria-label', 'Agregar uno')
                ctrl.append(menos, el('span', 'k-cant', String(item.cantidad)), mas)
                fila.append(visual(item.producto, 'k-item-img'), info, el('div', 'k-subtotal', dinero(unitario * item.cantidad)), ctrl)
                lista.append(fila)
            }
            cuerpo.append(lista)

            const sug = sugerencias()
            if (sug) {
                const bloque = el('section', 'k-conf-sugerencias')
                bloque.append(el('h3', 'k-seccion', sug.titulo))
                const fila = el('div', 'k-sug-fila')
                for (const p of sug.lista) {
                    const b = el('button', 'k-sug'); b.type = 'button'
                    b.append(visual(p, 'k-sug-img'), el('span', 'k-sug-nombre', p.nombre), el('span', 'k-sug-precio', '+ ' + moneda.format(p.precio)))
                    b.addEventListener('click', () => { agregar(p); pintar() })
                    fila.append(b)
                }
                bloque.append(fila); cuerpo.append(bloque)
            }

            const total = totalCarrito(), piezas = piezasCarrito()
            const tot = el('div', 'k-conf-total'); tot.append(el('span', '', piezas + (piezas === 1 ? ' producto' : ' productos')), el('strong', '', dinero(total)))
            cuerpo.append(tot, el('p', 'k-conf-nota', 'El pago se realiza en caja con tu folio.'))
            const error = el('div', 'k-alerta'); error.id = 'conf-error'; error.hidden = true; error.setAttribute('role', 'alert')
            cuerpo.append(error)

            const enviar = boton(enviando ? 'Enviando…' : 'Confirmar y enviar · ' + dinero(total), 'k-btn k-btn-rojo', () => enviarPedido(enviar, error))
            enviar.id = 'btn-enviar'; enviar.disabled = enviando
            const acciones = [boton('Seguir editando', 'k-btn k-btn-fantasma', () => { cerrarModal(); abrirCarrito() }), enviar]
            const resumen = el('div', 'k-resumen', 'Total: '); resumen.append(el('strong', '', dinero(total)))
            tarjeta.replaceChildren(...armarTarjeta('', {titulo: 'Revisa tu pedido', sub: 'Confirma que todo esté correcto antes de enviarlo'}, cuerpo, {resumen, acciones}).children)
        }

        async function enviarPedido(btn, error) {
            if (enviando) return
            enviando = true; btn.disabled = true; btn.textContent = 'Enviando…'; error.hidden = true
            const ok = await confirmar(error)
            enviando = false
            if (!ok && $('modal')) { btn.disabled = false; btn.textContent = 'Confirmar y enviar · ' + dinero(totalCarrito()) }
        }

        pintar()
        abrirModal(tarjeta)
    }

    async function confirmar(errorModal) {
        if (!validar()) { cerrarModal(); abrirCarrito(); return false }
        const mostrarError = (txt) => {
            if (errorModal && errorModal.isConnected) { errorModal.textContent = txt; errorModal.hidden = false }
            else { $('err-general').textContent = txt; $('err-general').hidden = false }
        }
        const btn = $('btn-confirmar')
        btn.disabled = true
        const destino = destinoSeleccionado()
        const cuerpo = {
            nombre: $('nombre').value.trim(),
            destino,
            mesa: destino === 'comedor' ? Number($('mesa').value) : null,
            items: [...carrito.values()].map(i => i.producto.combo
                ? {combo_id: i.producto.id, cantidad: i.cantidad}
                : {id: i.producto.id, cantidad: i.cantidad, extras: i.extras.map(e => e.id), sin: i.sin.map(x => x.id), complementos: i.complementos.map(c => c.id)})
        }
        try {
            const r = await fetch('/api/pedidos', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(cuerpo)
            })
            const datos = await r.json()
            if (!r.ok) {
                mostrarError((datos.errores || ['Ocurrió un error']).join('. '))
                btn.disabled = false
                if (r.status === 400) recargarMenu()
                return false
            }
            cerrarModal()
            mostrarConfirmacion(datos)
            return true
        } catch (e) {
            mostrarError('No hay conexión con el servidor. Intenta de nuevo.')
            btn.disabled = false
            return false
        }
    }

    // El admin guarda un cambio -> SSE -> el kiosco recarga el menu y ajusta el carrito
    let menuVersion = 0, versionPendiente = 0
    let tAviso = null
    function avisoKiosco(texto) {
        const previo = document.querySelector('.a-toast'); if (previo) previo.remove()
        const t = el('div', 'a-toast k-toast', texto); t.setAttribute('role', 'status')
        document.body.append(t); clearTimeout(tAviso); tAviso = setTimeout(() => t.remove(), 6000)
    }
    function buscarEnMenu(p) {
        for (const c of menu) for (const x of c.productos) if (!!x.combo === !!p.combo && x.id === p.id) return x
        return null
    }
    // Precios al dia; si algo ya no existe, la linea se quita y se avisa
    function sincronizarCarrito() {
        const quitados = []
        let precios = false
        for (const [k, item] of [...carrito]) {
            const nuevo = buscarEnMenu(item.producto)
            const mapa = (lista, fuente) => lista.map(x => fuente.find(y => y.id === x.id) || null)
            const extras = nuevo ? mapa(item.extras, (nuevo.ingredientes || []).filter(i => i.modo === 'extra')) : []
            const sin = nuevo ? mapa(item.sin, (nuevo.ingredientes || []).filter(i => i.modo === 'removible')) : []
            const comps = nuevo ? mapa(item.complementos, nuevo.complementos || []) : []
            if (!nuevo || [...extras, ...sin, ...comps].includes(null)) { carrito.delete(k); quitados.push(item.producto.nombre); continue }
            const antes = unitarioCent(item)
            Object.assign(item, {producto: nuevo, extras, sin, complementos: comps})
            if (unitarioCent(item) !== antes) precios = true
        }
        if (quitados.length) avisoKiosco('Se actualizó el menú: ' + quitados.join(', ') + (quitados.length === 1 ? ' ya no está disponible y se quitó' : ' ya no están disponibles y se quitaron') + ' de tu pedido.')
        else if (precios) avisoKiosco('Se actualizó el menú y algunos precios de tu pedido cambiaron.')
        return quitados.length > 0 || precios
    }
    async function recargarMenu() {
        if ($('pantalla-menu').hidden) return
        try {
            const r = await fetch('/api/menu', {cache: 'no-store'})
            if (!r.ok) return
            const nuevo = await r.json()
            if (!nuevo.length) return
            menu = nuevo
            menuVersion = versionPendiente
            if (!menu.some(c => c.id === categoriaActiva)) categoriaActiva = menu[0].id
            $('estado-menu').hidden = true
            renderTabs(); renderProductos()
            const cambio = sincronizarCarrito()
            renderCarrito()
            // si estaba abierta la personalizacion de algo que cambio, se cierra para no enviar datos viejos
            if ($('modal') && !document.querySelector('.k-resumen-card')) cerrarModal()
            else if (cambio && document.querySelector('.k-resumen-card')) { cerrarModal(); abrirResumen() }
        } catch (e) { /* sin conexion: se reintenta con el siguiente aviso */ }
    }
    function escucharMenu() {
        if (!window.EventSource) return
        const es = new EventSource('/api/menu/stream')
        es.addEventListener('menu', () => { versionPendiente++; recargarMenu() })
        es.addEventListener('open', () => { if (menuVersion !== versionPendiente) recargarMenu() })
    }

    let tImpresion = null
    function imprimirTicket(p) {
        const ticket = $('conf-ticket')
        ticket.classList.remove('imprimiendo'); void ticket.offsetWidth; ticket.classList.add('imprimiendo')
        $('conf-estado').textContent = 'Imprimiendo tu ticket…'
        $('conf-acciones').hidden = true
        $('btn-pdf').href = p.ticket_url || '#'
        clearTimeout(tImpresion)
        tImpresion = setTimeout(() => {
            $('conf-estado').textContent = 'Ticket listo. Pasa a caja a pagar.'
            $('conf-acciones').hidden = !p.ticket_url
            if (p.ticket_url) {
                const a = document.createElement('a')
                a.href = p.ticket_url; a.download = 'ticket-' + String(p.folio).padStart(4, '0') + '.pdf'
                document.body.append(a); a.click(); a.remove()
            }
        }, 2600)
    }

    function mostrarConfirmacion(p) {
        $('conf-nombre').textContent = p.nombre
        $('conf-folio').textContent = '#' + String(p.folio).padStart(4, '0')
        $('conf-destino').textContent = p.destino === 'comedor' ? 'Comer aquí · Mesa ' + p.mesa : 'Para llevar'
        $('conf-total').textContent = moneda.format(p.total)
        $('conf-barra').style.setProperty('--dur', SEGUNDOS_REINICIO + 's')
        mostrar('pantalla-confirmacion')
        imprimirTicket(p)
        temporizador = setTimeout(reiniciar, SEGUNDOS_REINICIO * 1000)
    }

    function reiniciar() {
        clearTimeout(temporizador)
        clearTimeout(tImpresion)
        cerrarModal()
        cerrarCarrito()
        carrito.clear()
        $('nombre').value = ''
        $('mesa').value = ''
        for (const r of document.querySelectorAll('input[name="destino"]')) r.checked = false
        $('grupo-mesa').hidden = true
        limpiarErrores()
        renderCarrito()
        mostrar('pantalla-bienvenida')
    }

    function pintarDestino() {
        const d = destinoSeleccionado()
        $('k-destino-chip').textContent = d === 'comedor' ? 'Comer aquí' : d === 'llevar' ? 'Para llevar' : 'Tu pedido'
    }
    for (const b of document.querySelectorAll('.k-destino-btn')) {
        b.addEventListener('click', () => {
            const r = document.querySelector('input[name="destino"][value="' + b.dataset.destino + '"]')
            r.checked = true
            $('grupo-mesa').hidden = b.dataset.destino !== 'comedor'
            pintarDestino()
            mostrar('pantalla-menu')
            renderCarrito()
            cargarMenu()
        })
    }
    $('btn-cancelar').addEventListener('click', () => {
        if (carrito.size === 0) reiniciar()
        else abrirCancelar()
    })
    $('btn-nuevo').addEventListener('click', reiniciar)
    $('btn-carrito').addEventListener('click', abrirCarrito)
    $('btn-cerrar-carrito').addEventListener('click', cerrarCarrito)
    $('carrito-fondo').addEventListener('click', cerrarCarrito)
    $('btn-confirmar').addEventListener('click', () => {
        if (!validar()) {
            const falta = document.querySelector('#carrito .is-invalid') || (document.getElementById('err-destino').textContent ? document.querySelector('#carrito .k-opciones') : null)
            if (falta) { falta.scrollIntoView({block: 'center', behavior: 'smooth'}); if (falta.focus) falta.focus({preventScroll: true}) }
            return
        }
        cerrarCarrito(); abrirResumen()
    })
    escucharMenu()
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if ($('modal')) cerrarModal(); else cerrarCarrito() } })
    for (const r of document.querySelectorAll('input[name="destino"]')) {
        r.addEventListener('change', () => {
            $('grupo-mesa').hidden = destinoSeleccionado() !== 'comedor'
            $('err-destino').textContent = ''
            pintarDestino()
        })
    }
})()
