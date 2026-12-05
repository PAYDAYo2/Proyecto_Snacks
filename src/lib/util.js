const moneda = new Intl.NumberFormat('es-MX', {style: 'currency', currency: 'MXN'})

// Dinero en centavos enteros para evitar errores de punto flotante
const centavos = (n) => Math.round(Number(n) * 100)
const pesos = (n) => moneda.format(Number(n))
const idPositivo = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null }

function texto(v, min, max) {
    const t = String(v === undefined || v === null ? '' : v).trim()
    return t.length >= min && t.length <= max ? t : null
}

// Ids enteros positivos sin repetir (maximo 20); null si alguno no es valido
function leerIds(valor) {
    if (valor === undefined || valor === null) return []
    if (!Array.isArray(valor) || valor.length > 20) return null
    const ids = new Set()
    for (const v of valor) {
        const id = idPositivo(v)
        if (!id) return null
        ids.add(id)
    }
    return [...ids]
}

function fechaValida(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''))
    if (!m) return false
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
}

function agrupar(filas, clave) {
    const m = new Map()
    for (const f of filas) {
        if (!m.has(f[clave])) m.set(f[clave], [])
        m.get(f[clave]).push(f)
    }
    return m
}

// Busqueda con LIKE: % y _ escritos por el usuario se buscan literalmente
const patronLike = (t) => '%' + String(t).replace(/[\\%_]/g, '\\$&') + '%'

module.exports = {centavos, pesos, idPositivo, texto, leerIds, fechaValida, agrupar, patronLike}
