// Crea .env a partir de .env.example con contraseñas y secreto JWT aleatorios
const fs = require('fs')
const crypto = require('crypto')
if (fs.existsSync('.env')) { console.log('.env ya existe: no se modificó'); process.exit(0) }
const azar = (n) => crypto.randomBytes(n).toString('hex')
const valores = {MYSQL_ROOT_PASSWORD: azar(18), DB_PASSWORD: azar(18), JWT_SECRETO: azar(48)}
const env = fs.readFileSync('.env.example', 'utf8').replace(/^(\w+)=$/gm, (linea, k) => valores[k] ? k + '=' + valores[k] : linea)
fs.writeFileSync('.env', env, {mode: 0o600})
console.log('.env creado con valores aleatorios')
