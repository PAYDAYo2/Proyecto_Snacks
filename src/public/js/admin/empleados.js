(() => {
    const {$, el, boton, api, aviso, cerrarModal} = window.UI
    const A = window.Admin
    const {abrirModal, campoCon, confirmar, erroresEn, subirImagen} = A

    const ROLES = [
        ['admin', 'Administrador', 'Acceso total'],
        ['cajero', 'Caja', 'Cobros, reembolsos y rentas'],
        ['cocina', 'Cocina', 'Monitor de comandas'],
        ['mantenimiento', 'Mantenimiento', 'Limpieza y reparación de inflables']
    ]
    const ROL = Object.fromEntries(ROLES.map(r => [r[0], r]))
    const iniciales = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase() || '?'
    function avatar(u, clase) {
        const a = el('div', 'a-avatar ' + (clase || '') + ' rol-' + u.rol)
        if (u.foto) {
            const img = el('img'); img.alt = ''; img.src = '/img/personal/' + encodeURIComponent(u.foto)
            img.addEventListener('error', () => { img.remove(); a.textContent = iniciales(u.nombre) }, {once: true}); a.append(img)
        } else a.textContent = iniciales(u.nombre)
        return a
    }

    async function vistaEmpleados() {
        const vista = $('a-vista')
        let r
        try { r = await api('GET', '/api/admin/usuarios') } catch (e) { vista.replaceChildren(el('p', 'a-vacio', (e.errores || ['No se pudieron cargar los empleados'])[0])); return }
        if (A.pestana !== 'empleados') return // el usuario ya cambio de pestaña
        const {yo, usuarios} = r
        const v = el('div')
        const cab = el('div', 'a-cab')
        const t = el('div'); t.append(el('h2', '', 'Empleados'))
        cab.append(t, boton('+ Nuevo empleado', 'k-btn k-btn-rojo', () => editorEmpleado(null, yo)))
        v.append(cab)

        const tablero = el('div', 'tb-tablero')
        for (const [id, nombre, desc] of ROLES) {
            const delRol = usuarios.filter(u => u.rol === id)
            const col = el('section', 'tb-col rol-' + id); col.setAttribute('aria-label', nombre)
            const cabC = el('header', 'tb-col-cab')
            const tit = el('div', 'tb-col-tit'); tit.append(el('strong', '', nombre), el('span', 'tb-n', String(delRol.length)))
            cabC.append(tit, el('small', '', desc))
            col.append(cabC)
            for (const u of delRol) {
                const c = el('article', 'tb-tarjeta')
                const tx = el('div', 'tb-tx')
                const fila = el('div', 'tb-nombre'); fila.append(el('strong', '', u.nombre)); if (u.id === yo) fila.append(window.UI.etiqueta('Tú', 'proceso'))
                tx.append(fila, el('span', '', '@' + u.usuario), ...(u.creado ? [el('small', '', 'Alta ' + u.creado)] : []))
                const acc = el('div', 'tb-acc')
                const borrar = boton('Eliminar', 'tb-borrar', () => eliminarEmpleado(u))
                if (u.id === yo) { borrar.disabled = true; borrar.title = 'No puedes eliminar tu propia cuenta' }
                acc.append(boton('Editar', 'a-btn tb-editar', () => editorEmpleado(u, yo)), borrar)
                c.append(avatar(u, 'tb-av'), tx, acc)
                col.append(c)
            }
            if (!delRol.length) col.append(el('p', 'tb-vacio', 'Sin empleados con este rol.'))
            tablero.append(col)
        }
        if (usuarios.length === 1 && usuarios[0].id === yo) {
            const aviso = el('div', 'tb-aviso'); const tx = el('div')
            tx.append(el('strong', '', 'Paso 2: da de alta al personal'))
            aviso.append(el('b', '', '2'), tx)
            v.append(aviso)
        }
        v.append(tablero)
        vista.replaceChildren(v)
    }

    function eliminarEmpleado(u) {
        confirmar({
            titulo: '¿Eliminar a ' + u.nombre + '?',
            texto: 'Ya no podrá iniciar sesión y se cierran sus sesiones abiertas. Los cobros, rentas y cambios que registró conservan su nombre en el historial.',
            textoBoton: 'Sí, eliminar',
            onOk: async () => {
                try { await api('DELETE', '/api/admin/usuarios/' + u.id); aviso(u.nombre + ' fue eliminado'); vistaEmpleados() }
                catch (e) { aviso(e.errores[0], true) }
            }
        })
    }

    function editorEmpleado(original, yo, rolInicial) {
        const esYo = !!original && original.id === yo
        const e = original ? {id: original.id, nombre: original.nombre, usuario: original.usuario, rol: original.rol, foto: original.foto, password: '', confirma: ''} : {id: null, nombre: '', usuario: '', rol: rolInicial || 'cajero', foto: null, password: '', confirma: ''}
        const cuerpo = el('div', 'k-modal-cuerpo'); const form = el('div', 'a-form')
        const errores = el('div', 'a-errores'); errores.hidden = true; errores.setAttribute('role', 'alert')

        const fotoBloque = el('div', 'a-foto-persona')
        let previa = avatar(e, 'grande')
        const archivo = el('input'); archivo.type = 'file'; archivo.accept = 'image/png,image/jpeg,image/webp'; archivo.hidden = true
        const pintarFoto = () => { const n = avatar(e, 'grande'); previa.replaceWith(n); previa = n }
        const bts = el('div', 'a-acciones')
        bts.append(boton('Subir foto', 'a-btn', () => archivo.click()), boton('Quitar foto', 'a-btn', () => { e.foto = null; pintarFoto() }))
        archivo.addEventListener('change', async () => {
            const f = archivo.files[0]; if (!f) return
            try { e.foto = await subirImagen(f, 'personal'); pintarFoto(); erroresEn(errores, []) } catch (err) { erroresEn(errores, [err.message]) }
            archivo.value = ''
        })
        fotoBloque.append(previa, bts, archivo)

        const nombre = el('input', 'k-campo'); nombre.type = 'text'; nombre.maxLength = 100; nombre.value = e.nombre; nombre.autocomplete = 'off'
        const usuario = el('input', 'k-campo'); usuario.type = 'text'; usuario.maxLength = 30; usuario.value = e.usuario; usuario.autocomplete = 'off'; usuario.autocapitalize = 'none'; usuario.spellcheck = false
        nombre.addEventListener('input', () => {
            e.nombre = nombre.value
            if (!e.id && !usuario.dataset.tocado) {
                e.usuario = nombre.value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').slice(0, 30); usuario.value = e.usuario
            }
            if (!e.foto) pintarFoto()
        })
        usuario.addEventListener('input', () => { usuario.dataset.tocado = '1'; usuario.value = usuario.value.toLowerCase().replace(/\s/g, ''); e.usuario = usuario.value })

        const roles = el('div', 'k-casillas v-una')
        for (const [id, txt, desc] of ROLES) {
            const label = el('label', 'k-casilla' + (e.rol === id ? ' marcada' : ''))
            const input = el('input', 'k-chk'); input.type = 'radio'; input.name = 'rol-trab'; input.checked = e.rol === id
            if (esYo && original.rol === 'admin' && id !== 'admin') { input.disabled = true; label.classList.add('bloqueada') }
            const tx = el('span', 'k-casilla-texto'); tx.append(el('span', 'k-casilla-nombre', txt), el('span', 'k-casilla-detalle', desc))
            label.append(input, el('span', 'k-caja'), tx)
            input.addEventListener('change', () => { e.rol = id; for (const l of roles.querySelectorAll('.k-casilla')) l.classList.toggle('marcada', l.querySelector('input').checked); if (!e.foto) pintarFoto() })
            roles.append(label)
        }

        const pass = el('input', 'k-campo'); pass.type = 'password'; pass.maxLength = 72; pass.autocomplete = 'new-password'
        const conf = el('input', 'k-campo'); conf.type = 'password'; conf.maxLength = 72; conf.autocomplete = 'new-password'
        pass.addEventListener('input', () => { e.password = pass.value }); conf.addEventListener('input', () => { e.confirma = conf.value })
        const ver = boton('Mostrar contraseña', 'a-btn', () => { const t = pass.type === 'password' ? 'text' : 'password'; pass.type = conf.type = t; ver.textContent = t === 'password' ? 'Mostrar contraseña' : 'Ocultar contraseña' })

        const fila1 = el('div', 'a-fila2'); fila1.append(campoCon('Nombre completo', nombre, 'tr'), campoCon('Usuario (para iniciar sesión)', usuario, 'tr'))
        const fila2 = el('div', 'a-fila2'); fila2.append(campoCon(e.id ? 'Nueva contraseña' : 'Contraseña', pass, 'tr'), campoCon('Confirmar contraseña', conf, 'tr'))
        const secRol = el('section', 'a-seccion'); secRol.append(el('h3', 'k-seccion', 'Rol y accesos'))
        if (esYo && original.rol === 'admin') secRol.append(el('p', 'a-ayuda', 'No puedes quitarte el rol de administrador a ti mismo.'))
        secRol.append(roles)
        const secPass = el('section', 'a-seccion'); secPass.append(el('h3', 'k-seccion', 'Contraseña'))
        if (e.id) secPass.append(el('p', 'a-ayuda', 'Cambiar contraseña, usuario o rol cierra sus sesiones abiertas.'))
        secPass.append(fila2, ver)
        const bFoto = el('div'); bFoto.append(el('span', 'k-etiqueta', 'Foto'), fotoBloque)
        form.append(errores, bFoto, fila1, secRol, secPass)
        cuerpo.append(form)

        const guardar = boton(e.id ? 'Guardar cambios' : 'Dar de alta', 'k-btn k-btn-rojo', async () => {
            const locales = []
            if (e.password !== e.confirma) locales.push('Las contraseñas no coinciden')
            if (!e.id && e.password.length < 6) locales.push('La contraseña debe tener al menos 6 caracteres')
            if (locales.length) { erroresEn(errores, locales); return }
            const cambios = e.id ? [
                original.rol !== e.rol ? ['Rol', ROL[original.rol][1] + ' → ' + ROL[e.rol][1]] : null,
                original.usuario !== e.usuario ? ['Usuario', '@' + original.usuario + ' → @' + e.usuario] : null,
                e.password ? ['Contraseña', 'Se cambiará'] : null
            ].filter(Boolean) : [['Usuario', '@' + e.usuario], ['Rol', ROL[e.rol] ? ROL[e.rol][1] : e.rol]]
            if (!e.id || cambios.length) {
                const si = await window.Confirmar({
                    titulo: e.id ? 'Confirma los cambios de acceso' : 'Confirma el alta del empleado', sub: e.nombre,
                    filas: cambios,
                    aviso: e.id ? 'Al guardar se cerrarán sus sesiones abiertas: tendrá que volver a iniciar sesión.' : null,
                    textoOk: e.id ? 'Guardar cambios' : 'Dar de alta'
                })
                if (!si) return
            }
            guardar.disabled = true
            try {
                const body = {nombre: e.nombre, usuario: e.usuario, rol: e.rol, foto: e.foto}
                if (e.password) body.password = e.password
                const r = await api(e.id ? 'PUT' : 'POST', e.id ? '/api/admin/usuarios/' + e.id : '/api/admin/usuarios', body)
                cerrarModal()
                aviso(e.id ? (r.sesiones_cerradas ? 'Cambios guardados: se cerraron sus sesiones abiertas' : 'Cambios guardados') : e.nombre + ' ya puede iniciar sesión como ' + ROL[e.rol][1])
                if (esYo) setTimeout(() => window.location.reload(), 900)
                else vistaEmpleados()
            } catch (err) { erroresEn(errores, err.errores || ['No se pudo guardar']); guardar.disabled = false }
        })
        abrirModal({titulo: e.id ? 'Editar empleado' : 'Nuevo empleado', sub: e.id ? e.nombre + ' · @' + e.usuario : 'Datos de acceso y rol', cuerpo, acciones: [boton('Cancelar', 'k-btn k-btn-fantasma', cerrarModal), guardar]})
        nombre.focus()
    }

    A.vistas.empleados = vistaEmpleados
})()
