const path = require('path')
require('dotenv').config({path: path.join(__dirname, '..', '.env'), quiet: true})

const faltantes = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_DATABASE', 'JWT_SECRETO'].filter(k => !process.env[k])
if (faltantes.length || process.env.JWT_SECRETO.length < 32) {
    console.error('Configuración incompleta: revisa el archivo .env (copia .env.example).' +
        (faltantes.length ? ' Faltan: ' + faltantes.join(', ') + '.' : ' JWT_SECRETO debe tener al menos 32 caracteres.'))
    process.exit(1)
}

const express = require('express')
const cookieParser = require('cookie-parser')
const {esperar} = require('./database/db')

const app = express()
app.disable('x-powered-by')
app.set('view engine', 'ejs')
app.set('views', path.join(__dirname, 'views'))

app.use((req, res, next) => {
    res.set({
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'same-origin'
    })
    next()
})
app.use(express.static(path.join(__dirname, 'public')))
app.use(express.urlencoded({extended: false}))
app.use(express.json())
app.use((req, res, next) => { if (req.body === undefined) req.body = {}; next() })
app.use(cookieParser())

app.use('/', require('./routes/router'))

app.use((req, res) => res.status(404).render('404'))

// Ultimo recurso: nunca se envia la traza al cliente
app.use((err, req, res, next) => {
    const status = err.type === 'entity.parse.failed' ? 400 : err.type === 'entity.too.large' ? 413 : 500
    if (status === 500) console.log('Error no controlado en ' + req.method + ' ' + req.path + ': ' + err)
    if (res.headersSent) return next(err)
    const mensaje = {400: 'La petición no tiene un formato válido', 413: 'La petición es demasiado grande', 500: 'Ocurrió un error en el servidor. Intenta de nuevo.'}[status]
    if (req.path.startsWith('/api/') || req.is('json')) return res.status(status).json({errores: [mensaje]})
    res.status(status).type('text').send(mensaje)
})

const PUERTO = Number(process.env.PORT) || 3000
esperar()
    .catch(error => console.log('Aviso: la base de datos no respondió al arrancar: ' + error))
    .finally(() => {
        app.listen(PUERTO, () => console.log('Servidor activo en el puerto ' + PUERTO))
        require('./controllers/inflableController').iniciarTareas()
    })
