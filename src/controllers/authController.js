const crypto = require('crypto')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')
const {db} = require('../database/db')
const bitacora = require('../lib/bitacora')

// Cambia en cada arranque: reiniciar el servidor invalida todas las sesiones
const ARRANQUE = crypto.randomBytes(8).toString('hex')
// Se compara contra este hash aunque el usuario no exista para no revelarlo por el tiempo de respuesta
const HASH_RELLENO = bcrypt.hashSync('relleno-sin-uso', 10)

const ROLES = ['admin', 'cajero', 'cocina', 'mantenimiento']
const HOME = {cocina: '/cocina', cajero: '/caja', admin: '/admin', mantenimiento: '/mantenimiento'}
const homeForRole = (rol) => HOME[rol] || '/login'
const USUARIO_VALIDO = /^[a-z0-9._-]{3,30}$/

// Freno contra fuerza bruta: 5 fallos por usuario+IP y 20 por IP cada 10 minutos
const VENTANA_MS = 10 * 60 * 1000
const fallos = new Map()
function excedido(clave, max) {
    const f = fallos.get(clave)
    if (!f) return false
    if (Date.now() - f.desde > VENTANA_MS) { fallos.delete(clave); return false }
    return f.n >= max
}
function registrarFallo(...claves) {
    if (fallos.size > 5000) for (const [k, f] of fallos) if (Date.now() - f.desde > VENTANA_MS) fallos.delete(k)
    for (const clave of claves) {
        const f = fallos.get(clave)
        if (!f || Date.now() - f.desde > VENTANA_MS) fallos.set(clave, {n: 1, desde: Date.now()})
        else f.n++
    }
}

function validarPassword(password, errores) {
    if (password.length < 6 || password.length > 72) errores.push('La contraseña debe tener de 6 a 72 caracteres')
    else if (/^\s|\s$/.test(password)) errores.push('La contraseña no puede empezar ni terminar con espacios')
}

function userFromCookie(req) {
    try {
        const token = req.cookies.jwt
        if (!token) return null
        const t = jwt.verify(token, process.env.JWT_SECRETO, {algorithms: ['HS256']})
        return t && t.b === ARRANQUE ? t : null
    } catch (error) {
        return null
    }
}

// Ademas de la firma, revisa en la BD que el empleado siga activo y que su sesion no se haya revocado
async function sesionValida(req) {
    const t = userFromCookie(req)
    if (!t || !Number.isInteger(t.id)) return null
    const [[u]] = await db.query('SELECT id, nombre, usuario, rol, foto, sesion_version FROM usuarios WHERE id = ? AND activo = 1 LIMIT 1', [t.id])
    if (!u || u.sesion_version !== (t.v || 0)) return null
    return {id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol, foto: u.foto}
}

// Cookie de sesion sin caducidad: el navegador la borra al cerrarse
function emitirSesion(res, u) {
    const token = jwt.sign({id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, v: u.sesion_version || 0, b: ARRANQUE},
        process.env.JWT_SECRETO, {algorithm: 'HS256', expiresIn: process.env.JWT_TIEMPO_EXPIRA || '12h'})
    res.cookie('jwt', token, {httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production'})
}

// Una vez creado el primer usuario siempre queda al menos un admin, asi que basta recordarlo
let hayUsuariosCache = false
async function hayUsuarios() {
    if (hayUsuariosCache) return true
    const [[f]] = await db.query('SELECT EXISTS(SELECT 1 FROM usuarios) AS hay')
    hayUsuariosCache = f.hay === 1
    return hayUsuariosCache
}

exports.vistaLogin = async (req, res) => {
    try { if (!(await hayUsuarios())) return res.redirect('/configuracion-inicial') } catch (e) { console.log('Error al revisar usuarios: ' + e) }
    const user = userFromCookie(req)
    if (user) return res.redirect(homeForRole(user.rol))
    res.render('login', {alert: false})
}

exports.vistaConfiguracion = async (req, res) => {
    try { if (await hayUsuarios()) return res.redirect('/login') } catch (error) {
        console.log('Error al revisar usuarios: ' + error)
        return res.status(500).send('No se pudo conectar con la base de datos')
    }
    res.set('Cache-Control', 'no-store')
    res.render('configuracion', {errores: [], datos: {}})
}

exports.configurar = async (req, res) => {
    const b = req.body
    const datos = {nombre: String(b.nombre || '').trim(), usuario: String(b.usuario || '').trim().toLowerCase()}
    const password = String(b.password || '')
    const errores = []
    if (datos.nombre.length < 2 || datos.nombre.length > 100) errores.push('Escribe tu nombre (2 a 100 caracteres)')
    if (!USUARIO_VALIDO.test(datos.usuario)) errores.push('El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo (sin espacios)')
    validarPassword(password, errores)
    if (!errores.length && password !== String(b.confirma || '')) errores.push('Las contraseñas no coinciden')
    try {
        if (await hayUsuarios()) return res.redirect('/login')
        if (errores.length) return res.status(400).render('configuracion', {errores, datos})
        const hash = await bcrypt.hash(password, 10)
        // Solo inserta si la tabla sigue vacia: dos pestañas a la vez no crean dos administradores
        const [r] = await db.query("INSERT INTO usuarios (nombre, usuario, password, rol) SELECT ?, ?, ?, 'admin' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM usuarios)", [datos.nombre, datos.usuario, hash])
        hayUsuariosCache = true
        if (!r.affectedRows) return res.redirect('/login')
        emitirSesion(res, {id: r.insertId, nombre: datos.nombre, usuario: datos.usuario, rol: 'admin', sesion_version: 0})
        bitacora.registrar({usuario_id: r.insertId, tipo: 'acceso', accion: 'Configuración inicial', detalle: 'Se creó la cuenta de administrador', ip: req.ip})
        res.redirect('/admin#empleados')
    } catch (error) {
        console.log('Error en la configuración inicial: ' + error)
        res.status(500).render('configuracion', {errores: ['No se pudo crear la cuenta. Inténtalo de nuevo.'], datos})
    }
}

exports.login = async (req, res) => {
    try { if (!(await hayUsuarios())) return res.redirect('/configuracion-inicial') } catch (e) { /* responde abajo */ }
    const usuario = String(req.body.usuario || '').trim().toLowerCase()
    const password = String(req.body.password || '')
    const fallo = (status, alertMessage) => res.status(status).render('login', {alert: true, alertMessage})

    if (!usuario || !password) return fallo(400, 'Ingrese usuario y contraseña')
    const claveIp = 'ip|' + req.ip, clave = req.ip + '|' + usuario
    if (excedido(clave, 5) || excedido(claveIp, 20)) return fallo(429, 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.')

    try {
        const [[user]] = await db.query('SELECT id, nombre, usuario, password, rol, sesion_version FROM usuarios WHERE usuario = ? AND activo = 1 LIMIT 1', [usuario])
        const valido = await bcrypt.compare(password, user ? user.password : HASH_RELLENO)
        if (!user || !valido) {
            registrarFallo(clave, claveIp)
            bitacora.registrar({usuario_id: user ? user.id : null, usuario: usuario.slice(0, 100), tipo: 'acceso', accion: 'Intento fallido', detalle: 'Usuario: ' + usuario, ip: req.ip})
            return fallo(401, 'Usuario y/o contraseña incorrectos')
        }
        fallos.delete(clave)
        emitirSesion(res, user)
        bitacora.registrar({usuario_id: user.id, tipo: 'acceso', accion: 'Inicio de sesión', ip: req.ip})
        res.redirect(homeForRole(user.rol))
    } catch (error) {
        console.log('Error en el login: ' + error)
        fallo(500, 'No se pudo iniciar sesión. Inténtalo de nuevo.')
    }
}

exports.logout = (req, res) => {
    const t = userFromCookie(req)
    if (t) bitacora.registrar({usuario_id: t.id, tipo: 'acceso', accion: 'Cierre de sesión', ip: req.ip})
    res.clearCookie('jwt')
    res.redirect('/login')
}

// Pantallas: sin sesion -> login; con otro rol -> su propia pantalla. El admin entra a todas.
exports.requireRole = (...roles) => async (req, res, next) => {
    let user
    try { user = await sesionValida(req) } catch (error) {
        console.log('Error al validar sesión: ' + error)
        return res.status(500).send('No se pudo validar la sesión')
    }
    if (!user) { res.clearCookie('jwt'); return res.redirect('/login') }
    req.user = user
    res.set('Cache-Control', 'private, no-cache, no-store, must-revalidate')
    if (user.rol === 'admin' || roles.includes(user.rol)) return next()
    res.redirect(homeForRole(user.rol))
}

// APIs: responden 401/403 en JSON en lugar de redirigir
exports.requireApi = (...roles) => async (req, res, next) => {
    let user
    try { user = await sesionValida(req) } catch (error) {
        console.log('Error al validar sesión: ' + error)
        return res.status(500).json({errores: ['No se pudo validar la sesión']})
    }
    if (!user) return res.status(401).json({errores: ['Tu sesión expiró. Inicia sesión de nuevo.']})
    if (user.rol !== 'admin' && !roles.includes(user.rol)) return res.status(403).json({errores: ['No tienes permiso para esta acción']})
    req.user = user
    res.set('Cache-Control', 'no-store')
    next()
}

Object.assign(exports, {ROLES, USUARIO_VALIDO, validarPassword, emitirSesion})
