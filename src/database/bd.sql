-- Snacks & More: esquema 3FN, vistas, funciones, procedimientos y triggers (solo para una base vacia)

USE `snacks`;
-- Misma intercalacion en base, tablas, vistas y funciones (evita «Illegal mix of collations»)
ALTER DATABASE `snacks` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 0;

-- Tablas
CREATE TABLE `espacios` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(80) NOT NULL,
  `cuota_hora` decimal(10,2) NOT NULL,
  `capacidad` int NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `imagen` varchar(255) DEFAULT NULL,
  `deposito` decimal(10,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  CONSTRAINT `chk_espacios` CHECK (`cuota_hora` >= 0 and `capacidad` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `evento_comandas` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reservacion_id` int NOT NULL,
  `estado` enum('programada','en_preparacion','lista','entregada','cancelada') NOT NULL DEFAULT 'programada',
  `creado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `en_preparacion_en` timestamp NULL DEFAULT NULL,
  `lista_en` timestamp NULL DEFAULT NULL,
  `entregada_en` timestamp NULL DEFAULT NULL,
  `cancelada_en` timestamp NULL DEFAULT NULL,
  `actualizado_por_id` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ec_reserva` (`reservacion_id`),
  KEY `idx_ec_estado` (`estado`),
  CONSTRAINT `fk_ec_reserva` FOREIGN KEY (`reservacion_id`) REFERENCES `reservaciones` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_evento_comandas_actualizado_por_id` FOREIGN KEY (`actualizado_por_id`) REFERENCES `usuarios` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `reservacion_inflables` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reservacion_id` int NOT NULL,
  `inflable_id` int DEFAULT NULL,
  `precio` decimal(10,2) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_ri_reservacion` (`reservacion_id`),
  KEY `fk_ri_inflable` (`inflable_id`),
  KEY `idx_ri_inflable_res` (`inflable_id`,`reservacion_id`),
  CONSTRAINT `fk_ri_inflable` FOREIGN KEY (`inflable_id`) REFERENCES `inflables` (`id`),
  CONSTRAINT `fk_ri_reservacion` FOREIGN KEY (`reservacion_id`) REFERENCES `reservaciones` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pedido_detalle_mod` (
  `id` int NOT NULL AUTO_INCREMENT,
  `detalle_id` int NOT NULL,
  `tipo` enum('extra','sin','dipp','topping','incluye') NOT NULL,
  `nombre` varchar(60) NOT NULL,
  `precio` decimal(10,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  KEY `fk_mod_detalle` (`detalle_id`),
  CONSTRAINT `fk_mod_detalle` FOREIGN KEY (`detalle_id`) REFERENCES `pedido_detalle` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `usuarios` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `usuario` varchar(50) NOT NULL,
  `password` varchar(255) NOT NULL,
  `rol` enum('admin','cajero','cocina','mantenimiento') NOT NULL,
  `foto` varchar(255) DEFAULT NULL,
  `sesion_version` int NOT NULL DEFAULT 0,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `creado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_usuario` (`usuario`),
  CONSTRAINT `chk_usuarios_password_bcrypt` CHECK (CHAR_LENGTH(`password`) = 60 AND `password` LIKE '$2_$%')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `combos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `descripcion` varchar(255) DEFAULT NULL,
  `precio` decimal(10,2) NOT NULL,
  `imagen` varchar(255) DEFAULT NULL,
  `fecha_inicio` date NOT NULL,
  `fecha_fin` date NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `creado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_combos_vigencia` (`activo`,`fecha_inicio`,`fecha_fin`),
  CONSTRAINT `chk_combos_precio` CHECK (`precio` > 0),
  CONSTRAINT `chk_combos_vigencia` CHECK (`fecha_fin` >= `fecha_inicio`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `inflables` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(80) NOT NULL,
  `precio` decimal(10,2) NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `imagen` varchar(255) DEFAULT NULL,
  `estado` enum('disponible','rentado','limpieza','mantenimiento') NOT NULL DEFAULT 'disponible',
  `deposito` decimal(10,2) NOT NULL DEFAULT 0.00,
  `estado_desde` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `chk_inflables` CHECK (`precio` >= 0 and `deposito` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pedido_detalle` (
  `id` int NOT NULL AUTO_INCREMENT,
  `pedido_id` int NOT NULL,
  `producto_id` int DEFAULT NULL,
  `precio_unitario` decimal(10,2) NOT NULL,
  `cantidad` int NOT NULL,
  `combo_id` int DEFAULT NULL,
  `subtotal` decimal(10,2) GENERATED ALWAYS AS (`precio_unitario` * `cantidad`) VIRTUAL,
  PRIMARY KEY (`id`),
  KEY `fk_detalle_pedido` (`pedido_id`),
  KEY `fk_detalle_producto` (`producto_id`),
  KEY `fk_detalle_combo` (`combo_id`),
  CONSTRAINT `fk_detalle_combo` FOREIGN KEY (`combo_id`) REFERENCES `combos` (`id`),
  CONSTRAINT `fk_detalle_pedido` FOREIGN KEY (`pedido_id`) REFERENCES `pedidos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_detalle_producto` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`),
  CONSTRAINT `chk_detalle` CHECK (`cantidad` > 0 and `precio_unitario` >= 0),
  CONSTRAINT `chk_detalle_linea` CHECK (`producto_id` is not null or `combo_id` is not null)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `complementos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(60) NOT NULL,
  `tipo` enum('dipp','topping') NOT NULL,
  `precio` decimal(10,2) NOT NULL DEFAULT 0.00,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  CONSTRAINT `chk_complementos_precio` CHECK (`precio` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `paquetes_evento` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(80) NOT NULL,
  `descripcion` varchar(255) DEFAULT NULL,
  `precio` decimal(10,2) NOT NULL,
  `personas_max` int NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  CONSTRAINT `chk_paquetes` CHECK (`precio` > 0 and `personas_max` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `combo_productos` (
  `combo_id` int NOT NULL,
  `producto_id` int NOT NULL,
  `cantidad` int NOT NULL DEFAULT 1,
  PRIMARY KEY (`combo_id`,`producto_id`),
  KEY `fk_cp_producto` (`producto_id`),
  CONSTRAINT `fk_cp_combo` FOREIGN KEY (`combo_id`) REFERENCES `combos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cp_producto` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`),
  CONSTRAINT `chk_cp_cantidad` CHECK (`cantidad` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `producto_complemento` (
  `producto_id` int NOT NULL,
  `complemento_id` int NOT NULL,
  PRIMARY KEY (`producto_id`,`complemento_id`),
  KEY `fk_pc_complemento` (`complemento_id`),
  CONSTRAINT `fk_pc_complemento` FOREIGN KEY (`complemento_id`) REFERENCES `complementos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pc_producto` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `evento_comanda_items` (
  `id` int NOT NULL AUTO_INCREMENT,
  `comanda_id` int NOT NULL,
  `descripcion` varchar(80) NOT NULL,
  `cantidad` int NOT NULL,
  `orden` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_eci_comanda` (`comanda_id`),
  CONSTRAINT `fk_eci_comanda` FOREIGN KEY (`comanda_id`) REFERENCES `evento_comandas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_eci_cantidad` CHECK (`cantidad` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `inflable_estados` (
  `id` int NOT NULL AUTO_INCREMENT,
  `inflable_id` int NOT NULL,
  `estado_anterior` enum('disponible','rentado','limpieza','mantenimiento') DEFAULT NULL,
  `estado_nuevo` enum('disponible','rentado','limpieza','mantenimiento') NOT NULL,
  `motivo` varchar(255) DEFAULT NULL,
  `reservacion_id` int DEFAULT NULL,
  `usuario_id` int DEFAULT NULL,
  `creado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_ie_inflable` (`inflable_id`),
  KEY `fk_ie_reservacion` (`reservacion_id`),
  KEY `idx_ie_fecha` (`creado_en`),
  KEY `idx_ie_inflable_id` (`inflable_id`,`id`),
  CONSTRAINT `fk_ie_inflable` FOREIGN KEY (`inflable_id`) REFERENCES `inflables` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ie_reservacion` FOREIGN KEY (`reservacion_id`) REFERENCES `reservaciones` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_inflable_estados_usuario_id` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `categorias` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(60) NOT NULL,
  `orden` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `productos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `categoria_id` int NOT NULL,
  `nombre` varchar(100) NOT NULL,
  `descripcion` varchar(255) DEFAULT NULL,
  `precio` decimal(10,2) NOT NULL,
  `imagen` varchar(255) DEFAULT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `fk_producto_categoria` (`categoria_id`),
  KEY `idx_prod_activo` (`activo`,`categoria_id`),
  CONSTRAINT `fk_producto_categoria` FOREIGN KEY (`categoria_id`) REFERENCES `categorias` (`id`),
  CONSTRAINT `chk_productos_precio` CHECK (`precio` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `bitacora` (
  `id` int NOT NULL AUTO_INCREMENT,
  `usuario_id` int DEFAULT NULL,
  `usuario_intento` varchar(100) DEFAULT NULL,
  `tipo` enum('acceso','configuracion') NOT NULL,
  `accion` varchar(60) NOT NULL,
  `detalle` varchar(255) DEFAULT NULL,
  `ip` varchar(45) DEFAULT NULL,
  `creado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bitacora_fecha` (`creado_en`),
  KEY `idx_bit_tipo_fecha` (`tipo`,`creado_en`),
  KEY `fk_bitacora_usuario` (`usuario_id`),
  CONSTRAINT `fk_bitacora_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `reservaciones` (
  `id` int NOT NULL AUTO_INCREMENT,
  `cliente_nombre` varchar(80) NOT NULL,
  `cliente_telefono` varchar(20) DEFAULT NULL,
  `fecha` date NOT NULL,
  `hora_inicio` time NOT NULL,
  `hora_fin` time NOT NULL,
  `invitados` int NOT NULL,
  `modalidad` enum('con_alimentos','sin_alimentos','solo_inflables','domicilio') NOT NULL,
  `espacio_id` int DEFAULT NULL,
  `cuota_espacio` decimal(10,2) NOT NULL DEFAULT 0.00,
  `paquete_id` int DEFAULT NULL,
  `precio_paquete` decimal(10,2) NOT NULL DEFAULT 0.00,
  `total_inflables` decimal(10,2) NOT NULL DEFAULT 0.00,
  `metodo_pago` enum('efectivo','tarjeta','transferencia') NOT NULL,
  `notas` varchar(255) DEFAULT NULL,
  `estado` enum('confirmada','en_curso','finalizada','cancelada') NOT NULL DEFAULT 'confirmada',
  `atendido_por_id` int DEFAULT NULL,
  `creado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `pago_referencia` varchar(40) DEFAULT NULL,
  `pago_info` varchar(150) DEFAULT NULL,
  `monto_recibido` decimal(10,2) DEFAULT NULL,
  `direccion` varchar(255) DEFAULT NULL,
  `deposito` decimal(10,2) NOT NULL DEFAULT 0.00,
  `penalizacion` decimal(10,2) NOT NULL DEFAULT 0.00,
  `penalizacion_motivo` varchar(255) DEFAULT NULL,
  `entregado_en` timestamp NULL DEFAULT NULL,
  `entregado_por_id` int DEFAULT NULL,
  `devuelto_en` timestamp NULL DEFAULT NULL,
  `devuelto_por_id` int DEFAULT NULL,
  `total` decimal(10,2) GENERATED ALWAYS AS (`cuota_espacio` + `precio_paquete` + `total_inflables` + `deposito`) VIRTUAL,
  `cambio` decimal(10,2) GENERATED ALWAYS AS (if(`metodo_pago` = 'efectivo' and `monto_recibido` is not null, `monto_recibido` - (`cuota_espacio` + `precio_paquete` + `total_inflables` + `deposito`), NULL)) VIRTUAL,
  `deposito_estado` varchar(20) GENERATED ALWAYS AS (case when `deposito` = 0 then 'ninguno' when `estado` = 'cancelada' then 'devuelto' when `estado` = 'finalizada' then if(`penalizacion` > 0, 'con_penalizacion', 'devuelto') else 'retenido' end) VIRTUAL,
  `reembolso` decimal(10,2) GENERATED ALWAYS AS (if(`estado` = 'finalizada' and `deposito` > 0, `deposito` - `penalizacion`, NULL)) VIRTUAL,
  PRIMARY KEY (`id`),
  KEY `idx_reserva_fecha` (`fecha`,`espacio_id`),
  KEY `fk_reserva_espacio` (`espacio_id`),
  KEY `fk_reserva_paquete` (`paquete_id`),
  KEY `idx_res_estado_fecha` (`estado`,`fecha`,`hora_inicio`),
  KEY `idx_res_modalidad` (`modalidad`,`estado`,`fecha`),
  CONSTRAINT `fk_reserva_espacio` FOREIGN KEY (`espacio_id`) REFERENCES `espacios` (`id`),
  CONSTRAINT `fk_reserva_paquete` FOREIGN KEY (`paquete_id`) REFERENCES `paquetes_evento` (`id`),
  CONSTRAINT `fk_reservaciones_atendido_por_id` FOREIGN KEY (`atendido_por_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_reservaciones_entregado_por_id` FOREIGN KEY (`entregado_por_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_reservaciones_devuelto_por_id` FOREIGN KEY (`devuelto_por_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `chk_res_horario` CHECK (`hora_fin` > `hora_inicio`),
  CONSTRAINT `chk_res_montos` CHECK (`cuota_espacio` >= 0 and `precio_paquete` >= 0 and `total_inflables` >= 0 and `deposito` >= 0 and `penalizacion` >= 0 and `penalizacion` <= `deposito`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `devoluciones` (
  `id` int NOT NULL AUTO_INCREMENT,
  `origen` enum('pedido','renta') NOT NULL,
  `pedido_id` int DEFAULT NULL,
  `reservacion_id` int DEFAULT NULL,
  `concepto` varchar(120) NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `metodo` enum('efectivo','tarjeta','transferencia') NOT NULL,
  `estado` enum('pendiente','en_proceso','completada') NOT NULL DEFAULT 'pendiente',
  `titular` varchar(100) DEFAULT NULL,
  `banco` varchar(60) DEFAULT NULL,
  `cuenta` varchar(60) DEFAULT NULL,
  `recibio` varchar(100) DEFAULT NULL,
  `referencia` varchar(40) DEFAULT NULL,
  `motivo` varchar(255) DEFAULT NULL,
  `solicitada_por_id` int DEFAULT NULL,
  `procesada_por_id` int DEFAULT NULL,
  `creado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `procesada_en` timestamp NULL DEFAULT NULL,
  `completada_en` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_dev_pedido` (`pedido_id`),
  KEY `idx_dev_reserva` (`reservacion_id`),
  KEY `idx_dev_estado_proc` (`estado`,`procesada_en`),
  KEY `idx_dev_completada` (`estado`,`completada_en`),
  KEY `idx_dev_creado` (`creado_en`),
  CONSTRAINT `fk_dev_pedido` FOREIGN KEY (`pedido_id`) REFERENCES `pedidos` (`id`),
  CONSTRAINT `fk_dev_reserva` FOREIGN KEY (`reservacion_id`) REFERENCES `reservaciones` (`id`),
  CONSTRAINT `fk_devoluciones_solicitada_por_id` FOREIGN KEY (`solicitada_por_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_devoluciones_procesada_por_id` FOREIGN KEY (`procesada_por_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `chk_dev_monto` CHECK (`monto` > 0),
  CONSTRAINT `chk_dev_origen` CHECK (`origen` = 'pedido' and `pedido_id` is not null or `origen` = 'renta' and `reservacion_id` is not null)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `paquete_items` (
  `id` int NOT NULL AUTO_INCREMENT,
  `paquete_id` int NOT NULL,
  `producto_id` int DEFAULT NULL,
  `descripcion` varchar(80) DEFAULT NULL,
  `cantidad` int NOT NULL,
  `orden` int NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_pi_paquete` (`paquete_id`),
  KEY `fk_pi_producto` (`producto_id`),
  CONSTRAINT `fk_pi_paquete` FOREIGN KEY (`paquete_id`) REFERENCES `paquetes_evento` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pi_producto` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`),
  CONSTRAINT `chk_pi_cantidad` CHECK (`cantidad` between 1 and 5000),
  CONSTRAINT `chk_pi_concepto` CHECK (`producto_id` is not null and `descripcion` is null or `producto_id` is null and `descripcion` is not null)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ingredientes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `producto_id` int NOT NULL,
  `nombre` varchar(60) NOT NULL,
  `modo` enum('base','removible','extra') NOT NULL DEFAULT 'removible',
  `precio` decimal(10,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  KEY `fk_ingrediente_producto` (`producto_id`),
  CONSTRAINT `fk_ingrediente_producto` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_ingredientes_precio` CHECK (`precio` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pedidos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `cliente_nombre` varchar(60) NOT NULL,
  `destino` enum('llevar','comedor') NOT NULL,
  `mesa` int DEFAULT NULL,
  `total` decimal(10,2) NOT NULL,
  `estado` enum('pendiente','en_preparacion','listo','entregado','cancelado') NOT NULL DEFAULT 'pendiente',
  `creado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `pago_estado` enum('pendiente','pagado','cancelado','reembolsado') NOT NULL DEFAULT 'pendiente',
  `metodo_pago` enum('efectivo','tarjeta','transferencia') DEFAULT NULL,
  `pago_referencia` varchar(40) DEFAULT NULL,
  `pago_info` varchar(150) DEFAULT NULL,
  `monto_recibido` decimal(10,2) DEFAULT NULL,
  `pagado_en` timestamp NULL DEFAULT NULL,
  `cobrado_por_id` int DEFAULT NULL,
  `en_preparacion_en` timestamp NULL DEFAULT NULL,
  `listo_en` timestamp NULL DEFAULT NULL,
  `entregado_en` timestamp NULL DEFAULT NULL,
  `cancelado_en` timestamp NULL DEFAULT NULL,
  `cancelado_por_id` int DEFAULT NULL,
  `cancelacion_motivo` varchar(255) DEFAULT NULL,
  `cambio` decimal(10,2) GENERATED ALWAYS AS (if(`metodo_pago` = 'efectivo' and `monto_recibido` is not null, `monto_recibido` - `total`, NULL)) VIRTUAL,
  `reembolso` decimal(10,2) GENERATED ALWAYS AS (if(`pago_estado` = 'reembolsado', `total`, NULL)) VIRTUAL,
  `fecha_venta` timestamp GENERATED ALWAYS AS (coalesce(`pagado_en`,`creado_en`)) STORED,
  `cerrado_en` timestamp GENERATED ALWAYS AS (coalesce(`entregado_en`,`cancelado_en`,`pagado_en`,`creado_en`)) STORED,
  PRIMARY KEY (`id`),
  KEY `idx_ped_estado_venta` (`pago_estado`,`estado`,`fecha_venta`),
  KEY `idx_ped_fecha_venta` (`fecha_venta`),
  KEY `idx_ped_pagado` (`pago_estado`,`pagado_en`),
  KEY `idx_ped_cerrado` (`cerrado_en`),
  CONSTRAINT `fk_pedidos_cobrado_por_id` FOREIGN KEY (`cobrado_por_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `fk_pedidos_cancelado_por_id` FOREIGN KEY (`cancelado_por_id`) REFERENCES `usuarios` (`id`),
  CONSTRAINT `chk_pedidos_total` CHECK (`total` >= 0),
  CONSTRAINT `chk_pedidos_mesa` CHECK (`destino` = 'llevar' or `mesa` is not null)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tiempo extra: se genera al devolver una renta despues de la hora limite mas la tolerancia; caja lo cobra o lo condona
CREATE TABLE `cobros_extra` (
  id int NOT NULL AUTO_INCREMENT,
  reservacion_id int NOT NULL,
  minutos int NOT NULL,
  monto_sugerido decimal(10,2) NOT NULL DEFAULT 0.00,
  monto decimal(10,2) DEFAULT NULL,
  estado enum('pendiente','cobrado','condonado') NOT NULL DEFAULT 'pendiente',
  metodo_pago enum('efectivo','tarjeta','transferencia') DEFAULT NULL,
  pago_info varchar(150) DEFAULT NULL,
  pago_referencia varchar(40) DEFAULT NULL,
  monto_recibido decimal(10,2) DEFAULT NULL,
  motivo varchar(255) DEFAULT NULL,
  creado_en timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  creado_por_id int DEFAULT NULL,
  resuelto_en timestamp NULL DEFAULT NULL,
  resuelto_por_id int DEFAULT NULL,
  cambio decimal(10,2) GENERATED ALWAYS AS (IF(metodo_pago = 'efectivo' AND monto_recibido IS NOT NULL AND monto IS NOT NULL, monto_recibido - monto, NULL)) VIRTUAL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_extra_reserva (reservacion_id),
  KEY idx_extra_estado (estado, creado_en),
  CONSTRAINT fk_extra_reserva FOREIGN KEY (reservacion_id) REFERENCES reservaciones (id) ON DELETE CASCADE,
  CONSTRAINT fk_cobros_extra_creado_por_id FOREIGN KEY (creado_por_id) REFERENCES usuarios (id),
  CONSTRAINT fk_cobros_extra_resuelto_por_id FOREIGN KEY (resuelto_por_id) REFERENCES usuarios (id),
  CONSTRAINT chk_extra CHECK (minutos >= 0 AND monto_sugerido >= 0 AND (monto IS NULL OR monto >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

DELIMITER $$

-- Funciones
CREATE FUNCTION fn_folio(p_prefijo VARCHAR(4), p_id INT) RETURNS VARCHAR(20) CHARSET utf8mb4
    DETERMINISTIC NO SQL
BEGIN
    IF p_id IS NULL THEN RETURN NULL; END IF;
    RETURN CONCAT(p_prefijo, IF(p_id >= 10000, p_id, LPAD(p_id, 4, '0')));
END $$

-- Minutos antes del evento en que cocina recibe la alerta
CREATE FUNCTION fn_aviso_evento_min() RETURNS INT DETERMINISTIC NO SQL
RETURN 120 $$

CREATE FUNCTION fn_inflable_estado_txt(p_estado VARCHAR(20)) RETURNS VARCHAR(30) CHARSET utf8mb4
    DETERMINISTIC NO SQL
RETURN CASE p_estado WHEN 'disponible' THEN 'disponible' WHEN 'rentado' THEN 'rentado actualmente'
    WHEN 'limpieza' THEN 'en limpieza' WHEN 'mantenimiento' THEN 'en mantenimiento' ELSE p_estado END $$

-- Texto corto de como se devolvio el dinero (lo usa v_reembolso_pedido)
CREATE FUNCTION fn_devolucion_resumen(p_id INT, p_estado VARCHAR(20), p_metodo VARCHAR(20), p_recibio VARCHAR(100),
                                      p_cuenta VARCHAR(60), p_banco VARCHAR(60), p_referencia VARCHAR(40)) RETURNS VARCHAR(150) CHARSET utf8mb4
    DETERMINISTIC NO SQL
RETURN LEFT(CASE
    WHEN p_estado = 'pendiente' THEN CONCAT('Devolución ', fn_folio('DV-', p_id), ' por procesar (', p_metodo, ')')
    WHEN p_metodo = 'efectivo' THEN CONCAT(fn_folio('DV-', p_id), ' · Efectivo entregado a ', COALESCE(p_recibio, ''))
    WHEN p_metodo = 'tarjeta' THEN CONCAT(fn_folio('DV-', p_id), ' · Reverso a ', COALESCE(p_cuenta, ''), ' · ', COALESCE(p_referencia, ''))
    ELSE CONCAT(fn_folio('DV-', p_id), ' · Transferencia a ', COALESCE(p_banco, ''), ' ', COALESCE(p_cuenta, ''), ' · ', COALESCE(p_referencia, ''))
END, 150) $$

DELIMITER ;

-- Vistas
-- Combos con estado calculado (desactivado / programado / vencido / pausado / vigente) y precio regular
CREATE VIEW v_combos AS
SELECT c.id, c.nombre, c.descripcion, c.precio, c.imagen, c.activo, c.fecha_inicio, c.fecha_fin,
       DATE_FORMAT(c.fecha_inicio, '%Y-%m-%d') AS inicio, DATE_FORMAT(c.fecha_fin, '%Y-%m-%d') AS fin,
       DATEDIFF(c.fecha_fin, CURDATE()) AS dias_restantes,
       COALESCE(x.piezas, 0) AS piezas, COALESCE(x.regular, 0) AS precio_regular, COALESCE(x.ocultos, 0) AS productos_ocultos,
       CASE WHEN c.activo = 0 THEN 'desactivado'
            WHEN CURDATE() < c.fecha_inicio THEN 'programado'
            WHEN CURDATE() > c.fecha_fin THEN 'vencido'
            WHEN COALESCE(x.piezas, 0) = 0 OR x.ocultos > 0 THEN 'pausado'
            ELSE 'vigente' END AS estado
FROM combos c
LEFT JOIN (SELECT cp.combo_id, SUM(cp.cantidad) AS piezas, SUM(p.precio * cp.cantidad) AS regular, SUM(p.activo = 0) AS ocultos
           FROM combo_productos cp JOIN productos p ON p.id = cp.producto_id GROUP BY cp.combo_id) x ON x.combo_id = c.id;

-- Texto del reembolso de cada pedido a partir de su ultima devolucion
CREATE VIEW v_reembolso_pedido AS
SELECT d.pedido_id, fn_devolucion_resumen(d.id, d.estado, d.metodo, d.recibio, d.cuenta, d.banco, d.referencia) AS reembolso_info
FROM devoluciones d
WHERE d.pedido_id IS NOT NULL AND d.id = (SELECT MAX(d2.id) FROM devoluciones d2 WHERE d2.pedido_id = d.pedido_id);

-- Pedidos con formatos, tiempos, quien cobro o cancelo y si aun se puede cancelar con reembolso
CREATE VIEW v_pedidos AS
SELECT p.id, fn_folio('#', p.id) AS folio, p.cliente_nombre, p.destino, p.mesa, p.total, p.estado, p.pago_estado, p.metodo_pago,
       p.pago_referencia, p.pago_info, p.monto_recibido, p.cambio, uc.nombre AS cobrado_por, ux.nombre AS cancelado_por,
       p.cobrado_por_id, p.cancelado_por_id, p.cancelacion_motivo, p.reembolso, rp.reembolso_info,
       p.creado_en, p.pagado_en, p.fecha_venta, p.cerrado_en,
       DATE_FORMAT(p.creado_en, '%d/%m/%Y %H:%i') AS creado, DATE_FORMAT(p.pagado_en, '%d/%m/%Y %H:%i') AS pagado,
       DATE_FORMAT(p.cancelado_en, '%d/%m/%Y %H:%i') AS cancelado,
       TIMESTAMPDIFF(MINUTE, p.creado_en, NOW()) AS minutos, TIMESTAMPDIFF(MINUTE, p.fecha_venta, NOW()) AS minutos_pago,
       DATE_FORMAT(p.pagado_en, '%H:%i') AS h_pagado, DATE_FORMAT(p.en_preparacion_en, '%H:%i') AS h_preparacion,
       DATE_FORMAT(p.listo_en, '%H:%i') AS h_listo, DATE_FORMAT(p.entregado_en, '%H:%i') AS h_entregado,
       (p.pago_estado = 'pagado' AND p.estado = 'pendiente') AS cancelable
FROM pedidos p
LEFT JOIN usuarios uc ON uc.id = p.cobrado_por_id
LEFT JOIN usuarios ux ON ux.id = p.cancelado_por_id
LEFT JOIN v_reembolso_pedido rp ON rp.pedido_id = p.id;

CREATE VIEW v_pedido_detalle AS
SELECT d.id, d.pedido_id, d.producto_id, d.combo_id, COALESCE(c.nombre, pr.nombre) AS nombre_producto,
       d.precio_unitario, d.cantidad, d.subtotal
FROM pedido_detalle d
LEFT JOIN productos pr ON pr.id = d.producto_id
LEFT JOIN combos c ON c.id = d.combo_id;

-- Comandas de cocina: solo pedidos pagados, sin precios, con segundos de espera segun el reloj de MySQL
CREATE VIEW v_comandas_cocina AS
SELECT p.id, p.cliente_nombre, p.destino, p.mesa, p.estado, p.cancelacion_motivo, p.fecha_venta, p.cerrado_en,
       GREATEST(0, TIMESTAMPDIFF(SECOND, p.fecha_venta, NOW())) AS segundos,
       DATE_FORMAT(p.fecha_venta, '%H:%i') AS pagado, DATE_FORMAT(p.en_preparacion_en, '%H:%i') AS preparacion,
       DATE_FORMAT(p.listo_en, '%H:%i') AS listo, DATE_FORMAT(p.entregado_en, '%H:%i') AS entregado,
       DATE_FORMAT(p.cancelado_en, '%H:%i') AS cancelado, TIMESTAMPDIFF(MINUTE, p.fecha_venta, p.entregado_en) AS minutos
FROM pedidos p
WHERE p.pago_estado IN ('pagado', 'reembolsado');

-- Tablero de cocina: pagados, sin entregar, de las ultimas 24 h
CREATE VIEW v_comandas_activas AS
SELECT * FROM v_comandas_cocina
WHERE estado IN ('pendiente', 'en_preparacion', 'listo') AND fecha_venta >= NOW() - INTERVAL 1 DAY;

CREATE VIEW v_reservacion_inflables AS
SELECT ri.id, ri.reservacion_id, ri.inflable_id, COALESCE(i.nombre, 'Inflable eliminado') AS nombre, ri.precio, i.estado
FROM reservacion_inflables ri
LEFT JOIN inflables i ON i.id = ri.inflable_id;

-- Rentas con formatos y estado de su comanda de evento. dia / h_inicio son valores crudos para filtrar y ordenar con indices.
-- Una entrega o inicio automatico sin usuario aparece como «Sistema».
CREATE VIEW v_reservaciones AS
SELECT r.id, fn_folio('R-', r.id) AS folio, r.cliente_nombre, r.cliente_telefono, r.fecha AS dia, r.hora_inicio AS h_inicio, r.hora_fin AS h_fin,
       DATE_FORMAT(r.fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
       r.invitados, r.modalidad, r.espacio_id, e.nombre AS espacio_nombre, r.cuota_espacio, r.paquete_id, pq.nombre AS paquete_nombre, r.precio_paquete,
       r.total_inflables, r.total, r.metodo_pago, r.pago_referencia, r.pago_info, r.monto_recibido, r.cambio, r.notas, r.estado,
       ua.nombre AS atendido_por, r.atendido_por_id, r.creado_en, DATE_FORMAT(r.creado_en, '%d/%m/%Y %H:%i') AS emitido, r.direccion, r.deposito, r.deposito_estado,
       r.penalizacion, r.penalizacion_motivo, r.reembolso, r.entregado_en, DATE_FORMAT(r.entregado_en, '%d/%m/%Y %H:%i') AS entregado,
       IF(r.entregado_en IS NULL, NULL, COALESCE(ue.nombre, 'Sistema')) AS entregado_por,
       r.devuelto_en, DATE_FORMAT(r.devuelto_en, '%d/%m/%Y %H:%i') AS devuelto, IF(r.devuelto_en IS NULL, NULL, COALESCE(ud.nombre, 'Sistema')) AS devuelto_por,
       (r.fecha <= CURDATE()) AS toca_entrega, ec.id AS comanda_id, ec.estado AS comanda_estado
FROM reservaciones r
LEFT JOIN espacios e ON e.id = r.espacio_id
LEFT JOIN paquetes_evento pq ON pq.id = r.paquete_id
LEFT JOIN usuarios ua ON ua.id = r.atendido_por_id
LEFT JOIN usuarios ue ON ue.id = r.entregado_por_id
LEFT JOIN usuarios ud ON ud.id = r.devuelto_por_id
LEFT JOIN evento_comandas ec ON ec.reservacion_id = r.id;

-- Un renglon por recurso (espacio o inflable) de cada renta activa: disponibilidad y verificacion final de choques
CREATE VIEW v_ocupacion AS
SELECT 'espacio' AS tipo, r.espacio_id AS recurso_id, e.nombre AS recurso, r.id AS reservacion_id, r.fecha, r.hora_inicio, r.hora_fin
FROM reservaciones r JOIN espacios e ON e.id = r.espacio_id
WHERE r.estado IN ('confirmada', 'en_curso')
UNION ALL
SELECT 'inflable', ri.inflable_id, i.nombre, r.id, r.fecha, r.hora_inicio, r.hora_fin
FROM reservacion_inflables ri JOIN reservaciones r ON r.id = ri.reservacion_id JOIN inflables i ON i.id = ri.inflable_id
WHERE r.estado IN ('confirmada', 'en_curso');

-- Comandas de evento con los datos de su renta; cuenta regresiva y alerta calculadas con el reloj de MySQL
CREATE VIEW v_evento_comandas AS
SELECT t.*,
       (t.estado IN ('programada', 'en_preparacion', 'lista') AND t.es_hoy = 1 AND t.seg_inicio <= fn_aviso_evento_min() * 60 AND t.seg_fin > 0) AS alerta
FROM (
    SELECT ec.id, ec.reservacion_id, fn_folio('R-', ec.reservacion_id) AS folio, COALESCE(pq.nombre, 'Paquete') AS paquete_nombre, r.cliente_nombre, r.fecha AS dia,
           DATE_FORMAT(r.fecha, '%Y-%m-%d') AS fecha, DATE_FORMAT(r.fecha, '%d/%m/%Y') AS fecha_txt, r.hora_inicio AS h_inicio,
           TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin, r.invitados, e.nombre AS espacio_nombre, r.notas,
           ec.estado, u.nombre AS actualizado_por, DATE_FORMAT(ec.en_preparacion_en, '%H:%i') AS preparacion, DATE_FORMAT(ec.lista_en, '%H:%i') AS lista,
           DATE_FORMAT(ec.entregada_en, '%H:%i') AS entregada,
           TIMESTAMPDIFF(SECOND, NOW(), TIMESTAMP(r.fecha, r.hora_inicio)) AS seg_inicio,
           TIMESTAMPDIFF(SECOND, NOW(), TIMESTAMP(r.fecha, r.hora_fin)) AS seg_fin,
           (r.fecha = CURDATE()) AS es_hoy, (r.fecha <= CURDATE()) AS toca_preparar
    FROM evento_comandas ec
    JOIN reservaciones r ON r.id = ec.reservacion_id
    LEFT JOIN paquetes_evento pq ON pq.id = r.paquete_id
    LEFT JOIN espacios e ON e.id = r.espacio_id
    LEFT JOIN usuarios u ON u.id = ec.actualizado_por_id
) t;

-- Devoluciones con folio, tiempos y los datos del pago original (salen del pedido o de la renta, no se copian)
CREATE VIEW v_devoluciones AS
SELECT d.id, fn_folio('DV-', d.id) AS folio, d.origen, d.pedido_id, d.reservacion_id, d.concepto,
       COALESCE(p.cliente_nombre, r.cliente_nombre) AS cliente_nombre, d.monto, d.metodo,
       COALESCE(p.pago_info, r.pago_info) AS pago_original, COALESCE(p.pago_referencia, r.pago_referencia) AS pago_referencia,
       IF(d.metodo = 'tarjeta', NULLIF(RIGHT(TRIM(REGEXP_SUBSTR(COALESCE(p.pago_info, r.pago_info), '[0-9]{4} *$')), 4), ''), NULL) AS tarjeta_ultimos4,
       d.estado, d.titular, d.banco, d.cuenta, d.recibio, d.referencia, d.motivo,
       us.nombre AS solicitada_por, up.nombre AS procesada_por, d.solicitada_por_id, d.procesada_por_id, d.creado_en, d.procesada_en, d.completada_en,
       DATE_FORMAT(d.creado_en, '%d/%m/%Y %H:%i') AS creada, DATE_FORMAT(d.procesada_en, '%d/%m/%Y %H:%i') AS procesada,
       DATE_FORMAT(d.completada_en, '%d/%m/%Y %H:%i') AS completada,
       GREATEST(0, TIMESTAMPDIFF(MINUTE, d.creado_en, NOW())) AS minutos, TIMESTAMPDIFF(SECOND, d.procesada_en, NOW()) AS seg_proceso
FROM devoluciones d
LEFT JOIN pedidos p ON p.id = d.pedido_id
LEFT JOIN reservaciones r ON r.id = d.reservacion_id
LEFT JOIN usuarios us ON us.id = d.solicitada_por_id
LEFT JOIN usuarios up ON up.id = d.procesada_por_id;

CREATE VIEW v_cobros_extra AS
SELECT x.id, x.reservacion_id, LEFT(CONCAT('Tiempo extra ', fn_folio('R-', r.id), ' · ', r.cliente_nombre), 160) AS concepto,
       x.minutos, x.monto_sugerido, x.monto, x.estado, x.metodo_pago, x.pago_info, x.pago_referencia, x.monto_recibido, x.cambio, x.motivo,
       x.creado_en, x.resuelto_en, uc.nombre AS creado_por, ur.nombre AS resuelto_por, x.creado_por_id, x.resuelto_por_id
FROM cobros_extra x
JOIN reservaciones r ON r.id = x.reservacion_id
LEFT JOIN usuarios uc ON uc.id = x.creado_por_id
LEFT JOIN usuarios ur ON ur.id = x.resuelto_por_id;

CREATE VIEW v_bitacora AS
SELECT b.id, b.usuario_id, COALESCE(u.nombre, b.usuario_intento, 'Usuario eliminado') AS usuario, u.rol, b.tipo, b.accion, b.detalle, b.ip, b.creado_en
FROM bitacora b
LEFT JOIN usuarios u ON u.id = b.usuario_id;

CREATE VIEW v_paquete_items AS
SELECT pi.id, pi.paquete_id, pi.producto_id, COALESCE(pr.nombre, pi.descripcion) AS descripcion, pi.cantidad, pi.orden
FROM paquete_items pi
LEFT JOIN productos pr ON pr.id = pi.producto_id;

-- Estado de cada inflable con su proxima renta confirmada (ROW_NUMBER) y el motivo del ultimo cambio
CREATE VIEW v_inflables_estado AS
SELECT i.id, i.nombre, i.imagen, i.precio, i.deposito, i.estado, i.activo,
       DATE_FORMAT(i.estado_desde, '%d/%m/%Y %H:%i') AS desde, TIMESTAMPDIFF(MINUTE, i.estado_desde, NOW()) AS minutos,
       px.reservacion_id AS prox_id, fn_folio('R-', px.reservacion_id) AS prox_folio, px.fecha AS prox_fecha, px.inicio AS prox_inicio,
       px.cliente AS prox_cliente, px.dias AS prox_dias, ue.motivo AS ult_motivo, COALESCE(uu.nombre, IF(ue.id IS NULL, NULL, 'Sistema')) AS ult_usuario
FROM inflables i
LEFT JOIN (
    SELECT ri.inflable_id, r.id AS reservacion_id, DATE_FORMAT(r.fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio,
           r.cliente_nombre AS cliente, DATEDIFF(r.fecha, CURDATE()) AS dias,
           ROW_NUMBER() OVER (PARTITION BY ri.inflable_id ORDER BY r.fecha, r.hora_inicio, r.id) AS n
    FROM reservacion_inflables ri JOIN reservaciones r ON r.id = ri.reservacion_id
    WHERE r.estado = 'confirmada' AND r.fecha >= CURDATE() AND ri.inflable_id IS NOT NULL
) px ON px.inflable_id = i.id AND px.n = 1
LEFT JOIN (
    SELECT id, inflable_id, motivo, usuario_id, ROW_NUMBER() OVER (PARTITION BY inflable_id ORDER BY id DESC) AS n FROM inflable_estados
) ue ON ue.inflable_id = i.id AND ue.n = 1
LEFT JOIN usuarios uu ON uu.id = ue.usuario_id;

-- Historial de estados de inflables (sin usuario = cambio automatico o directo en la BD)
CREATE VIEW v_inflable_historial AS
SELECT e.id, e.inflable_id, i.nombre AS inflable_nombre, e.estado_anterior, e.estado_nuevo, e.motivo, e.reservacion_id,
       fn_folio('R-', e.reservacion_id) AS folio, COALESCE(u.nombre, 'Sistema') AS usuario, e.usuario_id, e.creado_en, DATE_FORMAT(e.creado_en, '%d/%m/%Y %H:%i') AS cuando
FROM inflable_estados e
JOIN inflables i ON i.id = e.inflable_id
LEFT JOIN usuarios u ON u.id = e.usuario_id;

CREATE VIEW v_resumen_hoy AS
SELECT
    DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS hoy,
    (SELECT COUNT(*) FROM pedidos WHERE pago_estado = 'pagado' AND pagado_en >= CURDATE() AND pagado_en < CURDATE() + INTERVAL 1 DAY) AS ventas_n,
    (SELECT COALESCE(SUM(total), 0) FROM pedidos WHERE pago_estado = 'pagado' AND pagado_en >= CURDATE() AND pagado_en < CURDATE() + INTERVAL 1 DAY) AS ventas_total,
    (SELECT COALESCE(SUM(total), 0) FROM pedidos WHERE pago_estado = 'pagado' AND pagado_en >= CURDATE() - INTERVAL 1 DAY AND pagado_en < CURDATE()) AS ayer_total,
    (SELECT COUNT(*) FROM pedidos WHERE pago_estado = 'pendiente' AND creado_en >= NOW() - INTERVAL 1 DAY) AS por_cobrar,
    (SELECT COUNT(*) FROM pedidos WHERE pago_estado = 'pagado' AND estado IN ('pendiente', 'en_preparacion', 'listo')) AS en_cocina,
    (SELECT COUNT(*) FROM pedidos WHERE pago_estado = 'reembolsado' AND cancelado_en >= CURDATE()) AS reemb_n,
    (SELECT COALESCE(SUM(reembolso), 0) FROM pedidos WHERE pago_estado = 'reembolsado' AND cancelado_en >= CURDATE()) AS reemb_total,
    (SELECT COUNT(*) FROM reservaciones WHERE estado IN ('confirmada', 'en_curso') AND fecha BETWEEN CURDATE() AND CURDATE() + INTERVAL 7 DAY) AS rentas_proximas,
    (SELECT COUNT(*) FROM inflables WHERE activo = 1 AND estado = 'limpieza') AS inflables_limpieza,
    (SELECT COUNT(*) FROM inflables WHERE activo = 1 AND estado = 'mantenimiento') AS inflables_mantenimiento,
    (SELECT COUNT(*) FROM v_combos WHERE estado = 'vigente') AS combos_vigentes,
    (SELECT COALESCE(SUM(monto), 0) FROM cobros_extra WHERE estado = 'cobrado' AND resuelto_en >= CURDATE()) AS extras_hoy;

-- Ventas de los ultimos 7 dias incluidos los dias sin ventas (CTE recursivo)
CREATE VIEW v_ventas_7dias AS
WITH RECURSIVE dias AS (
    SELECT CURDATE() - INTERVAL 6 DAY AS dia
    UNION ALL
    SELECT dia + INTERVAL 1 DAY FROM dias WHERE dia < CURDATE()
)
SELECT DATE_FORMAT(d.dia, '%Y-%m-%d') AS dia, COUNT(p.id) AS pedidos, COALESCE(SUM(p.total), 0) AS total
FROM dias d
LEFT JOIN pedidos p ON p.pago_estado = 'pagado' AND p.pagado_en >= d.dia AND p.pagado_en < d.dia + INTERVAL 1 DAY
GROUP BY d.dia;

-- Lo mas vendido en 7 dias (cada combo cuenta como una linea propia)
CREATE VIEW v_top_productos_7dias AS
SELECT COALESCE(c.nombre, pr.nombre) AS nombre, (d.combo_id IS NOT NULL) AS combo, SUM(d.cantidad) AS piezas, SUM(d.subtotal) AS total
FROM pedido_detalle d JOIN pedidos p ON p.id = d.pedido_id
LEFT JOIN productos pr ON pr.id = d.producto_id
LEFT JOIN combos c ON c.id = d.combo_id
WHERE p.pago_estado = 'pagado' AND p.pagado_en >= CURDATE() - INTERVAL 6 DAY
GROUP BY d.producto_id, d.combo_id, COALESCE(c.nombre, pr.nombre);

DELIMITER $$

-- Procedimientos: operaciones de varios pasos, atomicas. Reciben el id del usuario (p_usuario) y lo pasan a los triggers
-- de auditoria con @snk_usuario_id / @snk_motivo / @snk_reserva, que siempre se limpian al terminar (tambien si hay error).

-- Copia el contenido del paquete como comanda de evento: si despues cambia el paquete, la comanda ya programada no cambia.
-- La llama el trigger de reservaciones; si la renta ya tiene comanda no hace nada.
CREATE PROCEDURE sp_crear_comanda_evento(IN p_reserva INT)
    MODIFIES SQL DATA
BEGIN
    DECLARE v_comanda INT DEFAULT NULL;
    IF NOT EXISTS (SELECT 1 FROM evento_comandas WHERE reservacion_id = p_reserva) THEN
        INSERT INTO evento_comandas (reservacion_id)
        SELECT id FROM reservaciones WHERE id = p_reserva AND modalidad = 'con_alimentos' AND paquete_id IS NOT NULL;
        IF ROW_COUNT() > 0 THEN
            SET v_comanda = LAST_INSERT_ID();
            INSERT INTO evento_comanda_items (comanda_id, descripcion, cantidad, orden)
            SELECT v_comanda, LEFT(COALESCE(pr.nombre, pi.descripcion), 80), pi.cantidad, pi.orden
            FROM paquete_items pi JOIN reservaciones r ON r.paquete_id = pi.paquete_id
            LEFT JOIN productos pr ON pr.id = pi.producto_id
            WHERE r.id = p_reserva ORDER BY pi.orden, pi.id;
        END IF;
    END IF;
END $$

-- Devolucion por la MISMA forma del pago original. No abre transaccion propia (la usan otros procedimientos).
-- Devuelve el id en p_id (NULL si no hay monto).
CREATE PROCEDURE sp_crear_devolucion(IN p_origen VARCHAR(10), IN p_pedido INT, IN p_reserva INT, IN p_concepto VARCHAR(120),
                                     IN p_monto DECIMAL(10,2), IN p_metodo VARCHAR(20), IN p_motivo VARCHAR(255),
                                     IN p_usuario INT, OUT p_id INT)
    MODIFIES SQL DATA
BEGIN
    SET p_id = NULL;
    IF p_monto > 0 AND p_metodo IN ('efectivo', 'tarjeta', 'transferencia') THEN
        INSERT INTO devoluciones (origen, pedido_id, reservacion_id, concepto, monto, metodo, motivo, solicitada_por_id)
        VALUES (p_origen, p_pedido, p_reserva, LEFT(p_concepto, 120), p_monto, p_metodo, LEFT(p_motivo, 255), p_usuario);
        SET p_id = LAST_INSERT_ID();
    END IF;
END $$

-- Cancela un pedido pagado que cocina aun no empieza y genera su devolucion.
CREATE PROCEDURE sp_reembolsar_pedido(IN p_id INT, IN p_motivo VARCHAR(255), IN p_usuario INT)
    MODIFIES SQL DATA
BEGIN
    DECLARE v_pago, v_estado, v_metodo VARCHAR(20);
    DECLARE v_total DECIMAL(10,2);
    DECLARE v_dev INT;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;

    START TRANSACTION;
    SELECT pago_estado, estado, total, metodo_pago INTO v_pago, v_estado, v_total, v_metodo
      FROM pedidos WHERE id = p_id FOR UPDATE;
    IF v_pago IS NULL THEN
        SIGNAL SQLSTATE '45404' SET MESSAGE_TEXT = 'El pedido no existe';
    ELSEIF v_pago = 'reembolsado' THEN
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = 'Este pedido ya fue cancelado y reembolsado';
    ELSEIF v_pago <> 'pagado' THEN
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = 'Este pedido no está pagado: cancélalo desde «Cobrar pedidos»';
    ELSEIF v_estado <> 'pendiente' THEN
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = 'La cocina ya comenzó a preparar este pedido: ya no se puede cancelar';
    END IF;

    UPDATE pedidos SET estado = 'cancelado', pago_estado = 'reembolsado', cancelado_por_id = p_usuario, cancelacion_motivo = p_motivo
     WHERE id = p_id;
    CALL sp_crear_devolucion('pedido', p_id, NULL, CONCAT('Cancelación de pedido ', fn_folio('#', p_id)), v_total, v_metodo, p_motivo, p_usuario, v_dev);
    COMMIT;
    SELECT p_id AS id, v_total AS reembolso, v_metodo AS metodo_pago, v_dev AS devolucion_id;
END $$

-- Cancela una renta confirmada de hoy en adelante y genera la devolucion del total (el trigger retira la comanda).
CREATE PROCEDURE sp_cancelar_renta(IN p_id INT, IN p_motivo VARCHAR(255), IN p_usuario INT)
    MODIFIES SQL DATA
BEGIN
    DECLARE v_estado, v_metodo VARCHAR(20);
    DECLARE v_vigente TINYINT;
    DECLARE v_total DECIMAL(10,2);
    DECLARE v_comandas INT DEFAULT 0;
    DECLARE v_dev INT;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; SET @snk_usuario_id = NULL; RESIGNAL; END;

    START TRANSACTION;
    SELECT estado, (fecha >= CURDATE()), total, metodo_pago INTO v_estado, v_vigente, v_total, v_metodo
      FROM reservaciones WHERE id = p_id FOR UPDATE;
    IF v_estado IS NULL THEN
        SIGNAL SQLSTATE '45404' SET MESSAGE_TEXT = 'La reservación no existe';
    ELSEIF v_estado <> 'confirmada' OR v_vigente = 0 THEN
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = 'La reservación ya está cancelada o su fecha ya pasó';
    END IF;

    SELECT COUNT(*) INTO v_comandas FROM evento_comandas WHERE reservacion_id = p_id AND estado NOT IN ('entregada', 'cancelada');
    SET @snk_usuario_id = p_usuario;
    UPDATE reservaciones SET estado = 'cancelada' WHERE id = p_id; -- trg_reservaciones_au cancela la comanda de cocina
    SET @snk_usuario_id = NULL;
    CALL sp_crear_devolucion('renta', NULL, p_id, CONCAT('Cancelación de renta ', fn_folio('R-', p_id)), v_total, v_metodo,
                             COALESCE(NULLIF(p_motivo, ''), 'Cancelación de la renta'), p_usuario, v_dev);
    COMMIT;
    SELECT p_id AS id, v_dev AS devolucion_id, (v_comandas > 0) AS comanda_cancelada;
END $$

-- Entrega a domicilio: inflables a 'rentado' y renta 'en_curso'.
CREATE PROCEDURE sp_entregar_renta(IN p_id INT, IN p_usuario INT)
    MODIFIES SQL DATA
BEGIN
    DECLARE v_modalidad, v_estado VARCHAR(20);
    DECLARE v_toca TINYINT;
    DECLARE v_n INT DEFAULT 0;
    DECLARE v_mal VARCHAR(80) DEFAULT NULL;
    DECLARE v_mal_estado VARCHAR(20);
    DECLARE v_msg VARCHAR(128);
    DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; SET @snk_usuario_id = NULL, @snk_motivo = NULL, @snk_reserva = NULL; RESIGNAL; END;

    START TRANSACTION;
    SELECT modalidad, estado, (fecha <= CURDATE()) INTO v_modalidad, v_estado, v_toca FROM reservaciones WHERE id = p_id FOR UPDATE;
    IF v_estado IS NULL THEN
        SIGNAL SQLSTATE '45404' SET MESSAGE_TEXT = 'La reservación no existe';
    ELSEIF v_modalidad <> 'domicilio' THEN
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = 'Solo las rentas a domicilio llevan entrega';
    ELSEIF v_estado <> 'confirmada' THEN
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = 'Esta renta ya fue entregada, finalizada o cancelada';
    ELSEIF v_toca = 0 THEN
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = 'Todavía no es la fecha de esta renta';
    END IF;

    -- Bloquea TODOS los inflables de la renta (mismo orden siempre: por id) y luego verifica que estén disponibles
    SELECT COUNT(*) INTO v_n FROM reservacion_inflables ri JOIN inflables i ON i.id = ri.inflable_id WHERE ri.reservacion_id = p_id FOR UPDATE;
    SELECT i.nombre, i.estado INTO v_mal, v_mal_estado
      FROM reservacion_inflables ri JOIN inflables i ON i.id = ri.inflable_id
     WHERE ri.reservacion_id = p_id AND i.estado <> 'disponible' ORDER BY i.id LIMIT 1 FOR UPDATE;
    IF v_mal IS NOT NULL THEN
        SET v_msg = LEFT(CONCAT('El inflable «', v_mal, '» está ', fn_inflable_estado_txt(v_mal_estado), ' y no se puede entregar'), 128);
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = v_msg;
    END IF;

    SET @snk_usuario_id = p_usuario, @snk_motivo = CONCAT('Entrega a domicilio ', fn_folio('R-', p_id)), @snk_reserva = p_id;
    UPDATE inflables i JOIN reservacion_inflables ri ON ri.inflable_id = i.id SET i.estado = 'rentado' WHERE ri.reservacion_id = p_id;
    SET @snk_usuario_id = NULL, @snk_motivo = NULL, @snk_reserva = NULL;
    UPDATE reservaciones SET estado = 'en_curso', entregado_en = NOW(), entregado_por_id = p_usuario WHERE id = p_id;
    COMMIT;
    SELECT p_id AS id, fn_folio('R-', p_id) AS folio;
END $$

-- Devolucion de una renta en curso: los inflables con danos (p_danados, ids separados por coma) van a mantenimiento
-- y los demas a limpieza; el deposito se reembolsa menos la multa por la misma forma de pago. Si se entrega despues de
-- la hora limite + 10 min, se crea un cobro de tiempo extra por cada media hora o fraccion a la tarifa por hora pagada.
CREATE PROCEDURE sp_devolver_renta(IN p_id INT, IN p_penalizacion DECIMAL(10,2), IN p_motivo VARCHAR(255), IN p_danados VARCHAR(500),
                                   IN p_nota VARCHAR(255), IN p_usuario INT)
    MODIFIES SQL DATA
BEGIN
    DECLARE v_estado, v_metodo VARCHAR(20);
    DECLARE v_deposito, v_reembolso, v_inflables, v_cuota, v_sugerido DECIMAL(10,2);
    DECLARE v_msg VARCHAR(128);
    DECLARE v_dev, v_extra, v_min, v_dur INT;
    DECLARE v_danados VARCHAR(500) DEFAULT REPLACE(COALESCE(p_danados, ''), ' ', '');
    DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; SET @snk_usuario_id = NULL, @snk_motivo = NULL, @snk_reserva = NULL; RESIGNAL; END;

    START TRANSACTION;
    SELECT estado, deposito, metodo_pago, total_inflables, cuota_espacio,
           TIMESTAMPDIFF(MINUTE, TIMESTAMP(fecha, hora_fin), NOW()), TIMESTAMPDIFF(MINUTE, hora_inicio, hora_fin)
      INTO v_estado, v_deposito, v_metodo, v_inflables, v_cuota, v_min, v_dur
      FROM reservaciones WHERE id = p_id FOR UPDATE;
    IF v_estado IS NULL THEN
        SIGNAL SQLSTATE '45404' SET MESSAGE_TEXT = 'La reservación no existe';
    ELSEIF v_estado = 'finalizada' THEN
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = 'Esta renta ya fue devuelta';
    ELSEIF v_estado <> 'en_curso' THEN
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = 'Solo se puede registrar la devolución de una renta en curso (entregada o ya iniciada)';
    ELSEIF p_penalizacion > v_deposito THEN
        SET v_msg = CONCAT('La multa no puede ser mayor al depósito ($', FORMAT(v_deposito, 2), ')');
        SIGNAL SQLSTATE '45400' SET MESSAGE_TEXT = v_msg;
    END IF;

    SET v_reembolso = v_deposito - p_penalizacion;
    UPDATE reservaciones
       SET estado = 'finalizada', penalizacion = p_penalizacion, penalizacion_motivo = IF(p_penalizacion > 0, p_motivo, NULL),
           devuelto_en = NOW(), devuelto_por_id = p_usuario
     WHERE id = p_id;

    -- Revisión: con daños -> mantenimiento (alerta); el resto -> limpieza. Solo se mueven los que siguen 'rentado'.
    SET @snk_usuario_id = p_usuario, @snk_reserva = p_id,
        @snk_motivo = LEFT(CONCAT('Dañado en devolución ', fn_folio('R-', p_id), IF(COALESCE(p_nota, '') <> '', CONCAT(': ', p_nota), '')), 255);
    UPDATE inflables i JOIN reservacion_inflables ri ON ri.inflable_id = i.id
       SET i.estado = 'mantenimiento'
     WHERE ri.reservacion_id = p_id AND i.estado = 'rentado' AND FIND_IN_SET(i.id, v_danados) > 0
       AND NOT EXISTS (SELECT 1 FROM reservacion_inflables o JOIN reservaciones ro ON ro.id = o.reservacion_id
                        WHERE o.inflable_id = i.id AND o.reservacion_id <> p_id AND ro.estado = 'en_curso');
    SET @snk_motivo = CONCAT('Devolución ', fn_folio('R-', p_id), IF(p_penalizacion > 0, CONCAT(' · con multa: ', p_motivo), ''));
    UPDATE inflables i JOIN reservacion_inflables ri ON ri.inflable_id = i.id
       SET i.estado = 'limpieza'
     WHERE ri.reservacion_id = p_id AND i.estado = 'rentado'
       AND NOT EXISTS (SELECT 1 FROM reservacion_inflables o JOIN reservaciones ro ON ro.id = o.reservacion_id
                        WHERE o.inflable_id = i.id AND o.reservacion_id <> p_id AND ro.estado = 'en_curso');
    SET @snk_usuario_id = NULL, @snk_motivo = NULL, @snk_reserva = NULL;

    -- Tiempo extra (10 min de tolerancia; bloques de 30 min a la tarifa por hora que se pagó por inflables + uso del salón)
    SET v_extra = NULL, v_sugerido = NULL;
    IF v_min > 10 AND (v_inflables + v_cuota) > 0 THEN
        SET v_sugerido = IF(v_dur > 0, ROUND(CEIL(v_min / 30) * ((v_inflables + v_cuota) / (v_dur / 60)) / 2, 2), 0);
        INSERT INTO cobros_extra (reservacion_id, minutos, monto_sugerido, creado_por_id) VALUES (p_id, v_min, v_sugerido, p_usuario);
        SET v_extra = LAST_INSERT_ID();
    END IF;

    CALL sp_crear_devolucion('renta', NULL, p_id, CONCAT('Depósito en garantía ', fn_folio('R-', p_id)), v_reembolso, v_metodo,
        IF(p_penalizacion > 0, CONCAT('Depósito con multa de $', FORMAT(p_penalizacion, 2), ': ', p_motivo), 'Devolución íntegra del depósito'), p_usuario, v_dev);
    COMMIT;
    SELECT p_id AS id, fn_folio('R-', p_id) AS folio, v_deposito AS deposito, p_penalizacion AS penalizacion, v_reembolso AS reembolso, v_dev AS devolucion_id,
           v_extra AS extra_id, GREATEST(v_min, 0) AS minutos_excedidos, v_sugerido AS extra_sugerido;
END $$

-- Rentas en el local: a su hora pasan solas a 'en_curso' y sus inflables a 'rentado' (la app la llama cada 30 s).
-- Si un inflable sigue en limpieza o mantenimiento, la renta espera.
CREATE PROCEDURE sp_iniciar_rentas_local()
    MODIFIES SQL DATA
BEGIN
    DECLARE v_n INT DEFAULT 0;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; SET @snk_usuario_id = NULL, @snk_motivo = NULL, @snk_reserva = NULL; RESIGNAL; END;
    START TRANSACTION;
    DROP TEMPORARY TABLE IF EXISTS tmp_inicio;
    CREATE TEMPORARY TABLE tmp_inicio (id INT NOT NULL PRIMARY KEY);
    INSERT INTO tmp_inicio (id)
    SELECT r.id FROM reservaciones r
     WHERE r.estado = 'confirmada' AND r.modalidad <> 'domicilio' AND r.fecha = CURDATE() AND r.hora_inicio <= CURTIME()
       AND NOT EXISTS (SELECT 1 FROM reservacion_inflables ri JOIN inflables i ON i.id = ri.inflable_id WHERE ri.reservacion_id = r.id AND i.estado <> 'disponible');
    SET @snk_usuario_id = NULL, @snk_motivo = 'Inicio de renta en el local', @snk_reserva = NULL;
    UPDATE inflables i JOIN reservacion_inflables ri ON ri.inflable_id = i.id JOIN tmp_inicio t ON t.id = ri.reservacion_id
       SET i.estado = 'rentado' WHERE i.estado = 'disponible';
    SET @snk_motivo = NULL;
    UPDATE reservaciones r JOIN tmp_inicio t ON t.id = r.id SET r.estado = 'en_curso', r.entregado_en = NOW(), r.entregado_por_id = NULL;
    SET v_n = ROW_COUNT();
    DROP TEMPORARY TABLE IF EXISTS tmp_inicio;
    COMMIT;
    SELECT v_n AS iniciadas;
END $$

-- Mantenimiento: limpieza / mantenimiento / disponible (nunca toca 'rentado', eso es de caja)
CREATE PROCEDURE sp_inflable_cambiar_estado(IN p_id INT, IN p_nuevo VARCHAR(20), IN p_motivo VARCHAR(255), IN p_usuario INT)
    MODIFIES SQL DATA
BEGIN
    DECLARE v_estado VARCHAR(20);
    DECLARE v_nombre VARCHAR(80);
    DECLARE v_msg VARCHAR(128);
    DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; SET @snk_usuario_id = NULL, @snk_motivo = NULL, @snk_reserva = NULL; RESIGNAL; END;

    IF p_nuevo NOT IN ('disponible', 'limpieza', 'mantenimiento') THEN
        SIGNAL SQLSTATE '45400' SET MESSAGE_TEXT = 'Estado no válido (disponible, limpieza o mantenimiento)';
    END IF;
    START TRANSACTION;
    SELECT estado, nombre INTO v_estado, v_nombre FROM inflables WHERE id = p_id FOR UPDATE;
    IF v_estado IS NULL THEN
        SIGNAL SQLSTATE '45404' SET MESSAGE_TEXT = 'El inflable no existe';
    ELSEIF v_estado = 'rentado' THEN
        SET v_msg = LEFT(CONCAT('«', v_nombre, '» está rentado: primero caja debe registrar su devolución'), 128);
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = v_msg;
    ELSEIF v_estado = p_nuevo THEN
        SET v_msg = LEFT(CONCAT('«', v_nombre, '» ya está ', fn_inflable_estado_txt(p_nuevo)), 128);
        SIGNAL SQLSTATE '45409' SET MESSAGE_TEXT = v_msg;
    END IF;

    SET @snk_usuario_id = p_usuario, @snk_reserva = NULL,
        @snk_motivo = COALESCE(NULLIF(p_motivo, ''), CASE p_nuevo WHEN 'disponible' THEN IF(v_estado = 'limpieza', 'Limpieza terminada', 'Reparación terminada')
                                                                   WHEN 'limpieza' THEN 'Enviado a limpieza' ELSE 'Enviado a mantenimiento' END);
    UPDATE inflables SET estado = p_nuevo WHERE id = p_id;
    SET @snk_usuario_id = NULL, @snk_motivo = NULL;
    COMMIT;
    SELECT p_id AS id, p_nuevo AS estado;
END $$

-- Triggers

CREATE TRIGGER trg_pedidos_bu BEFORE UPDATE ON pedidos FOR EACH ROW
BEGIN
    IF NEW.estado <> OLD.estado THEN
        IF NEW.estado = 'en_preparacion' AND NEW.en_preparacion_en <=> OLD.en_preparacion_en THEN SET NEW.en_preparacion_en = NOW(); END IF;
        IF NEW.estado = 'listo' AND NEW.listo_en <=> OLD.listo_en THEN SET NEW.listo_en = NOW(); END IF;
        IF NEW.estado = 'entregado' AND NEW.entregado_en <=> OLD.entregado_en THEN SET NEW.entregado_en = NOW(); END IF;
        IF NEW.estado = 'cancelado' AND NEW.cancelado_en IS NULL THEN SET NEW.cancelado_en = NOW(); END IF;
    END IF;
    IF NEW.pago_estado <> OLD.pago_estado THEN
        IF NEW.pago_estado = 'pagado' AND NEW.pagado_en IS NULL THEN SET NEW.pagado_en = NOW(); END IF;
        IF NEW.pago_estado IN ('cancelado', 'reembolsado') AND NEW.cancelado_en IS NULL THEN SET NEW.cancelado_en = NOW(); END IF;
    END IF;
END $$

CREATE TRIGGER trg_evento_comandas_bu BEFORE UPDATE ON evento_comandas FOR EACH ROW
BEGIN
    IF NEW.estado <> OLD.estado THEN
        IF NEW.estado = 'en_preparacion' THEN SET NEW.en_preparacion_en = NOW(); END IF;
        IF NEW.estado = 'lista' THEN SET NEW.lista_en = NOW(); END IF;
        IF NEW.estado = 'entregada' THEN SET NEW.entregada_en = NOW(); END IF;
        IF NEW.estado = 'cancelada' THEN SET NEW.cancelada_en = NOW(); END IF;
    END IF;
END $$

-- Al registrar una renta con alimentos, su paquete llega a cocina como comanda programada
CREATE TRIGGER trg_reservaciones_ai AFTER INSERT ON reservaciones FOR EACH ROW
BEGIN
    IF NEW.modalidad = 'con_alimentos' AND NEW.paquete_id IS NOT NULL THEN
        CALL sp_crear_comanda_evento(NEW.id);
    END IF;
END $$

-- Al cancelar una renta se retira su comanda de evento (si ya se entrego, se respeta)
CREATE TRIGGER trg_reservaciones_au AFTER UPDATE ON reservaciones FOR EACH ROW
BEGIN
    IF NEW.estado = 'cancelada' AND OLD.estado <> 'cancelada' THEN
        UPDATE evento_comandas SET estado = 'cancelada', actualizado_por_id = COALESCE(@snk_usuario_id, actualizado_por_id)
         WHERE reservacion_id = NEW.id AND estado NOT IN ('entregada', 'cancelada');
    END IF;
END $$

CREATE TRIGGER trg_inflables_bu BEFORE UPDATE ON inflables FOR EACH ROW
BEGIN
    IF NEW.estado <> OLD.estado THEN SET NEW.estado_desde = NOW(); END IF;
END $$

-- Todo cambio de estado de un inflable queda en su historial, venga de la app o de la BD
CREATE TRIGGER trg_inflables_au AFTER UPDATE ON inflables FOR EACH ROW
BEGIN
    IF NEW.estado <> OLD.estado THEN
        INSERT INTO inflable_estados (inflable_id, estado_anterior, estado_nuevo, motivo, reservacion_id, usuario_id)
        VALUES (NEW.id, OLD.estado, NEW.estado, COALESCE(@snk_motivo, 'Cambio directo en la base de datos'), @snk_reserva, @snk_usuario_id);
    END IF;
END $$

CREATE TRIGGER trg_devoluciones_bu BEFORE UPDATE ON devoluciones FOR EACH ROW
BEGIN
    IF NEW.estado <> OLD.estado THEN
        IF OLD.estado = 'pendiente' AND NEW.procesada_en IS NULL THEN SET NEW.procesada_en = NOW(); END IF;
        IF NEW.estado = 'completada' AND NEW.completada_en IS NULL THEN SET NEW.completada_en = NOW(); END IF;
    END IF;
END $$

-- Cambiar usuario, rol o contraseña o dar de baja cierra las sesiones abiertas (sube sesion_version)
CREATE TRIGGER trg_usuarios_bu BEFORE UPDATE ON usuarios FOR EACH ROW
BEGIN
    IF NOT (CAST(NEW.usuario AS BINARY) <=> CAST(OLD.usuario AS BINARY)) OR NOT (NEW.rol <=> OLD.rol)
       OR NOT (CAST(NEW.password AS BINARY) <=> CAST(OLD.password AS BINARY)) OR NOT (NEW.activo <=> OLD.activo) THEN
        SET NEW.sesion_version = OLD.sesion_version + 1;
    END IF;
END $$

DELIMITER ;