// Login, configuracion inicial y ticket imprimible (sin scripts en linea por la politica CSP)
(() => {
    // La sesion vive mientras la ventana siga abierta: al cerrarla se pierde la marca y se pide login otra vez
    const form = document.querySelector('form[data-sesion]')
    if (form) form.addEventListener('submit', () => { try { sessionStorage.setItem('snk-sesion', '1') } catch (e) {} })
    const imprimir = document.querySelector('[data-imprimir]')
    if (imprimir) imprimir.addEventListener('click', () => window.print())
})()
