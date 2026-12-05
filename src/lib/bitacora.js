const {db} = require('../database/db')

// Nunca rompe la accion principal: si falla el registro solo se anota en consola.
// usuario_intento solo se guarda cuando no hay usuario (intento con un usuario inexistente).
async function registrar({usuario_id = null, usuario, tipo, accion, detalle = null, ip = null}) {
    try {
        await db.query('INSERT INTO bitacora (usuario_id, usuario_intento, tipo, accion, detalle, ip) VALUES (?, ?, ?, ?, ?, ?)',
            [usuario_id, usuario_id ? null : String(usuario || '—').slice(0, 100), tipo, String(accion).slice(0, 60), detalle ? String(detalle).slice(0, 255) : null, ip ? String(ip).slice(0, 45) : null])
    } catch (error) {
        console.log('Aviso: no se pudo registrar en la bitácora: ' + error)
    }
}

const ENTIDAD = {productos: 'platillo', combos: 'combo', usuarios: 'empleado', categorias: 'categoría', complementos: 'topping', espacios: 'espacio', inflables: 'inflable', paquetes: 'paquete'}
const VERBO = {POST: 'Creó', PUT: 'Editó', PATCH: 'Actualizó', DELETE: 'Eliminó'}

// Middleware de /api/admin: registra cada cambio exitoso con quien lo hizo
function cambiosAdmin(req, res, next) {
    const partes = req.path.split('/').filter(Boolean)
    const entidad = ENTIDAD[partes[0]]
    if (req.method === 'GET' || !entidad) return next()
    const nombre = req.body && !Buffer.isBuffer(req.body) && req.body.nombre ? String(req.body.nombre) : null
    res.on('finish', () => {
        if (res.statusCode >= 400 || !req.user) return
        let accion = VERBO[req.method] + ' ' + entidad
        if (partes[2] === 'activo') accion = (req.body.activo === false ? 'Ocultó ' : 'Mostró ') + entidad
        if (partes[2] === 'mover') accion = 'Reordenó ' + entidad
        const detalle = [nombre && '«' + nombre + '»', partes[1] && 'ID ' + partes[1]].filter(Boolean).join(' · ')
        registrar({usuario_id: req.user.id, tipo: 'configuracion', accion, detalle: detalle || null, ip: req.ip})
    })
    next()
}

module.exports = {registrar, cambiosAdmin}
