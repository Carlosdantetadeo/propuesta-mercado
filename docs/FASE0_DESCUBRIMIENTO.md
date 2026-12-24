# Fase 0: descubrimiento (Módulo A, hoja → Supabase)

Revisión del 2026-12-23, según `INSTRUCCIONES_AGENTE.md`. Sin código de carga todavía.
Este archivo **no contiene datos personales** (el repositorio es público): solo estructura.

## 1. Qué se revisó

| Fuente | Qué es | Estado |
|---|---|---|
| Código de la aplicación | Este repositorio (Astro + Supabase) | Revisado |
| Esquema de Supabase | 22 migraciones en `supabase/migrations/` | Revisado |
| `ANEXO I SOCIO A, B Y C OFICIAL.xlsx` | Matriz de socios A, B y C | Estructura revisada |
| `ANEXO I - COMPRADORES (2).xlsx` | Matriz de compradores | Estructura revisada |
| `SIMULADOR ACTUALIZADO….xlsx` | Simulador de cuotas (TEA, desgravamen, portes) | Estructura revisada |
| Tabla de mercado de Johana (Excel) | Estado de los 1028 puestos | Ya se carga con `/admin/tablas` |
| **Google Sheets del equipo** | Matriz de socios A, B y C en Drive (fuente de la carga) | Revisada en solo lectura: ver `docs/MAPEO.md` |

## 2. Las hojas que existen hoy

**Matriz socios A, B y C** — 1 pestaña de datos (189 filas con datos), encabezado en la **fila 3**,
75 columnas, 53 celdas combinadas y unas 850 fórmulas, más una pestaña "Ficha Socio" (formato de impresión).

**Matriz compradores** — pestaña "COMPRADORES", encabezado en la **fila 3**, 61 columnas, 48 celdas
combinadas y unas 1060 fórmulas, más dos pestañas de ficha ("Ficha comprador", "Ficha contado").

Problemas de estructura que afectan a una carga automática:

- **Encabezados combinados y columnas sin nombre**: "NUMERACIÓN" y "PRECIO IGV INCLUIDO $" ocupan
  varias columnas sin encabezado propio (un local y su precio por columna, hasta 6). Hay que leerlas por posición
  dentro del bloque, o pedir encabezados únicos (`LOCAL 1`, `PRECIO 1`, …).
- **Columnas calculadas con fórmulas** (precio final, monto pendiente, monto a financiar, monto de cuotas,
  monto total final): **no se cargan**; la aplicación las calcula. Sirven para comparar y detectar diferencias.
- **Dos personas en una celda** ("DNI1 Y DNI2"): la aplicación ya tiene segundo titular y cónyuge cotitular,
  pero la hoja no los separa.
- Columnas de seguimiento sin destino en la base: "MENSAJE POR WSP", "STATUS / PAGOS" y "NOTARÍA" (compradores).

## 3. Lo que guarda la aplicación (tablas que tocaría la carga)

| Tabla | Qué guarda | Reglas importantes |
|---|---|---|
| `socios` | Una ficha por socio o comprador | `n_orden` único **por grupo** (socios 1, 2…; compradores 1-C, 2-C…); DNI de 8 dígitos o documento de 9–12; estado civil de una lista cerrada; montos ≥ 0 |
| `socio_locales` | Hasta 6 puestos por ficha, con su precio | Un puesto en **una sola** ficha; el puesto debe existir en `puestos` |
| `socio_firmas` | Anexo I enviado/firmado, cita, contrato firmado, letras pendientes | Una fila por ficha |
| `socio_pagos` | Pagos posteriores | **No se borran ni editan**: se anulan con motivo; solo el superadmin con 2FA |
| `puestos` | Plano: estado de cada puesto | Solo 3 estados en uso: ocupado, disponible, bloqueado |

Protecciones que la carga debe respetar:

- **RLS**: la matriz solo la leen/escriben cuentas `superadmin` con 2FA. Una carga con rol propio se salta esa
  pantalla, por eso su rol debe poder escribir **solo** en las tablas y columnas aprobadas.
- **Auditoría**: triggers en `socios`, `socio_locales`, `socio_firmas`, `socio_pagos` guardan cada cambio en
  `matriz_auditoria` con su autor. La carga debe quedar identificada como "Carga desde hoja".
- **Versión**: `socios.version` sube con cada cambio (bloqueo optimista de la pantalla).
- **Eliminar** una ficha guarda una copia en `socios_eliminados`; la carga **no borra** (regla 6).
- **Cambio de titularidad** tiene su propio flujo (reinicia firmas, conserva pagos): la carga no debe
  imitarlo cambiando solo el nombre.

## 4. Cálculos que hoy hace solo la pantalla (Fase 0, punto 4)

Están en `src/lib/matriz/calculo.ts` y `src/lib/matriz/pagos.ts`, no en la base:

- precio total, precio final, monto pendiente, monto a financiar (`resumen`);
- cronograma de cuotas con TEA, desgravamen y portes (`cronograma`);
- estado de cuenta: cuotas pagadas, atrasadas, 2.º pago (`estadoCuenta`);
- alertas de datos faltantes (`alertas`): DNI, dirección, cónyuge, locales sin precio…;
- coeficiente por área (9 m² y 10 m²) para documentos.

Como la carga solo guardaría los datos de origen y estos cálculos se hacen al mostrar, **no hace falta
repetirlos**. Sí hace falta repetir las **validaciones** de la pantalla antes de escribir.

## 5. Borrador de mapeo inicial (reemplazado por `docs/MAPEO.md`)

Si la hoja del equipo tiene las mismas columnas que la matriz de socios:

| Columna de la hoja | Tabla.campo | Transformación / validación |
|---|---|---|
| N° ORDEN | socios.n_orden | entero > 0; identifica la ficha junto con el grupo |
| TIPO DE SOCIO | socios.tipo_socio | catálogo A / B / C (compradores en su hoja) |
| ITEM | socios.item | texto |
| PENDIENTES LETRA DE CAMBIO | socio_firmas.letras_pendientes | texto |
| NOMBRES Y APELLIDOS | socios.nombre | quitar espacios; 3–200 caracteres; dos personas → revisión |
| DNI | socios.dni | 8 dígitos o 9–12 alfanumérico; si no, error |
| COPIA DE DNI | socios.copia_dni | sí/no |
| FECHA DE NACIMIENTO / CADUCIDAD | socios.fecha_nacimiento / dni_caducidad | fecha explícita; ambigua → error |
| TELEF | socios.telefono | normalizar, guardar como texto |
| SE ENVIÓ / FIRMÓ ANEXO 1 | socio_firmas.anexo_enviado / anexo_firmado | sí/no |
| PENDIENTE FIRMA DE CONTRATO FECHA Y HORA | socio_firmas.cita_contrato | fecha y hora de Lima |
| PROGRAMACIÓN | socio_firmas.programado | sí/no |
| FIRMÓ CONTRATO | socio_firmas.contrato_firmado | sí/no |
| OBSERVACIONES | socios.observaciones | texto |
| DIRECCIÓN / ESTADO CIVIL / CIUDAD / DISTRITO | socios.* | estado civil del catálogo |
| MERCADO MAYORISTA | socios.mercado_actual | por confirmar |
| RUBRO | socios.rubro | texto |
| TIPO DE COMPRADOR | socios.tipo_comprador | COMERCIANTE / INVERSOR |
| NUMERACIÓN (bloque) + PRECIO (bloque) | socio_locales.puesto_codigo / precio | hasta 6; el puesto debe existir y no estar en otra ficha |
| DESCUENTOS | socios.descuento | decimal ≥ 0, dólares (confirmar) |
| PAGO ANTICIPADO $ | socios.pago_anticipado | decimal ≥ 0 |
| CONTRATO 10% | socios.contrato_10 | decimal ≥ 0 |
| MAX. 3 MESES 10% / FECHA | socios.pago_3_meses / fecha_pago_3_meses | decimal / fecha |
| N. CUOTAS / INICIO PAGO CUOTAS | socios.n_cuotas / inicio_cuotas | 1–240 / fecha |
| PRECIO FINAL, MONTO PENDIENTE, MONTO A FINANCIAR, MONTO CUOTAS, MONTO TOTAL FINAL | — | **no se cargan** (los calcula la app): solo se comparan |
| PAGÓ 10% / PAGÓ PUESTOS AL CONTADO | socio_pagos? | **por decidir**: los pagos hoy solo los registra el superadmin |
| MENSAJE POR WSP, STATUS / PAGOS | — | sin destino |

Campos de la aplicación sin columna en la hoja: segundo titular (`cocomprador_nombre/dni`),
`conyuge_cotitular`, `forma_pago` (CUOTAS / CONTADO), cónyuge (si no está en columnas no revisadas).

## 6. Decisiones técnicas a tomar

1. **Cada 10 minutos**: Vercel gratis solo permite 1 tarea al día. Opciones: `pg_cron` en Supabase con una
   Edge Function, GitHub Actions programado (gratis, repositorio público) o un servidor pequeño.
2. **Conexión a la base**: desde funciones sin servidor conviene el pooler de Supabase (modo transacción).
3. **Copias de seguridad**: plan gratuito sin restauración a un momento exacto → `pg_dump` manual antes de
   cada carga real.
4. **Proyecto de pruebas**: no hay un Supabase de pruebas; las pruebas automáticas usan PGlite local con las
   mismas migraciones (ya funciona para la matriz).

## 7. Preguntas pendientes para el responsable

1. ¿**Cuál es la hoja** de Google Sheets? ¿Es la matriz de socios, la de compradores, ambas, u otra
   distinta (por ejemplo, seguimiento de leads o de pagos)? Necesito una **copia de prueba** o un `.xlsx`.
2. ¿Qué controla esa hoja y quién la llena (cuántas personas)? ¿Quién resuelve las dudas de mapeo?
3. ¿La hoja manda sobre la aplicación en todos los campos, o la aplicación también se edita? (Define qué
   campos quedan de solo lectura en la aplicación.)
4. ¿Los **pagos** se cargan desde la hoja o se siguen registrando a mano en la matriz?
5. ¿Los montos están todos en **dólares**?
6. ¿Cómo distinguir una fila de socio de una de comprador si están en la misma hoja?
7. Para avisos: ~~Telegram~~ descartado (2026-12-23); aviso dentro de la PWA o correo.
8. ¿El agente de voz (PWA) del Módulo B podrá dar nombres o solo cifras totales? (Recomendado: solo cifras.)

**Siguiente paso:** con la hoja y las respuestas, se completa `docs/MAPEO.md`. Hasta su aprobación no se
programa la carga.
