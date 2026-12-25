# Mapeo: hoja de Drive → matriz de socios (Supabase)

**Aprobado el 2026-12-23** (Fase 0 de `INSTRUCCIONES_AGENTE.md`). Revisión del 2026-12-23, en solo lectura.
**Sin datos personales** (el repositorio es público): solo columnas, reglas y conteos.

## Decisiones aprobadas (2026-12-23)

1. **DNI**: los que la hoja guardó como número se completan con ceros a la izquierda hasta 8 dígitos.
2. **Dos personas en la misma celda**: la hoja no tiene columnas para el cónyuge ni el segundo titular; quien
   la llena escribe a las dos personas en la misma celda (nombre, DNI, caducidad, estado civil). La carga los
   separa con reglas fijas (ver "Dos titulares en una celda").
3. **Forma de pago**: la hoja no la dice; solo se sabe cuando hay depósito bancario. **No se carga**: se sigue
   indicando en la matriz.
4. **Coeficiente**: se usa el de la matriz (0,00098 para 9 m²). El 0,0098 de la hoja es un error y se ignora.
5. **Compradores**: están en otra hoja de Drive (sección "Hoja de compradores"; su ID va en `.env`).
6. **SOCIO CONTACTADO, MENSAJE POR WSP, CONSTANCIA DE SEPARACIÓN y NOTARÍA**: no se necesitan en la aplicación.
7. **Pagos**: se copian de la hoja a la matriz (sección "Pagos desde la hoja"). Sin N° de operación: solo sirven para saber que pagó.
8. **Fechas escritas como texto** ("9/28/2026"): son **mes/día**.
9. **"LIMA - LIMA"** se guarda como **LIMA**.
10. **La hoja manda** en los campos mapeados: en la matriz quedan de solo lectura (cambio de la aplicación que se mostrará y aprobará aparte).
11. **Compradores, FIRMA DE CONTRATO**: es la fecha en que firmó → contrato firmado = sí, con esa fecha.
12. **STATUS /PAGOS**: en **compradores** es el **monto de la separación**. En socios repite el pago anticipado: no se carga.

## Dos titulares en una celda (reglas fijas, sin IA)

La hoja la llena una persona sin formación técnica: se espera texto libre y dos personas en una celda.

| Caso en la hoja | Qué hace la carga |
|---|---|
| DNI con **dos documentos** ("12345678 Y 87654321", "…; …", "… - …") **y** nombre con un solo " Y " que separa dos nombres | 1.ª persona → titular (`nombre`, `dni`); 2.ª → cónyuge o segundo titular según el estado civil |
| Estado civil **"CASADOS"** | 2.ª persona → `conyuge_nombre` / `conyuge_dni` y `conyuge_cotitular = sí`. El estado civil del titular queda **vacío con aviso** (CASADO o CASADA: no se adivina) |
| Estado civil **"SOLTERA - SOLTERO"** (dos valores) | 2.ª persona → `cocomprador_nombre` / `cocomprador_dni`; titular con el 1.er valor (SOLTERA) |
| Estado civil **"SOLTEROS"** | 2.ª persona → segundo titular; estado civil del titular **vacío con aviso** |
| Caducidad con **dos fechas** ("23/01/2031 y 18/05/2030") | 1.ª fecha → titular; la 2.ª no tiene campo en la matriz y se ignora |
| Nombre con " Y " pero **un solo DNI**, o DNI doble con nombre que no se puede partir en dos | **Revisión**: no se adivina dónde termina un nombre |
| Ya existe en la matriz con los dos titulares separados a mano | Se compara; si coincide no se toca, si no, **Revisión** |

## Pagos desde la hoja (reglas fijas)

En la matriz cada pago necesita **fecha, concepto y monto > 0**; el medio es DEPÓSITO y el N° de operación
queda vacío. La nota dice de qué columna salió ("Carga desde hoja: PAGÓ 10%"). El **pago anticipado** de la
ficha ya se toma como recibido: no se registra como pago.

| Hoja | Columna | Valor en la celda | Pago que se registra |
|---|---|---|---|
| Socios | BJ · PAGÓ 10% | monto | concepto FIRMA, ese monto |
| Socios | BJ · PAGÓ 10% | "OK" o una fecha | concepto FIRMA, monto = CONTRATO 10% (BI) de la misma fila |
| Socios | BK · PAGÓ PUESTOS AL CONTADO 10% | monto | concepto FIRMA, ese monto |
| Socios | BM · PAGÓ 10% MAX. 3 MESES | "OK" | concepto SEGUNDO, monto = MAX. 3 MESES 10% (BL) |
| Socios | BM · PAGÓ 10% MAX. 3 MESES | texto con un monto ("ADELANTO $800…") | **Revisión** (la IA no lee montos de un texto) |
| Compradores | P · DEPÓSITO DEL 20% + Q · FECHA DE DEPÓSITO | monto + fecha u "OK" | concepto FIRMA, monto de P |
| Cualquiera | — | "0", vacío | no se registra |

**Fecha del pago**: la de la celda si es una fecha; si dice "OK" o trae solo el monto, la **fecha de firma del
contrato**; si tampoco hay, **Revisión** (no se inventa una fecha).

**Sin duplicados**: si la ficha ya tiene un pago vigente del mismo concepto (registrado a mano o en una carga
anterior), no se agrega otro; si los montos no coinciden, Aviso. Un pago nunca se edita ni se borra: si la
hoja cambia un monto ya cargado, va a **Revisión** para anularlo y registrar el correcto en la matriz.

## Hoja de origen

- Google Sheets compartida por enlace (el ID va en `.env` como `GOOGLE_SHEET_ID`, no en el código).
- Pestaña que se carga: **"SOCIOS  Y COMPRADORES A, B Y C"** (dos espacios después de SOCIOS).
  Las pestañas "Ficha Socio" y "Ficha socio contado" son formatos de impresión: **no se cargan**.
- Encabezado en las **filas 3 a 5** (celdas combinadas); datos desde la **fila 6**; la fila **"TOTALES"**
  (hoy la 192) se ignora, igual que toda fila cuyo N° de orden no sea un número.
- Hoy: 183 socios (N° 1 a 183, sin repetidos). Solo socios A, B y C; **no hay compradores** en esta hoja.
- Las columnas se ubican por su encabezado (regla de la Fase 2). Los bloques sin encabezado propio
  (tipo, locales, precios, cuenta) se ubican **por posición dentro de su bloque combinado**; si el bloque
  cambia de tamaño, la carga se detiene y avisa.

## Identificación

- Una fila = una ficha de `socios`, reconocida por **N° de orden** dentro del grupo de socios (no compradores).
- Si el N° de orden ya existe en Supabase y el **nombre es muy distinto**, no se sobrescribe: va a revisión
  (puede ser un cambio de titularidad, que tiene su propio flujo en la matriz).
- Si el N° de orden no existe: ficha nueva.
- Si una ficha de la matriz ya no está en la hoja: se marca para revisión, **no se borra**.

## Tabla de mapeo

Valores de "Si hay error": **Revisión** = la fila no se carga y queda marcada en el control de la carga (`ingestion.sync_rows` / `sync_issues`; la hoja no se toca);
**Aviso** = se carga lo demás y el campo queda vacío con su aviso.

| Pestaña | Columna de la hoja | Tabla | Campo | Tipo | Obligatorio | Transformación | Validación | Si hay error |
|---|---|---|---|---|---|---|---|---|
| Socios | A · Nº ORDEN | socios | n_orden | entero | Sí | número → entero | > 0, único | Revisión |
| Socios | B / C / D · TIPO DE SOCIO (X en A, B o C) | socios | tipo_socio | texto | No | columna con "X" → A, B o C | una sola marca | Sin marca → vacío + aviso de la matriz; dos marcas → Revisión |
| Socios | E · ITEM | socios | item | texto | No | número o letra → texto | — | — |
| Socios | F · PENDIENTES LETRA DE CAMBIO | socio_firmas | letras_pendientes | texto | No | quitar espacios | — | — |
| Socios | G · NOMBRES Y APELLIDOS | socios | nombre | texto | Sí | quitar espacios dobles | 3–200 caracteres | Revisión |
| Socios | H · DNI | socios | dni | texto | No | número → texto; completar con ceros a 8 dígitos; dos documentos → ver "Dos titulares" | 8 dígitos o 9–12 alfanumérico | Aviso |
| Socios | I · COPIA DE DNI | socios | copia_dni | sí/no | No | SI → sí; NO → no | catálogo | otro texto → no + Revisión del valor |
| Socios | J · FECHA DE NACIMIENTO | socios | fecha_nacimiento | fecha | No | fecha de la celda | fecha posible | texto → Aviso |
| Socios | K · FECHA DE CADUCIDAD | socios | dni_caducidad / dni_no_caduca | fecha / sí-no | No | "NO CADUCA" → dni_no_caduca = sí | fecha posible | dos fechas, "ILEGIBLE", mal escrita → Aviso |
| Socios | L · TELEF | socios | telefono | texto | No | número → texto, sin espacios | — | — |
| Socios | M · SE ENVIO INF ANEXO 1 | socio_firmas | anexo_enviado | sí/no | No | SI → sí | catálogo | otro texto → Revisión del valor |
| Socios | N · FIRMO ANEXO 1 | socio_firmas | anexo_firmado | sí/no | No | SI → sí; NO FIRMO → no | catálogo | otro → Revisión del valor |
| Socios | P · PENDIENTE FIRMA DE CONTRATO FECHA Y HORA | socio_firmas | cita_contrato (+ cita_nota) | fecha y hora | No | fecha/hora de Lima; el texto original se guarda en cita_nota | fecha posible | "OK", "23/12 3PM", texto libre → solo cita_nota + Aviso |
| Socios | Q · OBSERVACIONES | socios | observaciones | texto | No | — | — | — |
| Socios | S · PROGRAMACION | socio_firmas | programado | sí/no | No | SI → sí | catálogo | — |
| Socios | T · FIRMÓ CONTRATO | socio_firmas | contrato_firmado | sí/no | No | OK → sí | catálogo | otro → Revisión del valor |
| Socios | V · DIRECCIÓN | socios | direccion | texto | No | quitar espacios | — | — |
| Socios | W · ESTADO CIVIL | socios | estado_civil | catálogo | No | igual al catálogo | SOLTERO/A, CASADO/A, CONVIVIENTE, DIVORCIADO/A, VIUDO/A | "CASADOS", "SOLTERA - SOLTERO", "SOLTEROS" → ver "Dos titulares" |
| Socios | X · CIUDAD | socios | ciudad | texto | No | "LIMA - LIMA" → LIMA | — | — |
| Socios | Y · DISTRITO | socios | distrito | texto | No | quitar espacios | — | — |
| Socios | Z · MERCADO MAYORISTA | socios | mercado_actual | texto | No | quitar espacios | — | — |
| Socios | AA · RUBRO | socios | rubro | texto | No | quitar espacios | — | — |
| Socios | AB · FECHA | socios | fecha_registro | fecha | No | fecha de la celda; texto "9/28/2026" es mes/día | fecha posible | Aviso |
| Socios | AD · TIPO DE COMPRADOR | socios | tipo_comprador | catálogo | Sí | — | COMERCIANTE / INVERSOR | Revisión |
| Socios | AE–AV · NUMERACIÓN (LOCAL 1 a 6: código, m², coeficiente) | socio_locales | puesto_codigo, orden | texto | No | quitar espacios; "A795" → "A-795" | el puesto existe en el plano y no está en otra ficha | número sin letra ("135") o puesto inexistente → Revisión |
| Socios | AF, AI, AL, AO, AR, AU · m² | — | — | — | — | **no se carga**: el área sale del inventario de puestos | se compara con el inventario | distinta → Aviso |
| Socios | AG, AJ, AM, AP, AS, AV · coeficiente | — | — | — | — | **no se carga**: la matriz usa su tabla de coeficientes (decisión 4) | — | — |
| Socios | AX–BC · PRECIO IGV INCLUIDO $ (precio 1 a 6) | socio_locales | precio | decimal USD | No | precio N ↔ local N | ≥ 0; 0 solo si no hay local | precio sin local o local sin precio → Revisión |
| Socios | BE · DESCUENTOS | socios | descuento | decimal USD | No | — | ≥ 0 | Revisión |
| Socios | BG · PAGO ANTICIPADO $ | socios | pago_anticipado | decimal USD | No | — | ≥ 0 | Revisión |
| Socios | BI · CONTRATO 10% | socios | contrato_10 | decimal USD | No | valor resultante de la fórmula | ≥ 0 | Revisión |
| Socios | BL · MAX. 3 MESES 10% | socios | pago_3_meses | decimal USD | No | valor resultante | ≥ 0 | Revisión |
| Socios | BN · FECHA PAGO. 3 MESES 10% | socios | fecha_pago_3_meses | fecha | No | — | fecha posible | Aviso |
| Socios | BP · N. CUOTAS | socios | n_cuotas | entero | No | — | 1–240 | Revisión |
| Socios | BQ · INICIO PAGO CUOTAS | socios | inicio_cuotas | fecha | No | — | fecha posible | Aviso |

### Columnas sin destino (no se cargan)

| Columna | Motivo |
|---|---|
| O · SOCIO CONTACTADO | No se necesita en la aplicación (decisión 6) |
| R · MENSAJE POR WSP | No se necesita en la aplicación (decisión 6) |
| U · FIRMÓ CONTRATO AL CONTADO | La forma de pago no se carga (decisión 3) |
| AC · STATUS /PAGOS | En socios repite el pago anticipado (decisión 12) |
| AW · N° de locales | Se calcula de los locales |
| BD · total de precios, BF · PRECIO FINAL, BH · MONTO PENDIENTE, BO · MONTO A FINANCIAR, BR · MONTO CUOTAS, BS · MONTO TOTAL FINAL, BT · DATOS DE PAGO | **Calculadas**: la matriz las calcula. Se comparan y, si no coinciden, Aviso |
| BU–BY · moneda y cuenta de destino | Iguales en todas las filas: ya están en los parámetros de la matriz |
| BZ · Nº ORDEN (repetido) | Solo se usa para comprobar que coincide con la columna A |

### Campos de la matriz sin columna en la hoja

| Campo | Qué pasa |
|---|---|
| conyuge_nombre, conyuge_dni, conyuge_cotitular | Sin columna: salen de la celda compartida ("Dos titulares"); si no hay segunda persona, queda como esté en la matriz |
| cocomprador_nombre, cocomprador_dni (segundo titular) | Igual que el cónyuge |
| forma_pago (CUOTAS / CONTADO) | No se carga: se indica en la matriz cuando hay depósito (decisión 3) |
| fecha_nacimiento del cónyuge, email, aporte, separacion_* | Sin columna: se mantienen como estén en la matriz |

## Campos que quedan de solo lectura en la aplicación

La hoja manda (decisión 10): los campos de la tabla de arriba **no deberían editarse en la matriz** (la siguiente
carga los pisaría). Si alguien los cambia en la aplicación, la carga no los sobrescribe en silencio: los
registra como conflicto (Fase 3). Las **firmas escaneadas**, los **documentos** y el **cambio de
titularidad** siguen siendo solo de la aplicación.

## Conteos de la revisión (para dimensionar)

| Situación | Filas |
|---|---|
| Socios en la hoja | 183 |
| Sin tipo A/B/C marcado | 9 |
| DNI guardado como número (se completan ceros) | 150 |
| Caducidad "NO CADUCA" | 8 |
| Caducidad con error | 6 |
| Cita de contrato con fecha real | 17 de 65 llenas |
| Estado civil fuera del catálogo | 3 |
| Fechas de registro escritas como texto | 8 |
| Códigos de local sin letra o mal escritos | 7 |

## Hoja de compradores

- Otra Google Sheet (ID en `.env` como `GOOGLE_SHEET_COMPRADORES_ID`). Pestaña **"COMPRADORES"**; "Ficha comprador"
  y "Ficha contado" son formatos de impresión y no se cargan.
- Encabezado en las filas 3 a 5; datos desde la **fila 6**; fila **"TOTALES"** (hoy la 18) se ignora.
- Hoy: **12 compradores**, N° de orden con sufijo: **1-C a 12-C** (se guarda el número; el grupo es COMPRADOR).
- Campos que esta hoja **no trae** (tipo, ítem, mercado, fecha de registro, observaciones, seguimiento del Anexo I): la carga no los toca.
- Diferencias con la hoja de socios: no hay tipo A/B/C ni seguimiento de Anexo I; **5 locales** (no 6);
  el pago del contrato es **20%** (no 10%); tiene constancia de separación, depósito, fecha de firma y notaría.
- Dos personas en una celda: 5 DNI dobles, 6 nombres con " Y ", 3 "CASADOS", 1 "SOLTEROS", 3 caducidades dobles.

| Columna | Tabla.campo | Transformación / validación | Si hay error |
|---|---|---|---|
| A · Nº ORDEN ("1-C") | socios.n_orden (grupo COMPRADOR) | quitar "-C" → entero > 0, único entre compradores | Revisión |
| B · NOMBRES Y APELLIDOS | socios.nombre (+ cónyuge / segundo titular) | ver "Dos titulares" | Revisión |
| C · DNI | socios.dni (+ conyuge_dni / cocomprador_dni) | ceros a 8 dígitos; dos documentos → "Dos titulares" | Aviso |
| D · COPIA DE DNI | socios.copia_dni | SI / NO | Revisión del valor |
| E · FECHA DE NACIMIENTO | socios.fecha_nacimiento | fecha; texto (dos fechas) → 1.ª | Aviso |
| F · FECHA DE CADUCIDAD | socios.dni_caducidad / dni_no_caduca | "NO CADUCA"; dos fechas → 1.ª | Aviso |
| G · TELEF | socios.telefono | número → texto | — |
| H · DIRECCIÓN, J · CIUDAD, K · DISTRITO, L · RUBRO | socios.* | quitar espacios | — |
| I · ESTADO CIVIL | socios.estado_civil | catálogo; CASADOS / SOLTEROS → "Dos titulares" | Aviso |
| N · TIPO DE COMPRADOR | socios.tipo_comprador | COMERCIANTE; **INVERSIONISTA → INVERSOR** | Revisión |
| T–AH · NUMERACIÓN (LOCAL 1 a 5: código, m², coeficiente) | socio_locales.puesto_codigo, orden | igual que socios; m² y coeficiente no se cargan | Revisión |
| AJ–AN · PRECIO IGV INCLUIDO $ (precio 1 a 5) | socio_locales.precio | precio N ↔ local N | Revisión |
| AP · DESCUENTOS | socios.descuento | decimal ≥ 0 | Revisión |
| AR · PAGO ANTICIPADO $ | socios.pago_anticipado | decimal ≥ 0 | Revisión |
| AT · CONTRATO 20% | socios.contrato_10 (pago a la firma) | valor resultante | Revisión |
| AU · MAX. 3 MESES 20% | socios.pago_3_meses | valor resultante | Revisión |
| AV · PAGO FECHA MAX. 3 MESES 20% | socios.fecha_pago_3_meses | fecha | Aviso |
| AX · N. CUOTAS / AY · INICIO PAGO CUOTAS | socios.n_cuotas / inicio_cuotas | 1–240 / fecha | Revisión / Aviso |
| R · FIRMA DE CONTRATO (fecha) | socio_firmas.cita_contrato + contrato_firmado = sí | fecha en que firmó (decisión 11) | Aviso |
| M · STATUS /PAGOS | socios.separacion_monto | monto de la separación (decisión 12) | Aviso |
| O · CONSTANCIA DE SEPARACIÓN FIRMADA, S · NOTARIA | — | no se cargan (decisión 6) | — |
| P · DEPOSITO DEL 20% / Q · FECHA DE DEPÓSITO | socio_pagos | ver "Pagos desde la hoja" | Revisión |
| AI, AO, AQ, AS, AW, AZ, BA, BB | — | calculadas: solo se comparan | Aviso |
| BC–BG · moneda y cuenta; BH · Nº ORDEN repetido | — | iguales en todas las filas / comprobación | — |

## Preguntas pendientes

Todas respondidas y mapeo aprobado el 2026-12-23.

**Siguiente paso:** Fase 1 (lectura y validación en modo prueba, sin escribir en Supabase).
