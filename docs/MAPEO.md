# Mapeo: hoja de Drive → matriz de socios (Supabase)

Borrador para aprobación (Fase 0 de `INSTRUCCIONES_AGENTE.md`). Revisión del 2026-12-23, en solo lectura.
**Sin datos personales** (el repositorio es público): solo columnas, reglas y conteos.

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

Valores de "Si hay error": **Revisión** = la fila no se carga y queda marcada en `ESTADO_CARGA`;
**Aviso** = se carga lo demás y el campo queda vacío con su aviso.

| Pestaña | Columna de la hoja | Tabla | Campo | Tipo | Obligatorio | Transformación | Validación | Si hay error |
|---|---|---|---|---|---|---|---|---|
| Socios | A · Nº ORDEN | socios | n_orden | entero | Sí | número → entero | > 0, único | Revisión |
| Socios | B / C / D · TIPO DE SOCIO (X en A, B o C) | socios | tipo_socio | texto | No | columna con "X" → A, B o C | una sola marca | Sin marca → vacío + aviso de la matriz; dos marcas → Revisión |
| Socios | E · ITEM | socios | item | texto | No | número o letra → texto | — | — |
| Socios | F · PENDIENTES LETRA DE CAMBIO | socio_firmas | letras_pendientes | texto | No | quitar espacios | — | — |
| Socios | G · NOMBRES Y APELLIDOS | socios | nombre | texto | Sí | quitar espacios dobles | 3–200 caracteres | Revisión |
| Socios | H · DNI | socios | dni | texto | No | número → texto; **completar con ceros a 8 dígitos** (por aprobar) | 8 dígitos o 9–12 alfanumérico | Aviso |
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
| Socios | W · ESTADO CIVIL | socios | estado_civil | catálogo | No | igual al catálogo | SOLTERO/A, CASADO/A, CONVIVIENTE, DIVORCIADO/A, VIUDO/A | "CASADOS", "SOLTERA - SOLTERO" → Revisión (dos titulares) |
| Socios | X · CIUDAD | socios | ciudad | texto | No | "LIMA - LIMA" → LIMA (por aprobar) | — | — |
| Socios | Y · DISTRITO | socios | distrito | texto | No | quitar espacios | — | — |
| Socios | Z · MERCADO MAYORISTA | socios | mercado_actual | texto | No | quitar espacios | — | — |
| Socios | AA · RUBRO | socios | rubro | texto | No | quitar espacios | — | — |
| Socios | AB · FECHA | socios | fecha_registro | fecha | No | fecha de la celda; texto "9/28/2026" es **mes/día** (por aprobar) | fecha posible | Aviso |
| Socios | AD · TIPO DE COMPRADOR | socios | tipo_comprador | catálogo | Sí | — | COMERCIANTE / INVERSOR | Revisión |
| Socios | AE–AV · NUMERACIÓN (LOCAL 1 a 6: código, m², coeficiente) | socio_locales | puesto_codigo, orden | texto | No | quitar espacios; "A795" → "A-795" | el puesto existe en el plano y no está en otra ficha | número sin letra ("135") o puesto inexistente → Revisión |
| Socios | AF, AI, AL, AO, AR, AU · m² | — | — | — | — | **no se carga**: el área sale del inventario de puestos | se compara con el inventario | distinta → Aviso |
| Socios | AG, AJ, AM, AP, AS, AV · coeficiente | — | — | — | — | **no se carga**: la matriz usa su tabla de coeficientes | — | ver pregunta 6 |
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
| O · SOCIO CONTACTADO | Seguimiento; no existe en la matriz (pregunta 3) |
| R · MENSAJE POR WSP | Seguimiento; no existe en la matriz |
| U · FIRMÓ CONTRATO AL CONTADO | Ver pregunta 4 (forma de pago) |
| AC · STATUS /PAGOS | Montos que parecen lo pagado; ver pregunta 5 |
| AW · N° de locales | Se calcula de los locales |
| BD · total de precios, BF · PRECIO FINAL, BH · MONTO PENDIENTE, BO · MONTO A FINANCIAR, BR · MONTO CUOTAS, BS · MONTO TOTAL FINAL, BT · DATOS DE PAGO | **Calculadas**: la matriz las calcula. Se comparan y, si no coinciden, Aviso |
| BJ · PAGÓ 10%, BK · PAGÓ PUESTOS AL CONTADO, BM · PAGÓ 10% MAX. 3 MESES | Mezclan "OK", montos y fechas: no sirven como pagos (pregunta 5) |
| BU–BY · moneda y cuenta de destino | Iguales en todas las filas: ya están en los parámetros de la matriz |
| BZ · Nº ORDEN (repetido) | Solo se usa para comprobar que coincide con la columna A |

### Campos de la matriz sin columna en la hoja

| Campo | Qué pasa |
|---|---|
| conyuge_nombre, conyuge_dni, conyuge_cotitular | No hay columnas: los casados quedan con el aviso "faltan datos del cónyuge" (pregunta 2) |
| cocomprador_nombre, cocomprador_dni (segundo titular) | No hay columnas (pregunta 2) |
| forma_pago (CUOTAS / CONTADO) | No hay columna directa (pregunta 4) |
| fecha_nacimiento del cónyuge, email, aporte, separacion_* | Sin columna: se mantienen como estén en la matriz |

## Campos que deberían quedar de solo lectura en la aplicación

Si la hoja pasa a mandar, los campos de la tabla de arriba **no deberían editarse en la matriz** (la siguiente
carga los pisaría). Si alguien los cambia en la aplicación, la carga no los sobrescribe en silencio: los
registra como conflicto (Fase 3). Los **pagos**, las **firmas escaneadas**, los **documentos** y el **cambio de
titularidad** siguen siendo solo de la aplicación.

## Conteos de la revisión (para dimensionar)

| Situación | Filas |
|---|---|
| Socios en la hoja | 183 |
| Sin tipo A/B/C marcado | 9 |
| DNI guardado como número (posible pérdida de ceros) | 150 |
| Caducidad "NO CADUCA" | 8 |
| Caducidad con error | 6 |
| Cita de contrato con fecha real | 17 de 65 llenas |
| Estado civil fuera del catálogo | 3 |
| Fechas de registro escritas como texto | 8 |
| Códigos de local sin letra o mal escritos | 7 |

## Preguntas pendientes

1. **DNI**: ¿se completan con ceros a la izquierda hasta 8 dígitos los que la hoja guardó como número?
2. **Cónyuge y segundo titular**: no hay columnas. ¿Se agregan a la hoja o se siguen completando en la matriz?
3. **SOCIO CONTACTADO** y **MENSAJE POR WSP**: ¿se necesitan en la aplicación (hoy no existen) o se dejan solo en la hoja?
4. **Forma de pago**: ¿cómo se sabe si un socio paga al contado? ¿La columna "FIRMÓ CONTRATO AL CONTADO" o la pestaña "Ficha socio contado"?
5. **Pagos**: "STATUS /PAGOS" y las columnas "PAGÓ…" no traen pagos ordenados (fecha, monto, operación). ¿Los pagos se siguen registrando solo en la matriz?
6. **Coeficiente**: la hoja usa 0,0098 para 9 m² y la matriz 0,00098 (y rechaza 0,98%). ¿Cuál es el correcto?
7. **Compradores**: no están en esta hoja. ¿Hay otra hoja de compradores para cargar, o se siguen manejando en la matriz?
8. **Fechas escritas como texto** ("9/28/2026"): ¿son mes/día?
9. **Ciudad** "LIMA - LIMA": ¿se unifica como LIMA?
10. **¿La hoja manda** sobre la matriz en estos campos (y la matriz queda de solo lectura para ellos)?

**Siguiente paso:** con tus respuestas se cierra este mapeo. Hasta que lo apruebes no se programa la carga (Fase 1).
