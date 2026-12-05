(() => {
    const {$, el, cerrarModal} = window.UI
    const A = window.Admin

    const SECCIONES = [
        ['Hoy', [['resumen', 'Resumen'], ['historiales', 'Ventas e historiales']]],
        ['Menú', [['categorias', 'Categorías'], ['platillos', 'Platillos'], ['combos', 'Combos'], ['complementos', 'Toppings']]],
        ['Rentas', [['inflables', 'Inflables'], ['paquetes', 'Paquetes'], ['espacios', 'Espacios']]],
        ['Configuración', [['empleados', 'Empleados']]]
    ]
    const RUTAS = SECCIONES.flatMap(([g, items]) => items.map(i => [i[0], g, i[1]]))
    const seccionDeHash = () => { const h = decodeURIComponent(location.hash.slice(1)); return RUTAS.some(r => r[0] === h) ? h : 'resumen' }

    const pintarNav = () => window.Lateral.pintar(SECCIONES.map(([grupo, items]) => [grupo, items.map(([id, txt, cuenta]) => [id, txt, id, cuenta ? cuenta() : null])]), A.pestana)
    window.addEventListener('hashchange', () => { const s = seccionDeHash(); if (s !== A.pestana) { A.pestana = s; cerrarModal(); A.cerrarPanel(); A.render(); window.scrollTo(0, 0) } })

    A.render = function render() {
        pintarNav()
        const ruta = RUTAS.find(r => r[0] === A.pestana)
        document.title = ruta[2] + ' · Administración'
        const vista = $('a-vista')
        const migas = el('p', 'ad-migas', ruta[1] + ' / ' + ruta[2])
        if (['resumen', 'historiales'].includes(A.pestana)) return A.vistas[A.pestana](migas)
        if (A.pestana === 'empleados') return A.vistas.empleados()
        vista.replaceChildren(migas, (A.vistas[A.pestana] || A.vistas.eventos)(A.pestana))
    }

    A.pestana = seccionDeHash()
    A.cargar()
})()
