# Snacks & More

Sistema web para la operación de un negocio de comida rápida con renta de inflables y salón de fiestas infantiles.

Incluye un kiosco de autoservicio para los clientes y paneles para el personal de caja, cocina, mantenimiento y administración.

## Tecnologías

- Node.js 24 y Express 5
- MySQL 9
- EJS, CSS y JavaScript
- JSON Web Tokens y bcrypt
- Docker y Docker Compose

## Módulos

- **Kiosco:** menú por categorías, personalización de platillos, combos y carrito de compra.
- **Caja:** cobro de pedidos, reembolsos, registro de rentas de salón e inflables, calendario y devoluciones.
- **Cocina:** tablero de comandas por estado y comandas de eventos.
- **Mantenimiento:** control de limpieza y reparación de inflables.
- **Administración:** resumen de ventas, historiales, catálogo de productos, combos, inflables, paquetes, espacios y trabajadores.

## Perfiles

| Perfil | Ruta | Acceso |
|---|---|---|
| Administrador | `/admin` | Todo el sistema |
| Caja | `/caja` | Cobros, rentas y devoluciones |
| Cocina | `/cocina` | Comandas |
| Mantenimiento | `/mantenimiento` | Estado de los inflables |
| Cliente | `/` | Kiosco (sin inicio de sesión) |

Cada perfil solo puede entrar a las secciones que le corresponden. La validación se hace en el servidor mediante JWT.

## Instalación

Requisitos: Docker Desktop y Node.js.

```bash
git clone https://github.com/<usuario>/Proyecto_Snacks.git
cd Proyecto_Snacks
node generar-env.js
docker compose up --build
```

`generar-env.js` crea el archivo `.env` con las contraseñas de la base de datos y el secreto JWT. También se puede crear a mano copiando `.env.example`.

Una vez iniciado:

- Kiosco: http://localhost:3000
- Acceso del personal: http://localhost:3000/login
- phpMyAdmin: http://localhost:8080

La primera vez que se abre `/login`, el sistema solicita crear la cuenta de administrador. Desde ahí se registran los demás trabajadores.

Para reiniciar la base de datos desde cero:

```bash
docker compose down -v
docker compose up --build
```

## Seguridad

- Inicio de sesión con JWT almacenado en una cookie `httpOnly`.
- Contraseñas cifradas con bcrypt.
- Bloqueo temporal después de varios intentos fallidos.
- Consultas SQL parametrizadas.
- Credenciales en variables de entorno (`.env`), fuera del repositorio.

## Base de datos

El esquema se encuentra en `src/database/bd.sql` y se crea automáticamente al levantar los contenedores. Está normalizado a Tercera Forma Normal.

El diagrama entidad-relación y la justificación de las relaciones están en [BASE_DE_DATOS_3FN.md](BASE_DE_DATOS_3FN.md).

## Estructura

```
src/
├── app.js
├── routes/
├── controllers/
├── lib/
├── database/
├── views/
└── public/
```
