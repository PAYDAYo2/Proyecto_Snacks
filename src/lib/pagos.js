// Pagos SIMULADOS: no hay conexion con ningun banco ni procesador
const crypto = require('crypto')
const {centavos} = require('./util')

const METODO_TXT = {efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia'}
const PAGOS = Object.keys(METODO_TXT)
const BANCOS = ['BBVA', 'Santander', 'Banorte', 'HSBC', 'Scotiabank', 'Citibanamex', 'Inbursa', 'Banco Azteca', 'Otro']
const CUENTA_TRANSFERENCIA = {banco: 'BBVA', clabe: '012180001234567897', titular: 'Snacks & More'}
const TARJETA_RECHAZADA = '4000000000000002'

function luhn(num) {
    let suma = 0, doble = false
    for (let i = num.length - 1; i >= 0; i--) {
        let d = Number(num[i])
        if (doble) { d *= 2; if (d > 9) d -= 9 }
        suma += d; doble = !doble
    }
    return suma % 10 === 0
}
function marcaTarjeta(n) {
    if (/^4/.test(n)) return 'Visa'
    if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/.test(n)) return 'Mastercard'
    if (/^3[47]/.test(n)) return 'American Express'
    return 'Tarjeta'
}

// Devuelve {errores, pago, rechazo}. El numero completo y el CVV nunca se guardan: solo marca y ultimos 4 digitos.
function leerPago(p, totalCent) {
    const errores = []
    if (!p || typeof p !== 'object' || !PAGOS.includes(p.metodo)) return {errores: ['Elige la forma de pago']}

    if (p.metodo === 'efectivo') {
        const recibido = centavos(p.recibido)
        if (p.recibido === undefined || p.recibido === null || p.recibido === '' || !Number.isFinite(recibido)) errores.push('Ingresa el monto recibido')
        else if (recibido < totalCent) errores.push('El monto recibido es menor al total a cobrar')
        else if (recibido > 100000000) errores.push('El monto recibido no es válido')
        if (errores.length) return {errores}
        return {errores, pago: {metodo: 'efectivo', referencia: null, info: 'Efectivo', recibido: recibido / 100, cambio: (recibido - totalCent) / 100}}
    }

    if (p.metodo === 'tarjeta') {
        const t = p.tarjeta && typeof p.tarjeta === 'object' ? p.tarjeta : {}
        const numero = String(t.numero || '').replace(/[\s-]/g, '')
        if (!/^\d{13,19}$/.test(numero) || !luhn(numero)) errores.push('El número de tarjeta no es válido')
        const titular = String(t.titular || '').trim()
        if (titular.length < 3 || titular.length > 60) errores.push('Ingresa el nombre del titular')
        const venc = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(String(t.vence || '').trim())
        if (!venc) errores.push('La vigencia debe tener el formato MM/AA')
        else {
            const ahora = new Date()
            const anio = 2000 + Number(venc[2]), mes = Number(venc[1])
            if (anio < ahora.getUTCFullYear() || (anio === ahora.getUTCFullYear() && mes < ahora.getUTCMonth() + 1)) errores.push('La tarjeta está vencida')
        }
        if (!/^\d{3,4}$/.test(String(t.cvv || ''))) errores.push('El CVV debe tener 3 o 4 dígitos')
        if (!['credito', 'debito'].includes(t.tipo)) errores.push('Elige crédito o débito')
        if (errores.length) return {errores}
        if (numero === TARJETA_RECHAZADA) return {errores: ['Tarjeta rechazada por el banco emisor (simulación)'], rechazo: true}
        const auth = crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase()
        return {errores, pago: {metodo: 'tarjeta', referencia: auth, info: marcaTarjeta(numero) + ' ' + (t.tipo === 'credito' ? 'crédito' : 'débito') + ' •••• ' + numero.slice(-4), recibido: null, cambio: null}}
    }

    const tr = p.transferencia && typeof p.transferencia === 'object' ? p.transferencia : {}
    const banco = String(tr.banco || '').trim()
    if (!BANCOS.includes(banco)) errores.push('Elige el banco de origen')
    const ref = String(tr.referencia || '').trim()
    if (!/^[A-Za-z0-9]{6,30}$/.test(ref)) errores.push('La clave de rastreo o referencia debe tener de 6 a 30 letras o números')
    if (errores.length) return {errores}
    return {errores, pago: {metodo: 'transferencia', referencia: ref.toUpperCase(), info: 'Transferencia · ' + banco + ' · ref ' + ref.toUpperCase(), recibido: null, cambio: null}}
}

module.exports = {BANCOS, CUENTA_TRANSFERENCIA, METODO_TXT, leerPago}
