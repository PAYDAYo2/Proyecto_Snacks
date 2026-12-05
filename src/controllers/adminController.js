const fs = require('fs')
const path = require('path')
const bcrypt = require('bcryptjs')
const {db, transaccion, hoy, seguro: envolver} = require('../database/db')
const {texto, idPositivo, fechaValida, agrupar} = require('../lib/util')
const authController = require('./authController')
const menuController = require('./menuController')
const eventos = require('./eventoController')

const CARPETAS = {productos: 'productos', eventos: 'eventos', personal: 'personal'}
const MODOS = ['base', 'removible', 'extra']
const TIPOS = ['topping']
const seguro = envolver('panel admin')

// Todo cambio del menu se avisa al instante a los kioscos abiertos
const conMenu = (fn) => seguro(async (req, res) => {
    await fn(req, res)
    if (res.statusCode < 400) menuController.avisarCambio()
})

function dinero(v, min, max) {
    if (v === '' || v === null || v === undefined) return null
    const n = Number(v)
    if (!Number.isFinite(n) || n < min || n > max) return null
    return Math.round(n * 100) / 100
}
const apagado = (v) => v === false || v === 0 || v === '0' || v === 'false'

async function leerProducto(b) {
    const errores = []
    const nombre = texto(b.nombre, 2, 100)
    if (!nombre) errores.push('El nombre del platillo debe tener entre 2 y 100 caracteres')
    const descripcion = String(b.descripcion || '').trim()
    if (descripcion.length > 255) errores.push('La descripción puede tener hasta 255 caracteres')
    const precio = dinero(b.precio, 0.01, 99999.99)
    if (precio === null) errores.push('Ingresa un precio válido (mayor a 0)')

    const categoria_id = idPositivo(b.categoria_id)
    if (!categoria_id || !(await db.query('SELECT id FROM categorias WHERE id = ?', [categoria_id]))[0].length) {
        errores.push('Elige una categoría válida')
    }
    const img = leerImagen(b.imagen); if (img.error) errores.push(img.error)

    const ingredientes = []
    if (b.ingredientes !== undefined && (!Array.isArray(b.ingredientes) || b.ingredientes.length > 40)) {
        errores.push('Lista de ingredientes no válida (máximo 40)')
    } else {
        const vistos = new Set()
        for (const i of b.ingredientes || []) {
            const nom = texto(i && i.nombre, 1, 60)
            const modo = i && i.modo
            if (!nom || !MODOS.includes(modo)) { errores.push('Cada ingrediente necesita nombre y un tipo válido (base, removible o extra)'); break }
            const precioIng = modo === 'extra' ? dinero(i.precio, 0, 999.99) : 0
            if (precioIng === null) { errores.push('El precio del extra "' + nom + '" no es válido'); break }
            if (vistos.has(nom.toLowerCase())) { errores.push('El ingrediente "' + nom + '" está repetido'); break }
            vistos.add(nom.toLowerCase())
            ingredientes.push({id: idPositivo(i.id), nombre: nom, modo, precio: precioIng})
        }
    }

    const complementos = []
    if (b.complementos !== undefined && (!Array.isArray(b.complementos) || b.complementos.length > 100)) {
        errores.push('Lista de toppings no válida')
    } else {
        const ids = [...new Set((b.complementos || []).map(idPositivo))]
        if (ids.includes(null)) errores.push('Lista de toppings no válida')
        else if (ids.length) {
            const [filas] = await db.query("SELECT id FROM complementos WHERE tipo = 'topping' AND id IN (?)", [ids])
            if (filas.length !== ids.length) errores.push('Alguno de los toppings ya no existe')
            else complementos.push(...ids)
        }
    }
    return {errores, datos: {nombre, descripcion: descripcion || null, precio, categoria_id, imagen: img.imagen, activo: apagado(b.activo) ? 0 : 1, ingredientes, complementos}}
}

// Los ingredientes con id conservan su id: un carrito abierto en un kiosco sigue siendo valido
function guardarProducto(id, d) {
    return transaccion(async (conn) => {
        if (id === null) {
            const [r] = await conn.query(
                'INSERT INTO productos (categoria_id, nombre, descripcion, precio, imagen, activo) VALUES (?, ?, ?, ?, ?, ?)',
                [d.categoria_id, d.nombre, d.descripcion, d.precio, d.imagen, d.activo])
            id = r.insertId
        } else {
            await conn.query(
                'UPDATE productos SET categoria_id = ?, nombre = ?, descripcion = ?, precio = ?, imagen = ?, activo = ? WHERE id = ?',
                [d.categoria_id, d.nombre, d.descripcion, d.precio, d.imagen, d.activo, id])
        }
        const [actuales] = await conn.query('SELECT id FROM ingredientes WHERE producto_id = ?', [id])
        const idsActuales = new Set(actuales.map(r => r.id))
        const conservar = new Set(d.ingredientes.filter(i => i.id && idsActuales.has(i.id)).map(i => i.id))
        const borrar = [...idsActuales].filter(x => !conservar.has(x))
        if (borrar.length) await conn.query('DELETE FROM ingredientes WHERE producto_id = ? AND id IN (?)', [id, borrar])
        for (const i of d.ingredientes) {
            if (conservar.has(i.id)) {
                await conn.query('UPDATE ingredientes SET nombre = ?, modo = ?, precio = ? WHERE id = ? AND producto_id = ?', [i.nombre, i.modo, i.precio, i.id, id])
            } else {
                await conn.query('INSERT INTO ingredientes (producto_id, nombre, modo, precio) VALUES (?, ?, ?, ?)', [id, i.nombre, i.modo, i.precio])
            }
        }
        await conn.query('DELETE FROM producto_complemento WHERE producto_id = ?', [id])
        if (d.complementos.length) {
            await conn.query('INSERT INTO producto_complemento (producto_id, complemento_id) VALUES ?', [d.complementos.map(c => [id, c])])
        }
        return id
    })
}

exports.catalogo = seguro(async (req, res) => {
    const [categorias] = await db.query('SELECT id, nombre, orden FROM categorias ORDER BY orden, id')
    const [productos] = await db.query('SELECT id, categoria_id, nombre, descripcion, precio, imagen, activo FROM productos ORDER BY categoria_id, id')
    const [ingredientes] = await db.query("SELECT id, producto_id, nombre, modo, precio FROM ingredientes ORDER BY FIELD(modo, 'base', 'removible', 'extra'), id")
    const [vinculos] = await db.query('SELECT producto_id, complemento_id FROM producto_complemento')
    const [complementos] = await db.query('SELECT id, nombre, tipo, precio, activo FROM complementos WHERE tipo = \'topping\' ORDER BY nombre')

    const [espacios] = await db.query('SELECT id, nombre, cuota_hora, capacidad, imagen, activo, deposito FROM espacios ORDER BY id')
    const [inflables] = await db.query('SELECT id, nombre, precio, deposito, estado, imagen, activo FROM inflables ORDER BY id')
    const [paquetes] = await db.query('SELECT id, nombre, descripcion, precio, personas_max, activo FROM paquetes_evento ORDER BY precio, id')
    const contenido = await eventos.itemsDePaquetes(paquetes.map(p => p.id))
    const [combos] = await db.query('SELECT id, nombre, descripcion, precio, imagen, inicio, fin, activo, estado, precio_regular FROM v_combos ORDER BY fecha_fin DESC, id DESC')
    const [partes] = await db.query('SELECT combo_id, producto_id, cantidad FROM combo_productos')
    const ingPor = agrupar(ingredientes, 'producto_id'), vincPor = agrupar(vinculos, 'producto_id'), partesPor = agrupar(partes, 'combo_id')

    res.json({
        categorias,
        productos: productos.map(p => ({
            id: p.id, categoria_id: p.categoria_id, nombre: p.nombre, descripcion: p.descripcion || '', imagen: p.imagen,
            precio: Number(p.precio), activo: p.activo === 1,
            ingredientes: (ingPor.get(p.id) || []).map(i => ({id: i.id, nombre: i.nombre, modo: i.modo, precio: Number(i.precio)})),
            complementos: (vincPor.get(p.id) || []).map(v => v.complemento_id)
        })),
        complementos: complementos.map(c => ({id: c.id, nombre: c.nombre, tipo: c.tipo, precio: Number(c.precio), activo: c.activo === 1})),
        espacios: espacios.map(e => ({id: e.id, nombre: e.nombre, cuota_hora: Number(e.cuota_hora), capacidad: e.capacidad, imagen: e.imagen, activo: e.activo === 1, deposito: Number(e.deposito)})),
        inflables: inflables.map(i => ({id: i.id, nombre: i.nombre, precio: Number(i.precio), deposito: Number(i.deposito), estado: i.estado, imagen: i.imagen, activo: i.activo === 1})),
        paquetes: paquetes.map(p => ({id: p.id, nombre: p.nombre, descripcion: p.descripcion || '', precio: Number(p.precio), personas_max: p.personas_max, activo: p.activo === 1, items: contenido.get(p.id) || []})),
        combos: combos.map(c => ({id: c.id, nombre: c.nombre, descripcion: c.descripcion || '', precio: Number(c.precio), imagen: c.imagen, inicio: c.inicio, fin: c.fin, activo: c.activo === 1,
            estado: c.estado, precio_regular: Number(c.precio_regular),
            productos: (partesPor.get(c.id) || []).map(x => ({producto_id: x.producto_id, cantidad: x.cantidad}))})),
        hoy: await hoy()
    })
})

exports.crearProducto = conMenu(async (req, res) => {
    const {errores, datos} = await leerProducto(req.body)
    if (errores.length) return res.status(400).json({errores})
    res.status(201).json({id: await guardarProducto(null, datos)})
})

exports.editarProducto = conMenu(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Platillo no válido']})
    if (!(await db.query('SELECT id FROM productos WHERE id = ?', [id]))[0].length) return res.status(404).json({errores: ['El platillo no existe']})
    const {errores, datos} = await leerProducto(req.body)
    if (errores.length) return res.status(400).json({errores})
    await guardarProducto(id, datos)
    res.json({id})
})

exports.visibilidadProducto = conMenu(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Platillo no válido']})
    const [r] = await db.query('UPDATE productos SET activo = ? WHERE id = ?', [apagado(req.body.activo) ? 0 : 1, id])
    if (!r.affectedRows) return res.status(404).json({errores: ['El platillo no existe']})
    res.json({id})
})

// Lo que ya aparece en el historial no se borra (romperia sus referencias): se desactiva.
// `tabla` y `usos` son siempre textos fijos del codigo.
function eliminarOArchivar(tabla, usos, invalido, noExiste) {
    return async (req, res) => {
        const id = idPositivo(req.params.id)
        if (!id) return res.status(400).json({errores: [invalido]})
        const [[{n}]] = await db.query('SELECT ' + usos.map(u => '(SELECT COUNT(*) FROM ' + u + ' = ?)').join(' + ') + ' AS n', usos.map(() => id))
        const [r] = n > 0
            ? await db.query('UPDATE ' + tabla + ' SET activo = 0 WHERE id = ?', [id])
            : await db.query('DELETE FROM ' + tabla + ' WHERE id = ?', [id])
        if (!r.affectedRows) return res.status(404).json({errores: [noExiste]})
        res.json({id, archivado: n > 0})
    }
}

// Tampoco se borra un platillo que forma parte de un combo o paquete
exports.eliminarProducto = conMenu(eliminarOArchivar('productos', ['pedido_detalle WHERE producto_id', 'combo_productos WHERE producto_id', 'paquete_items WHERE producto_id'], 'Platillo no válido', 'El platillo no existe'))

function leerComplemento(b) {
    const errores = []
    const nombre = texto(b.nombre, 2, 60)
    if (!nombre) errores.push('El nombre debe tener entre 2 y 60 caracteres')
    if (!TIPOS.includes(b.tipo)) errores.push('El tipo de complemento no es válido')
    const precio = dinero(b.precio, 0, 999.99)
    if (precio === null) errores.push('Ingresa un precio válido (0 o más)')
    return {errores, datos: {nombre, tipo: b.tipo, precio, activo: apagado(b.activo) ? 0 : 1}}
}

exports.crearComplemento = conMenu(async (req, res) => {
    const {errores, datos} = leerComplemento(req.body)
    if (errores.length) return res.status(400).json({errores})
    const [r] = await db.query('INSERT INTO complementos (nombre, tipo, precio, activo) VALUES (?, ?, ?, ?)', [datos.nombre, datos.tipo, datos.precio, datos.activo])
    res.status(201).json({id: r.insertId})
})

exports.editarComplemento = conMenu(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Elemento no válido']})
    const {errores, datos} = leerComplemento(req.body)
    if (errores.length) return res.status(400).json({errores})
    const [r] = await db.query('UPDATE complementos SET nombre = ?, tipo = ?, precio = ?, activo = ? WHERE id = ?', [datos.nombre, datos.tipo, datos.precio, datos.activo, id])
    if (!r.affectedRows) return res.status(404).json({errores: ['El elemento no existe']})
    res.json({id})
})

// Los pedidos guardan nombre y precio de cada topping: borrarlo no afecta el historial
exports.eliminarComplemento = conMenu(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Elemento no válido']})
    const [r] = await db.query('DELETE FROM complementos WHERE id = ?', [id])
    if (!r.affectedRows) return res.status(404).json({errores: ['El elemento no existe']})
    res.json({id})
})

async function nombreCategoriaLibre(nombre, idActual) {
    const [filas] = await db.query('SELECT id FROM categorias WHERE nombre = ? AND id <> ?', [nombre, idActual || 0])
    return filas.length === 0
}

exports.crearCategoria = conMenu(async (req, res) => {
    const nombre = texto(req.body.nombre, 2, 60)
    if (!nombre) return res.status(400).json({errores: ['El nombre de la categoría debe tener entre 2 y 60 caracteres']})
    if (!(await nombreCategoriaLibre(nombre))) return res.status(400).json({errores: ['Ya existe una categoría con ese nombre']})
    const [[{siguiente}]] = await db.query('SELECT COALESCE(MAX(orden), 0) + 1 AS siguiente FROM categorias')
    const [r] = await db.query('INSERT INTO categorias (nombre, orden) VALUES (?, ?)', [nombre, siguiente])
    res.status(201).json({id: r.insertId})
})

exports.editarCategoria = conMenu(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Categoría no válida']})
    const nombre = texto(req.body.nombre, 2, 60)
    if (!nombre) return res.status(400).json({errores: ['El nombre de la categoría debe tener entre 2 y 60 caracteres']})
    if (!(await nombreCategoriaLibre(nombre, id))) return res.status(400).json({errores: ['Ya existe una categoría con ese nombre']})
    const [r] = await db.query('UPDATE categorias SET nombre = ? WHERE id = ?', [nombre, id])
    if (!r.affectedRows) return res.status(404).json({errores: ['La categoría no existe']})
    res.json({id})
})

// Intercambia con la vecina y renumera todas (1..n) para que nunca haya empates
exports.moverCategoria = conMenu(async (req, res) => {
    const id = idPositivo(req.params.id)
    const dir = req.body.direccion
    if (!id || !['arriba', 'abajo'].includes(dir)) return res.status(400).json({errores: ['Movimiento no válido']})
    const existe = await transaccion(async (conn) => {
        const [filas] = await conn.query('SELECT id FROM categorias ORDER BY orden, id FOR UPDATE')
        const lista = filas.map(f => f.id)
        const i = lista.indexOf(id)
        if (i === -1) return false
        const j = dir === 'arriba' ? i - 1 : i + 1
        if (j >= 0 && j < lista.length) [lista[i], lista[j]] = [lista[j], lista[i]]
        await conn.query('UPDATE categorias SET orden = CASE id ' + lista.map(() => 'WHEN ? THEN ? ').join('') + 'END WHERE id IN (?)', [...lista.flatMap((cid, n) => [cid, n + 1]), lista])
        return true
    })
    if (!existe) return res.status(404).json({errores: ['La categoría no existe']})
    res.json({id})
})

exports.eliminarCategoria = conMenu(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Categoría no válida']})
    const [[{n}]] = await db.query('SELECT COUNT(*) AS n FROM productos WHERE categoria_id = ?', [id])
    if (n > 0) return res.status(409).json({errores: ['La categoría tiene ' + n + (n === 1 ? ' platillo' : ' platillos') + '. Muévelos a otra categoría o elimínalos antes de borrarla.']})
    const [r] = await db.query('DELETE FROM categorias WHERE id = ?', [id])
    if (!r.affectedRows) return res.status(404).json({errores: ['La categoría no existe']})
    res.json({id})
})

function leerImagen(v) {
    const imagen = v ? String(v) : null
    return {imagen, error: imagen && !/^[A-Za-z0-9._-]{1,100}$/.test(imagen) ? 'La imagen no es válida' : null}
}
// Deposito en garantia (0 = sin deposito): se cobra aparte y se reembolsa al devolver
function leerDeposito(v, errores) {
    const deposito = v === undefined || v === null || v === '' ? 0 : dinero(v, 0, 99999.99)
    if (deposito === null) errores.push('Ingresa un depósito válido (0 o más)')
    return deposito
}
function leerEspacio(b) {
    const errores = []
    const nombre = texto(b.nombre, 2, 80)
    if (!nombre) errores.push('El nombre debe tener entre 2 y 80 caracteres')
    const cuota = dinero(b.cuota_hora, 0.01, 99999.99)
    if (cuota === null) errores.push('Ingresa una cuota por hora válida (mayor a 0)')
    const capacidad = Number(b.capacidad)
    if (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > 2000) errores.push('La capacidad debe ser un número entre 1 y 2000')
    const deposito = leerDeposito(b.deposito, errores)
    const img = leerImagen(b.imagen); if (img.error) errores.push(img.error)
    return {errores, datos: {nombre, cuota_hora: cuota, capacidad, deposito, imagen: img.imagen, activo: apagado(b.activo) ? 0 : 1}}
}
function leerInflable(b) {
    const errores = []
    const nombre = texto(b.nombre, 2, 80)
    if (!nombre) errores.push('El nombre debe tener entre 2 y 80 caracteres')
    const precio = dinero(b.precio, 0, 99999.99)
    if (precio === null) errores.push('Ingresa un precio de renta válido (0 o más)')
    const deposito = leerDeposito(b.deposito, errores)
    const img = leerImagen(b.imagen); if (img.error) errores.push(img.error)
    return {errores, datos: {nombre, precio, deposito, imagen: img.imagen, activo: apagado(b.activo) ? 0 : 1}}
}

exports.crearEspacio = seguro(async (req, res) => {
    const {errores, datos: d} = leerEspacio(req.body)
    if (errores.length) return res.status(400).json({errores})
    const [r] = await db.query('INSERT INTO espacios (nombre, cuota_hora, capacidad, deposito, imagen, activo) VALUES (?, ?, ?, ?, ?, ?)', [d.nombre, d.cuota_hora, d.capacidad, d.deposito, d.imagen, d.activo])
    res.status(201).json({id: r.insertId})
})
exports.editarEspacio = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Espacio no válido']})
    const {errores, datos: d} = leerEspacio(req.body)
    if (errores.length) return res.status(400).json({errores})
    const [r] = await db.query('UPDATE espacios SET nombre = ?, cuota_hora = ?, capacidad = ?, deposito = ?, imagen = ?, activo = ? WHERE id = ?', [d.nombre, d.cuota_hora, d.capacidad, d.deposito, d.imagen, d.activo, id])
    if (!r.affectedRows) return res.status(404).json({errores: ['El espacio no existe']})
    res.json({id})
})
exports.eliminarEspacio = seguro(eliminarOArchivar('espacios', ['reservaciones WHERE espacio_id'], 'Espacio no válido', 'El espacio no existe'))

exports.crearInflable = seguro(async (req, res) => {
    const {errores, datos: d} = leerInflable(req.body)
    if (errores.length) return res.status(400).json({errores})
    const [r] = await db.query('INSERT INTO inflables (nombre, precio, deposito, imagen, activo) VALUES (?, ?, ?, ?, ?)', [d.nombre, d.precio, d.deposito, d.imagen, d.activo])
    res.status(201).json({id: r.insertId})
})
exports.editarInflable = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Inflable no válido']})
    const {errores, datos: d} = leerInflable(req.body)
    if (errores.length) return res.status(400).json({errores})
    const [r] = await db.query('UPDATE inflables SET nombre = ?, precio = ?, deposito = ?, imagen = ?, activo = ? WHERE id = ?', [d.nombre, d.precio, d.deposito, d.imagen, d.activo, id])
    if (!r.affectedRows) return res.status(404).json({errores: ['El inflable no existe']})
    res.json({id})
})
const archivarInflable = eliminarOArchivar('inflables', ['reservacion_inflables WHERE inflable_id'], 'Inflable no válido', 'El inflable no existe')
exports.eliminarInflable = seguro(async (req, res) => {
    const [[inf]] = await db.query('SELECT estado FROM inflables WHERE id = ?', [idPositivo(req.params.id) || 0])
    if (inf && inf.estado === 'rentado') return res.status(409).json({errores: ['Este inflable está rentado actualmente: registra primero su devolución en caja']})
    await archivarInflable(req, res)
})

// Paquetes de evento: contenido con cantidades fijas, para que cocina sepa exactamente que preparar
async function leerPaquete(b) {
    const errores = []
    const nombre = texto(b.nombre, 2, 80)
    if (!nombre) errores.push('El nombre debe tener entre 2 y 80 caracteres')
    const descripcion = String(b.descripcion || '').trim()
    if (descripcion.length > 255) errores.push('La descripción puede tener hasta 255 caracteres')
    const precio = dinero(b.precio, 0.01, 999999.99)
    if (precio === null) errores.push('Ingresa un precio válido (mayor a 0)')
    const personas = Number(b.personas_max)
    if (!Number.isInteger(personas) || personas < 1 || personas > 2000) errores.push('Las personas incluidas deben ser un número entre 1 y 2000')
    const crudos = Array.isArray(b.items) ? b.items : []
    if (!crudos.length) errores.push('Agrega al menos un platillo o bebida con su cantidad')
    if (crudos.length > 20) errores.push('Un paquete puede tener hasta 20 conceptos')
    const ids = crudos.map(i => Number(i && i.producto_id)).filter(n => Number.isInteger(n) && n > 0)
    const [prods] = ids.length ? await db.query('SELECT id, nombre FROM productos WHERE id IN (?)', [ids]) : [[]]
    const nombreDe = new Map(prods.map(p => [p.id, p.nombre]))
    const items = [], vistos = new Set()
    crudos.slice(0, 20).forEach((i, n) => {
        i = i || {}
        const idp = Number(i.producto_id)
        const conProducto = Number.isInteger(idp) && idp > 0
        if (conProducto && !nombreDe.has(idp)) { errores.push('Concepto ' + (n + 1) + ': el platillo ya no existe en el menú'); return }
        const desc = conProducto ? nombreDe.get(idp) : texto(i.descripcion, 2, 80)
        if (!desc) { errores.push('Concepto ' + (n + 1) + ': escribe qué incluye (2 a 80 caracteres)'); return }
        const cantidad = Number(i.cantidad)
        if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 5000) { errores.push('«' + desc + '»: la cantidad debe ser un número entero entre 1 y 5000'); return }
        const clave = desc.toLowerCase()
        if (vistos.has(clave)) { errores.push('«' + desc + '» está repetido: junta las cantidades en un solo concepto'); return }
        vistos.add(clave)
        items.push({producto_id: conProducto ? idp : null, descripcion: desc, cantidad})
    })
    return {errores, datos: {nombre, descripcion: descripcion || null, precio, personas_max: personas, activo: apagado(b.activo) ? 0 : 1, items}}
}
// Con platillo ligado, la descripcion queda vacia y el nombre sale del platillo (3FN)
async function guardarItems(q, id, items) {
    await q.query('DELETE FROM paquete_items WHERE paquete_id = ?', [id])
    await q.query('INSERT INTO paquete_items (paquete_id, producto_id, descripcion, cantidad, orden) VALUES ?', [items.map((it, i) => [id, it.producto_id, it.producto_id ? null : it.descripcion, it.cantidad, i])])
}
exports.crearPaquete = seguro(async (req, res) => {
    const {errores, datos: d} = await leerPaquete(req.body)
    if (errores.length) return res.status(400).json({errores})
    const id = await transaccion(async (conn) => {
        const [r] = await conn.query('INSERT INTO paquetes_evento (nombre, descripcion, precio, personas_max, activo) VALUES (?, ?, ?, ?, ?)', [d.nombre, d.descripcion, d.precio, d.personas_max, d.activo])
        await guardarItems(conn, r.insertId, d.items)
        return r.insertId
    })
    res.status(201).json({id})
})
// Las rentas ya vendidas no cambian: su comanda de cocina guardo una copia del contenido
exports.editarPaquete = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Paquete no válido']})
    const {errores, datos: d} = await leerPaquete(req.body)
    if (errores.length) return res.status(400).json({errores})
    const existe = await transaccion(async (conn) => {
        const [r] = await conn.query('UPDATE paquetes_evento SET nombre = ?, descripcion = ?, precio = ?, personas_max = ?, activo = ? WHERE id = ?', [d.nombre, d.descripcion, d.precio, d.personas_max, d.activo, id])
        if (r.affectedRows) await guardarItems(conn, id, d.items)
        return r.affectedRows > 0
    })
    if (!existe) return res.status(404).json({errores: ['El paquete no existe']})
    res.json({id})
})
exports.eliminarPaquete = seguro(eliminarOArchivar('paquetes_evento', ['reservaciones WHERE paquete_id'], 'Paquete no válido', 'El paquete no existe'))

// Se valida por contenido (firma del archivo), no por extension
exports.subirImagen = seguro(async (req, res) => {
    const buf = req.body
    if (!Buffer.isBuffer(buf) || buf.length < 12) {
        return res.status(400).json({errores: ['Selecciona una imagen PNG, JPG o WEBP de hasta 3 MB']})
    }
    let ext = null
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = 'png'
    else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ext = 'jpg'
    else if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') ext = 'webp'
    if (!ext) return res.status(400).json({errores: ['El archivo no es una imagen PNG, JPG o WEBP válida']})

    let base = 'platillo'
    try { base = decodeURIComponent(String(req.get('X-Nombre') || 'platillo')) } catch (e) { /* nombre invalido: usa el generico */ }
    base = base.replace(/\.[^.]*$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'platillo'
    const nombre = base + '-' + Date.now().toString(36) + '.' + ext
    const carpeta = path.join(__dirname, '..', 'public', 'img', CARPETAS[req.query.carpeta] || 'productos')
    await fs.promises.mkdir(carpeta, {recursive: true})
    await fs.promises.writeFile(path.join(carpeta, nombre), buf)
    res.status(201).json({imagen: nombre})
})

// Combos: platillos con precio especial que el kiosco ofrece entre fecha_inicio y fecha_fin (inclusive)
async function leerCombo(b) {
    const errores = []
    const nombre = texto(b.nombre, 2, 100)
    if (!nombre) errores.push('El nombre del combo debe tener entre 2 y 100 caracteres')
    const descripcion = String(b.descripcion || '').trim()
    if (descripcion.length > 255) errores.push('La descripción puede tener hasta 255 caracteres')
    const precio = dinero(b.precio, 0.01, 99999.99)
    if (precio === null) errores.push('Ingresa un precio de combo válido (mayor a 0)')
    const inicio = fechaValida(b.inicio) ? b.inicio : null, fin = fechaValida(b.fin) ? b.fin : null
    if (!inicio || !fin) errores.push('Elige las fechas de inicio y fin de la vigencia')
    else if (fin < inicio) errores.push('La fecha de fin no puede ser anterior a la de inicio')
    const img = leerImagen(b.imagen); if (img.error) errores.push(img.error)

    const productos = []
    if (!Array.isArray(b.productos) || b.productos.length < 1 || b.productos.length > 12) {
        errores.push('Agrega los platillos que incluye el combo (de 1 a 12 distintos)')
    } else {
        const vistos = new Set()
        for (const x of b.productos) {
            const id = idPositivo(x && x.producto_id), cantidad = Number(x && x.cantidad)
            if (!id || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 10) { errores.push('Cada platillo del combo necesita una cantidad de 1 a 10'); break }
            if (vistos.has(id)) { errores.push('Hay un platillo repetido en el combo: ajusta su cantidad en lugar de agregarlo dos veces'); break }
            vistos.add(id); productos.push({producto_id: id, cantidad})
        }
        if (productos.length && productos.reduce((s, x) => s + x.cantidad, 0) < 2) errores.push('Un combo debe incluir al menos 2 piezas')
        if (!errores.length) {
            const [filas] = await db.query('SELECT id FROM productos WHERE id IN (?)', [productos.map(x => x.producto_id)])
            if (filas.length !== productos.length) errores.push('Alguno de los platillos del combo ya no existe')
        }
    }
    return {errores, datos: {nombre, descripcion: descripcion || null, precio, inicio, fin, imagen: img.imagen, activo: apagado(b.activo) ? 0 : 1, productos}}
}
function guardarCombo(id, d) {
    return transaccion(async (conn) => {
        if (id === null) {
            const [r] = await conn.query('INSERT INTO combos (nombre, descripcion, precio, imagen, fecha_inicio, fecha_fin, activo) VALUES (?, ?, ?, ?, ?, ?, ?)', [d.nombre, d.descripcion, d.precio, d.imagen, d.inicio, d.fin, d.activo])
            id = r.insertId
        } else {
            await conn.query('UPDATE combos SET nombre = ?, descripcion = ?, precio = ?, imagen = ?, fecha_inicio = ?, fecha_fin = ?, activo = ? WHERE id = ?', [d.nombre, d.descripcion, d.precio, d.imagen, d.inicio, d.fin, d.activo, id])
            await conn.query('DELETE FROM combo_productos WHERE combo_id = ?', [id])
        }
        await conn.query('INSERT INTO combo_productos (combo_id, producto_id, cantidad) VALUES ?', [d.productos.map(x => [id, x.producto_id, x.cantidad])])
        return id
    })
}
exports.crearCombo = conMenu(async (req, res) => {
    const {errores, datos} = await leerCombo(req.body)
    if (errores.length) return res.status(400).json({errores})
    res.status(201).json({id: await guardarCombo(null, datos)})
})
exports.editarCombo = conMenu(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Combo no válido']})
    if (!(await db.query('SELECT id FROM combos WHERE id = ?', [id]))[0].length) return res.status(404).json({errores: ['El combo no existe']})
    const {errores, datos} = await leerCombo(req.body)
    if (errores.length) return res.status(400).json({errores})
    await guardarCombo(id, datos)
    res.json({id})
})
exports.eliminarCombo = conMenu(eliminarOArchivar('combos', ['pedido_detalle WHERE combo_id'], 'Combo no válido', 'El combo no existe'))

// Empleados: siempre queda al menos un admin y nadie se quita a si mismo el rol de admin ni se da de baja.
// Cambiar usuario, rol o contraseña cierra sus sesiones abiertas (trg_usuarios_bu sube sesion_version).
function leerUsuario(b, nuevo) {
    const errores = []
    const nombre = texto(b.nombre, 2, 100)
    if (!nombre) errores.push('El nombre debe tener entre 2 y 100 caracteres')
    const usuario = String(b.usuario || '').trim().toLowerCase()
    if (!authController.USUARIO_VALIDO.test(usuario)) errores.push('El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo (sin espacios)')
    if (!authController.ROLES.includes(b.rol)) errores.push('Elige un rol válido')
    const password = b.password === undefined || b.password === null ? '' : String(b.password)
    if (nuevo || password !== '') authController.validarPassword(password, errores)
    const img = leerImagen(b.foto); if (img.error) errores.push('La foto no es válida')
    return {errores, datos: {nombre, usuario, rol: b.rol, password, foto: img.imagen}}
}
const ultimoAdmin = async (conn) => (await conn.query("SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'admin' AND activo = 1 FOR UPDATE"))[0][0].n <= 1
const usuarioOcupado = (res, usuario) => res.status(409).json({errores: ['El usuario «' + usuario + '» ya existe: elige otro']})
const usuarioPublico = (u) => ({id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol, foto: u.foto, creado: u.creado})

exports.listarUsuarios = seguro(async (req, res) => {
    const [filas] = await db.query("SELECT id, nombre, usuario, rol, foto, DATE_FORMAT(creado_en, '%d/%m/%Y') AS creado FROM usuarios WHERE activo = 1 ORDER BY FIELD(rol, 'admin', 'cajero', 'cocina', 'mantenimiento'), nombre")
    res.json({yo: req.user.id, usuarios: filas.map(usuarioPublico)})
})

exports.crearUsuario = seguro(async (req, res) => {
    const {errores, datos: d} = leerUsuario(req.body, true)
    if (errores.length) return res.status(400).json({errores})
    if ((await db.query('SELECT id FROM usuarios WHERE usuario = ?', [d.usuario]))[0].length) return usuarioOcupado(res, d.usuario)
    const hash = await bcrypt.hash(d.password, 10)
    try {
        const [r] = await db.query('INSERT INTO usuarios (nombre, usuario, password, rol, foto) VALUES (?, ?, ?, ?, ?)', [d.nombre, d.usuario, hash, d.rol, d.foto])
        res.status(201).json({id: r.insertId})
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return usuarioOcupado(res, d.usuario)
        throw error
    }
})

exports.editarUsuario = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Empleado no válido']})
    const {errores, datos: d} = leerUsuario(req.body, false)
    if (errores.length) return res.status(400).json({errores})
    const hash = d.password !== '' ? await bcrypt.hash(d.password, 10) : null
    let r
    try {
        r = await transaccion(async (conn) => {
            const [[actual]] = await conn.query('SELECT id, usuario, rol, sesion_version FROM usuarios WHERE id = ? AND activo = 1 FOR UPDATE', [id])
            if (!actual) return {status: 404, error: 'El empleado no existe'}
            if (actual.rol === 'admin' && d.rol !== 'admin') {
                if (id === req.user.id) return {status: 409, error: 'No puedes quitarte a ti mismo el rol de administrador'}
                if (await ultimoAdmin(conn)) return {status: 409, error: 'Debe quedar al menos un administrador'}
            }
            if (d.usuario !== actual.usuario && (await conn.query('SELECT id FROM usuarios WHERE usuario = ? AND id <> ?', [d.usuario, id]))[0].length) return {status: 409, usado: true}
            await conn.query('UPDATE usuarios SET nombre = ?, usuario = ?, rol = ?, foto = ?, password = COALESCE(?, password) WHERE id = ?', [d.nombre, d.usuario, d.rol, d.foto, hash, id])
            const [[{sesion_version: version}]] = await conn.query('SELECT sesion_version FROM usuarios WHERE id = ?', [id])
            return {version, cierra: version !== actual.sesion_version}
        })
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return usuarioOcupado(res, d.usuario)
        throw error
    }
    if (r.usado) return usuarioOcupado(res, d.usuario)
    if (r.error) return res.status(r.status).json({errores: [r.error]})
    // Si el admin se edito a si mismo, se renueva su sesion para que no lo saque del panel
    if (id === req.user.id) authController.emitirSesion(res, {id, usuario: d.usuario, nombre: d.nombre, rol: d.rol, sesion_version: r.version})
    res.json({id, sesiones_cerradas: r.cierra && id !== req.user.id})
})

// Baja logica: el historial apunta al id del empleado, asi que se desactiva y su usuario queda libre para reutilizarse
exports.eliminarUsuario = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Empleado no válido']})
    if (id === req.user.id) return res.status(409).json({errores: ['No puedes eliminar tu propia cuenta mientras la usas']})
    const r = await transaccion(async (conn) => {
        const [[u]] = await conn.query('SELECT id, rol FROM usuarios WHERE id = ? AND activo = 1 FOR UPDATE', [id])
        if (!u) return {status: 404, error: 'El empleado no existe'}
        if (u.rol === 'admin' && await ultimoAdmin(conn)) return {status: 409, error: 'Debe quedar al menos un administrador'}
        await conn.query("UPDATE usuarios SET activo = 0, usuario = LEFT(CONCAT(usuario, '~', id), 50) WHERE id = ?", [id])
        return {}
    })
    if (r.error) return res.status(r.status).json({errores: [r.error]})
    res.json({id})
})
