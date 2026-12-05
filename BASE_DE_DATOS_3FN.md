# Base de datos

El esquema (`src/database/bd.sql`) está normalizado a Tercera Forma Normal y se crea automáticamente al levantar los contenedores.

## Diagrama entidad-relación

```mermaid
erDiagram
    categorias ||--o{ productos : "agrupa"
    productos ||--o{ ingredientes : "tiene"
    productos ||--o{ producto_complemento : "ofrece"
    complementos ||--o{ producto_complemento : "se ofrece en"
    combos ||--o{ combo_productos : "incluye"
    productos ||--o{ combo_productos : "forma parte de"

    pedidos ||--|{ pedido_detalle : "contiene"
    productos |o--o{ pedido_detalle : "se vende en"
    combos |o--o{ pedido_detalle : "se vende en"
    pedido_detalle ||--o{ pedido_detalle_mod : "se modifica con"

    espacios |o--o{ reservaciones : "se renta en"
    paquetes_evento |o--o{ reservaciones : "se contrata en"
    paquetes_evento ||--|{ paquete_items : "contiene"
    productos |o--o{ paquete_items : "se incluye en"
    reservaciones ||--o{ reservacion_inflables : "renta"
    inflables ||--o{ reservacion_inflables : "se renta en"
    inflables ||--o{ inflable_estados : "registra"
    reservaciones |o--o{ inflable_estados : "origina"
    reservaciones ||--o| evento_comandas : "genera"
    evento_comandas ||--|{ evento_comanda_items : "contiene"
    reservaciones ||--o{ cobros_extra : "genera"

    pedidos |o--o{ devoluciones : "origina"
    reservaciones |o--o{ devoluciones : "origina"

    usuarios ||--o{ bitacora : "registra"
    usuarios |o--o{ pedidos : "cobra / cancela"
    usuarios |o--o{ reservaciones : "atiende / entrega / recibe"
    usuarios |o--o{ devoluciones : "solicita / procesa"
    usuarios |o--o{ cobros_extra : "crea / resuelve"
    usuarios |o--o{ inflable_estados : "cambia"
    usuarios |o--o{ evento_comandas : "actualiza"
```

## Justificación de las relaciones

### Menú

| Relación | Tipo | Justificación |
|---|---|---|
| categorias → productos | 1:N | Cada platillo pertenece a una sola categoría y una categoría agrupa varios platillos. |
| productos → ingredientes | 1:N | Cada ingrediente pertenece a un platillo y define si es base, removible o extra con su propio precio. |
| productos ↔ complementos | N:M | Un topping puede ofrecerse en varios platillos y un platillo puede tener varios toppings. Se resuelve con la tabla intermedia `producto_complemento`. |
| combos ↔ productos | N:M | Un combo incluye varios platillos y un platillo puede estar en varios combos. La tabla intermedia `combo_productos` guarda además la cantidad. |

### Pedidos

| Relación | Tipo | Justificación |
|---|---|---|
| pedidos → pedido_detalle | 1:N | Un pedido tiene una o más líneas; cada línea pertenece a un solo pedido. |
| productos / combos → pedido_detalle | 1:N | Cada línea apunta a un producto **o** a un combo (un `CHECK` impide que tenga ambos o ninguno). |
| pedido_detalle → pedido_detalle_mod | 1:N | Guarda las modificaciones de cada línea (sin cebolla, extra queso, etc.) sin repetir columnas en el detalle. |

### Rentas e inflables

| Relación | Tipo | Justificación |
|---|---|---|
| espacios → reservaciones | 1:N (opcional) | Una renta puede usar un salón o ninguno (por ejemplo, inflables a domicilio). |
| paquetes_evento → reservaciones | 1:N (opcional) | Solo las rentas con alimentos contratan un paquete. |
| paquetes_evento → paquete_items | 1:N | Cada paquete detalla su contenido con cantidades fijas. Un concepto puede ligarse a un platillo o ser texto libre. |
| reservaciones ↔ inflables | N:M | Una renta puede incluir varios inflables y un inflable se renta muchas veces. La tabla intermedia `reservacion_inflables` guarda el precio cobrado. |
| inflables → inflable_estados | 1:N | Historial de cambios de estado (disponible, rentado, limpieza, mantenimiento). |
| reservaciones → evento_comandas | 1:1 (opcional) | Una renta con alimentos genera una sola comanda para cocina. |
| evento_comandas → evento_comanda_items | 1:N | Lo que cocina debe preparar para el evento. |
| reservaciones → cobros_extra | 1:N | Cobros por entregar los inflables después de la hora acordada. |

### Devoluciones y personal

| Relación | Tipo | Justificación |
|---|---|---|
| pedidos / reservaciones → devoluciones | 1:N (opcional) | Una devolución se origina en un pedido **o** en una renta; los datos del cliente y del pago se obtienen de su origen, sin duplicarlos. |
| usuarios → operaciones | 1:N | Pedidos, rentas, devoluciones, cobros, cambios de inflables y bitácora guardan el `id` del trabajador que realizó la acción, en lugar de su nombre. |

## Normalización

- **Primera Forma Normal:** todas las columnas guardan valores atómicos. Los productos de un pedido, los inflables de una renta y el contenido de un paquete se almacenan en tablas propias, no en listas.
- **Segunda Forma Normal:** en las tablas con llave compuesta (`combo_productos`, `producto_complemento`), cada columna depende de la llave completa.
- **Tercera Forma Normal:** ninguna columna depende de otra columna que no sea llave. Por ejemplo, el nombre del trabajador, del producto o del espacio no se repite en otras tablas: se obtiene por su llave foránea.

## Consideraciones de diseño

- Los precios de pedidos y rentas se guardan al momento de la venta, porque representan lo que se cobró y no deben cambiar si se modifica el catálogo.
- Los valores calculables (subtotales, cambio, reembolsos) se definen como columnas generadas.
- Los registros con historial (productos, inflables, trabajadores, etc.) se desactivan en lugar de eliminarse para conservar la integridad referencial.
- Las contraseñas se almacenan como hash bcrypt.

## Objetos de la base de datos

| Objeto | Cantidad |
|---|---|
| Tablas | 23 |
| Vistas | 19 |
| Funciones | 4 |
| Procedimientos almacenados | 8 |
| Triggers | 8 |
