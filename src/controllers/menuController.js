const {db, seguro} = require('../database/db')
const {agrupar} = require('../lib/util')
const canalMenu = require('../lib/realtime').canal('menu')

// Combos vendibles hoy: la regla (activo, vigente y con todos sus platillos visibles) vive en la vista v_combos
async function combosVigentes() {
    const [filas] = await db.query("SELECT id, nombre, descripcion, precio, imagen, fin, dias_restantes, precio_regular FROM v_combos WHERE estado = 'vigente' ORDER BY precio, id")
    if (!filas.length) return []
    const [contenido] = await db.query('SELECT cp.combo_id, cp.producto_id, cp.cantidad, p.nombre, p.imagen FROM combo_productos cp JOIN productos p ON p.id = cp.producto_id WHERE cp.combo_id IN (?) ORDER BY p.categoria_id, p.id', [filas.map(c => c.id)])
    const partesDe = agrupar(contenido, 'combo_id')
    return filas.map(c => ({
        id: c.id, combo: true, nombre: c.nombre, descripcion: c.descripcion, precio: Number(c.precio), imagen: c.imagen,
        precio_regular: Number(c.precio_regular), vence: c.fin, dias_restantes: Number(c.dias_restantes),
        incluye: (partesDe.get(c.id) || []).map(x => ({producto_id: x.producto_id, nombre: x.nombre, cantidad: x.cantidad, imagen: x.imagen})),
        ingredientes: [], complementos: []
    }))
}

exports.stream = (req, res) => canalMenu.stream(req, res)
exports.avisarCambio = () => canalMenu.difundir('menu', {cuando: Date.now()})

exports.getMenu = seguro('menú', 'No se pudo cargar el menú')(async (req, res) => {
    const [categorias] = await db.query('SELECT id, nombre FROM categorias ORDER BY orden, id')
    const [productos] = await db.query('SELECT id, categoria_id, nombre, descripcion, precio, imagen FROM productos WHERE activo = 1 ORDER BY id')
    const [ingredientes] = await db.query("SELECT id, producto_id, nombre, modo, precio FROM ingredientes ORDER BY FIELD(modo, 'base', 'removible', 'extra'), id")
    const [complementos] = await db.query("SELECT pc.producto_id, c.id, c.nombre, c.tipo, c.precio FROM producto_complemento pc JOIN complementos c ON c.id = pc.complemento_id WHERE c.activo = 1 AND c.tipo = 'topping' ORDER BY c.id")
    const ingPor = agrupar(ingredientes, 'producto_id'), compPor = agrupar(complementos, 'producto_id'), prodPor = agrupar(productos, 'categoria_id')

    const menu = categorias
        .map(c => ({
            id: c.id,
            nombre: c.nombre,
            productos: (prodPor.get(c.id) || []).map(p => ({
                id: p.id, nombre: p.nombre, descripcion: p.descripcion, precio: Number(p.precio), imagen: p.imagen,
                ingredientes: (ingPor.get(p.id) || []).map(i => ({id: i.id, nombre: i.nombre, modo: i.modo, precio: Number(i.precio)})),
                complementos: (compPor.get(p.id) || []).map(x => ({id: x.id, nombre: x.nombre, tipo: x.tipo, precio: Number(x.precio)}))
            }))
        }))
        .filter(c => c.productos.length > 0)

    const combos = await combosVigentes()
    if (combos.length) menu.unshift({id: 'combos', nombre: 'Combos', esCombos: true, productos: combos})
    res.set('Cache-Control', 'no-store')
    res.json(menu)
})
