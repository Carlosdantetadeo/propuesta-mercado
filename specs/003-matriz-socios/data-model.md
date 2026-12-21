# Modelo de datos — Gestión (matriz, documentos, firmas)

Esquema vigente tras las migraciones `202612180001` … `202612210004`. Todas las tablas tienen
RLS; las escrituras sensibles pasan por funciones `security definer`.

```
perfiles ──(acceso_gestion)──► mi_gestion(): superadmin(2FA) | comercial | null
                                                                    
socios 1──* socio_locales *──1 puestos (001)
  │  1──1 socio_firmas
  │  1──* socio_pagos
  │  1──* firma_escaneos
  │  1──* documentos_emitidos
  └─(al eliminar)► socios_eliminados (copia jsonb)
matriz_parametros (1 fila) · coeficientes_area (área → coeficiente) · matriz_auditoria
vista matriz_socios = socios + locales + montos derivados + firmas
```

## socios
| Campo | Tipo | Regla |
|---|---|---|
| id | uuid | PK |
| n_orden | int | único por grupo (socios vs compradores) |
| tipo_socio | text | `A`, `B`, `C`, `COMPRADOR` |
| item | text | referencia del Excel |
| nombre | text | 3–200, titular 1 |
| dni | text | 8 dígitos o 9–12 alfanumérico |
| copia_dni, fecha_nacimiento, dni_caducidad, dni_no_caduca | | datos del DNI |
| telefono, direccion, ciudad, distrito, rubro, mercado_actual | text | |
| estado_civil | text | SOLTERO/A, CASADO/A, CONVIVIENTE, DIVORCIADO/A, VIUDO/A |
| conyuge_nombre, conyuge_dni | text | casados: firma el contrato |
| conyuge_cotitular | bool | el cónyuge también es titular (sale en Anexo I, constancias, listas) |
| cocomprador_nombre, cocomprador_dni | text | **segundo titular** no cónyuge; excluyente con cónyuge |
| tipo_comprador | text | COMERCIANTE / INVERSOR |
| forma_pago | text | CUOTAS / CONTADO |
| aporte, descuento, pago_anticipado, contrato_10, pago_3_meses | numeric | montos (≥ 0) |
| n_cuotas (1–240), inicio_cuotas | | cronograma |
| separacion_monto, separacion_fecha | | constancia de separación |
| fecha_registro, observaciones | | |
| fecha_pago_3_meses | date | **obsoleta**: hoy se calcula (cita + 3 meses) |
| version, creado_en, actualizado_en | | control de concurrencia |

Restricciones: `socios_un_segundo_firmante` (no cónyuge y segundo titular a la vez),
`socios_cotitular_con_conyuge` (marca solo si hay cónyuge).

## socio_locales
`socio_id`, `orden` (1–6), `puesto_codigo` → `puestos.codigo` (**único**: un puesto, una persona),
`ubicacion`, `precio`. Se reemplazan en bloque con `matriz_asignar_locales` (atómico, con versión).

## socio_firmas
`anexo_enviado`, `anexo_firmado`, `programado`, `cita_contrato` (timestamptz), `cita_nota`,
`contrato_firmado`, `letras_pendientes`, `actualizado_en/por`. Etapa derivada:
sin_enviar → anexo_enviado → anexo_firmado → cita → contrato_firmado.

## socio_pagos
`fecha`, `concepto` (FIRMA, SEGUNDO, CUOTA + `cuota_n`, FINAL, OTRO), `monto` (> 0), `medio`
(DEPOSITO, TRANSFERENCIA, EFECTIVO, CHEQUE, OTRO), `operacion`, `nota`, `anulado` +
`anulado_motivo` (≥ 5) + `anulado_en`, `registrado_por` (lo pone la base). Inmutable salvo anular una vez.

## firma_escaneos
`documento` (anexo-i, contrato, constancia, reglamento, otro), `ruta` (bucket privado `firmas`),
`nombre_archivo`, `tamano`, `subido_por/en`, `anulado` + motivo. No se borra.

## documentos_emitidos
`socio_id`, `actor_id`, `documentos[]` (contrato, anexo-i, constancia, reglamento,
constancia-accionista), `formato` (consulta, pdf, word), `fecha_firma`, `director_id`.

## matriz_parametros (una fila)
TEA, desgravamen mensual, portes mensuales, moneda, banco y cuentas (USD/PEN + CCI), datos del
vendedor (razón social, RUC, domicilio, partida), firmantes 1 y 2, `version`.

## coeficientes_area
`area` → `coeficiente` (0 < c < 0.005; p. ej. 9 m² → 0.00098 = 0.098%).

## socios_eliminados
`socio_id`, `n_orden`, `nombre`, `motivo`, `actor_id`, `copia` (jsonb con todo, incluidos pagos).

## matriz_auditoria
`tabla`, `registro_id`, `actor_id`, `accion`, `antes`, `despues`, `creada_en` (trigger en
socios, socio_locales, socio_firmas, parámetros, coeficientes, pagos, escaneos). Solo lectura.
