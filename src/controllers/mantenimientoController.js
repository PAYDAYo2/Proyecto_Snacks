// Estados de inflable: disponible, rentado, limpieza y mantenimiento. 'rentado' solo lo ponen y quitan la entrega
// y la devolucion en caja; en limpieza o mantenimiento no se renta hasta que aqui se marque disponible.
const {db, llamar, hoy, seguro: envolver} = require('../database/db')
const {idPositivo} = require('../lib/util')
const realtime = require('../lib/realtime')
const canalInflables = realtime.canal('inflables')
const canalCaja = realtime.canal('caja')
const seguro = envolver('mantenimiento')

const ETIQUETA_ESTADO = {disponible: 'disponible', rentado: 'rentado actualmente', limpieza: 'en limpieza', mantenimiento: 'en mantenimiento'}

function avisar() {
    canalInflables.difundir('inflables', {})
    canalCaja.difundir('inflables', {})
}

const historialApi = (h) => ({inflable: h.inflable_nombre, anterior: h.estado_anterior, nuevo: h.estado_nuevo, motivo: h.motivo, folio: h.folio, usuario: h.usuario, cuando: h.cuando})

exports.listar = seguro(async (req, res) => {
    const [inflables] = await db.query('SELECT * FROM v_inflables_estado WHERE activo = 1 ORDER BY id')
    const [hist] = await db.query('SELECT inflable_nombre, estado_anterior, estado_nuevo, motivo, folio, usuario, cuando FROM v_inflable_historial ORDER BY id DESC LIMIT 60')
    res.set('Cache-Control', 'no-store')
    res.json({
        hoy: await hoy(),
        inflables: inflables.map(i => ({
            id: i.id, nombre: i.nombre, imagen: i.imagen, estado: i.estado, desde: i.desde, minutos: i.minutos === null ? null : Number(i.minutos),
            proxima: i.prox_id ? {folio: i.prox_folio, fecha: i.prox_fecha, inicio: i.prox_inicio, cliente: i.prox_cliente, dias: Number(i.prox_dias)} : null,
            ultimo: i.ult_usuario ? {motivo: i.ult_motivo, usuario: i.ult_usuario} : null
        })),
        historial: hist.map(historialApi)
    })
})

// Estado valido, existencia y "ya esta en ese estado" los valida sp_inflable_cambiar_estado
exports.cambiarEstado = seguro(async (req, res) => {
    const id = idPositivo(req.params.id)
    if (!id) return res.status(400).json({errores: ['Inflable no válido']})
    const nuevo = String(req.body.estado || '')
    const motivo = String(req.body.motivo || '').trim()
    if (motivo.length > 255) return res.status(400).json({errores: ['El motivo puede tener hasta 255 caracteres']})
    if (nuevo === 'mantenimiento' && motivo.length < 3) return res.status(400).json({errores: ['Describe qué reparación necesita (mínimo 3 caracteres)']})
    const r = await llamar('sp_inflable_cambiar_estado', [id, nuevo, motivo, req.user.id])
    avisar()
    res.json(r)
})

exports.stream = (req, res) => canalInflables.stream(req, res)
Object.assign(exports, {ETIQUETA_ESTADO, avisar, historialApi})
