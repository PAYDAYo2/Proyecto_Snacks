// Server-Sent Events: cada canal (cocina, caja, inflables, menu) agrupa las pantallas que reciben los mismos avisos
const canales = new Map()

function canal(nombre) {
    if (canales.has(nombre)) return canales.get(nombre)
    const clientes = new Set()

    function difundir(evento, datos) {
        const mensaje = 'event: ' + evento + '\ndata: ' + JSON.stringify(datos || {}) + '\n\n'
        for (const c of clientes) {
            try { c.write(mensaje) } catch (e) { clientes.delete(c) }
        }
    }

    function stream(req, res) {
        res.set({
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no'
        })
        res.flushHeaders()
        res.write('retry: 3000\n\n')
        clientes.add(res)
        const latido = setInterval(() => { try { res.write(': latido\n\n') } catch (e) { /* se limpia en close */ } }, 25000)
        req.on('close', () => { clearInterval(latido); clientes.delete(res) })
    }

    const c = {stream, difundir}
    canales.set(nombre, c)
    return c
}

module.exports = {canal}
