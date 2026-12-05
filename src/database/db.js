const mysql = require('mysql2')

const conexion = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    waitForConnections: true,
    connectionLimit: 10
})

// MySQL en Docker corre en UTC: sin esto CURDATE()/NOW() cambiarian de dia a las 18:00 hora de Mexico
const ZONA = process.env.DB_ZONA_HORARIA || '-06:00'
conexion.on('connection', c => c.query('SET time_zone = ?', [ZONA]))

const db = conexion.promise()
const PROCEDIMIENTOS = new Set(['sp_reembolsar_pedido', 'sp_cancelar_renta', 'sp_entregar_renta', 'sp_devolver_renta', 'sp_inflable_cambiar_estado', 'sp_iniciar_rentas_local'])

// Ejecuta un procedimiento de la lista blanca y devuelve la primera fila de su resultado
async function llamar(nombre, params, q = db) {
    if (!PROCEDIMIENTOS.has(nombre)) throw new Error('Procedimiento no permitido: ' + nombre)
    const [r] = await q.query('CALL ' + nombre + '(' + params.map(() => '?').join(', ') + ')', params)
    return Array.isArray(r) && Array.isArray(r[0]) ? (r[0][0] || null) : null
}

async function transaccion(fn) {
    const conn = await db.getConnection()
    try {
        await conn.beginTransaction()
        const r = await fn(conn)
        await conn.commit()
        return r
    } catch (error) {
        await conn.rollback().catch(() => {})
        throw error
    } finally {
        conn.release()
    }
}

async function hoy() {
    const [[r]] = await db.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS hoy")
    return r.hoy
}

// Los procedimientos avisan reglas de negocio con SIGNAL SQLSTATE '45xxx' (xxx = codigo HTTP)
function errorNegocio(error) {
    const estado = error && error.sqlState
    if (!/^45[1-5]\d\d$/.test(String(estado || ''))) return null
    return {status: Number(estado.slice(2)), mensaje: error.sqlMessage || error.message}
}

// Envoltura de controladores: error de negocio -> su codigo HTTP; cualquier otro -> 500 generico sin detalles internos
function seguro(etiqueta, mensaje500 = 'Ocurrió un error en el servidor. Intenta de nuevo.') {
    return (fn) => async (req, res) => {
        try { await fn(req, res) } catch (error) {
            const n = errorNegocio(error)
            if (n) return res.status(n.status).json({errores: [n.mensaje]})
            console.log('Error en ' + etiqueta + ': ' + error)
            if (!res.headersSent) res.status(500).json({errores: [mensaje500]})
        }
    }
}

// En Docker MySQL tarda unos segundos la primera vez (ejecuta bd.sql): se reintenta antes de aceptar peticiones
async function esperar() {
    const transitorios = ['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ER_CON_COUNT_ERROR', 'ETIMEDOUT', 'ENOTFOUND', 'ER_NO_SUCH_TABLE', 'ER_BAD_DB_ERROR']
    for (let intento = 1; ; intento++) {
        try {
            await db.query('SELECT 1 FROM usuarios LIMIT 1')
            console.log('Base de datos lista')
            return
        } catch (error) {
            if (intento >= 30 || !transitorios.includes(error.code)) throw error
            await new Promise(r => setTimeout(r, 2000))
        }
    }
}

module.exports = Object.assign(conexion, {db, llamar, transaccion, hoy, seguro, esperar})
