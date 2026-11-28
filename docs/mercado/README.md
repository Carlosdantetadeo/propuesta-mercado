# Base comercial del mercado

La fuente autorizada por el usuario es `TABLA DE MERCADO 20_10 - Tabla Mercado.pdf`, cuyo encabezado indica **21/10/2026**. Sustituye los datos ilustrativos como base del inventario comercial.

Se importó en Supabase `lhxcreidqswmbkhsebly`:

- 956 puestos con códigos únicos, numeración completa del 1 al 956.
- 561 vendidos: fondo rojo y estado VENDIDO coinciden en todos los casos.
- 395 disponibles: sin rojo y con estado vacío, según el criterio autorizado por el usuario.
- 50 rubros conservados tal como aparecen en la fuente, usados como agrupaciones de sectores; no representan aún contornos físicos.
- Precios en USD con IGV incluido.
- Área y geometría pendientes (`null`); no se inventaron coordenadas.

La primera extracción contó 953 puestos porque omitió los códigos sin espacio A-818, A-834 y S-874. El extractor ya contempla ambos formatos. El conteo definitivo es 956.

## Archivos y verificación

- `puestos-extraidos.csv`: inventario sin nombres ni apellidos de compradores.
- `resumen.json`: conteos y comprobaciones del PDF.
- `../../scripts/extract-market.py`: extracción por posición y color de fondo del documento.
- `../../scripts/prepare-market-import.py`: validación y generación del SQL.
- `../../supabase/imports/20261021_inventario_mercado.sql`: carga inicial transaccional, con huella SHA256 de la fuente y comprobación de inventario vacío. **Ya ejecutado; no volver a cargarlo.**

La comparación remota verificó 956 filas y cero diferencias en código, rubro, precio y estado. Se registraron 956 entradas de auditoría de importación. No se crearon reservas ficticias ni usuarios. El sector predeterminado «Sin asignar» se conserva sin puestos.

Los futuros cambios comerciales deben hacerse sobre esta base mediante las operaciones autorizadas; no se debe recargar el PDF para sobrescribir ventas o reservas posteriores. No ejecutar `supabase/seed.sql` sobre este proyecto.

Pendientes: cuenta Auth con perfil autorizado, correspondencia de puestos con el plano y áreas reales, y actualización del despliegue web. La compilación local con Supabase y moneda USD se completó correctamente.

## Actualización 03/11/2026

La fuente `tabla de mercado 03_11.pdf` reemplaza la base de datos como catálogo. Cambios frente a la versión 21/10:

- **1020 puestos** (antes 956): 64 nuevos (`A-961`–`A-1020`, `C-957`–`C-960`), ninguno sin geometría trazada todavía — ver más abajo.
- **4 puestos renombrados**: `C-915`–`C-918` (PATIO DE COMIDAS) ahora figuran como `S-915`–`S-918` (APUESTAS), mismo número físico.
- **86 cambios** de estado, precio, área o rubro en puestos existentes.
- **Área real (m²)** disponible por primera vez por fila; antes era `null`.
- El STATUS ahora viene como texto (`VENDIDO` o vacío), no por color de celda — extracción más confiable.
- Esta fuente trae columnas `NOMBRES`, `APELLIDOS`, `REFERENCIA`, `OBSERVACIONES` con datos personales de compradores. El extractor nunca las lee; no están en ningún archivo de este repositorio.

### Archivos

- `../../scripts/extract-market.py`: reescrito para el nuevo layout de columnas y para excluir explícitamente las columnas con datos personales.
- `../../scripts/map-market-plan.py`: misma malla trazada sobre `plano-original.webp`; ahora conserva el código anterior como alias cuando un número se renombra, y reporta qué códigos quedan sin coordenadas en vez de fallar.
- `../../scripts/prepare-market-update.py`: genera un UPDATE/INSERT guardado (no una carga inicial) que **omite cualquier puesto actualmente `separado` o `bloqueado`** en producción, para no pisar reservas o bloqueos hechos desde la app después del 21/10.
- `../../supabase/imports/20261103_actualizacion_inventario.sql`: salida de lo anterior. **No ejecutado desde aquí** — esta máquina no tiene credenciales del proyecto Supabase `lhxcreidqswmbkhsebly`. Revisar y ejecutar manualmente (SQL editor o `supabase db push`), y revisar la tabla temporal `_omitidos` que imprime al final para reconciliar a mano cualquier fila saltada.

### Pendiente antes de ver los 64 puestos nuevos en el plano visual

El trazado de geometría es manual sobre la imagen `plano-original.webp`; no existe una imagen de planta para la sección donde físicamente están estos 64 puestos nuevos. Hasta tener esa referencia (plano/foto con su ubicación), esos códigos existen en los datos pero no se dibujan en el mapa — el mapa ya está diseñado para tolerar esto (`${pendientes} puestos pendientes de ubicar`).

## Actualización 03/11/2026 (tarde) — plano real con coordenadas de los 1020 puestos

El usuario entregó `plano_naranjal_puestos.zip`: una digitalización (OCR + validación de secuencia) de `26 10 MASTER PLAN DE VENTAS.pdf`, con coordenadas x/y por puesto sobre una imagen base de 11233×4630 px. Resuelve el pendiente anterior.

- **822 de 1020 códigos coinciden exactamente** entre la tabla de ventas (fuente de precio/estado, ya verificada) y este plano OCR — para esos se usó la posición real del plano nuevo, incluidos los 64 que antes no tenían geometría.
- **198 códigos no coinciden entre fuentes** (ej. tabla de ventas dice `A-111`, el plano OCR trae `A-133` en una posición cercana): son bloques donde las dos digitalizaciones independientes (tabla de ventas vs. plano maestro) infirieron o leyeron una numeración distinta para la misma zona físicamente ambigua. **No se adivinó cuál de las dos tiene razón.** Esos 198 conservan la posición ya trazada a mano en la versión anterior (verificada visualmente), sin tocar.
- Se reemplazó la imagen de fondo (`public/promarsa/plano-original.webp`) por el plano general del zip (2400×989, ya a esta escala) y se actualizó el `viewBox` del SVG y las cámaras de encuadre (`commercial`, `reset-map`, zoom de detalle) de 1888×778 a 2400×989.
- Alineación verificada superponiendo las 1020 posiciones generadas sobre la imagen nueva (zoom en cada sector) antes de publicar — no es una suposición.
- El grupo "PATIO DE COMIDAS" ahora se arma automáticamente por `bloque` del plano OCR (un solo bloque de 42 puestos); se eliminó el rectángulo de etiqueta manual que existía en `market-map.ts` para ese caso especial.
- Archivos fuente de esta digitalización archivados en `plano-ocr/` (README propio, `puestos.csv`, `sectores.json` y la imagen de validación con bordes rojo/naranja por confianza). El `sectores.json` de esa carpeta **no se usó** para sector/rubro — esos ya vienen verificados de la tabla de ventas; el plano OCR marca 140 puestos con "confianza de sector baja" que no afectan geometría pero sí advierten sobre su propio etiquetado de rubro.
- Pendiente real restante: ninguno de los 1020 puestos queda ya sin geometría. Los 198 con numeración en disputa entre fuentes podrían revisarse a futuro contra el plano físico si se quiere subir su confianza, pero no es bloqueante — ya se muestran correctamente en el mapa con su posición original verificada.

## Actualización 2026-11-13

**Nota sobre el proyecto Supabase (2026-11-13)**: se verificó que `zdsmsopbabkhsgyoimwn` (sugerido inicialmente) está vacío — no tiene las tablas `puestos`/`sectores` — por lo que NO es el proyecto real. El proyecto correcto es **`lhxcreidqswmbkhsebly`**, como indican las entradas anteriores de este documento; el usuario confirmó en el Table Editor que ahí están `puestos` y `sectores` con 1020 filas. El SQL de esta actualización se ejecuta en `lhxcreidqswmbkhsebly`.

La fuente `TABLA DE MERCADO 1028 - SUPER OFICIAL PROMMASA.xlsx` reemplaza la base de datos como catálogo. El cruce se hizo por **número de puesto**, no por código completo, porque 317 puestos cambian de prefijo/zona entre esta fuente y la del 03/11.

- **1028 puestos** (antes 1020): **8 nuevos** (`C-1021`–`C-1028`, PATIO DE COMIDAS), ningún puesto eliminado.
- **317 renombrados**: mismo número físico, cambia el prefijo de zona (ej. `V-51` → `A-51`).
- **453 actualizados**: cambia rubro, precio y/o estado, mismo código.
- **250 sin cambios**.
- Dentro de los actualizados, **177 pasan de disponible a vendido** y **8 pasan de vendido a disponible** (`A-2`, `A-75`, `A-186`, `A-329`, `A-357`, `A-694`, `A-696`, `A-725`) — confirmado por el usuario como ventas canceladas, no un error de la fuente.
- **Precio**: cuando la fuente trae un "precio actualizado" además del precio base, se usa el actualizado (88 filas) — decisión del usuario.
- **Sectores**: la fuente nueva junta en un solo rubro tres pares que en la base siguen separados — `YUCA` / `OLLUCO`, `JOLLERIA` / `REGALO`, y `LECHE, HUEVOS QUESOS Y` / `EMBUTIDOS`. Por decisión del usuario se mantienen **separados**: para cualquier puesto cuyo rubro nuevo caiga en uno de esos tres pares, `sector_id` no se toca (se deja el que ya tenga en producción); solo se actualizan precio/área/estado para esas filas.
- Mismo criterio de estado que las actualizaciones previas: `vendido` si la fuente marca VENDIDO en cualquiera de sus dos columnas de status (la fuente trae dos bloques STATUS/NOMBRES/APELLIDOS por fila, no siempre coincidentes — ver más abajo). No se importan nombres ni apellidos de compradores.
- **Conflicto de compradores en la fuente (no afecta este import)**: en 272 de 1028 filas los dos bloques STATUS/NOMBRES de la fuente marcan "VENDIDO" pero con un comprador distinto cada uno — mismo puesto, dos nombres diferentes. Es un problema de gestión interna de la tabla, no de este catálogo (aquí solo se usa el booleano vendido/disponible); queda pendiente de resolver por quien administra las ventas, con acceso solo de administrador.

**⚠️ Corrección 2026-11-14 — el import de arriba se ejecutó con un criterio de "vendido" equivocado.** Se aplicó `vendido = (columna H = 'VENDIDO') OR (columna M = 'VENDIDO')`, dando 794 vendido / 234 disponible. Tras revisar con el cliente (hubo idas y vueltas: primero se dijo que H era la real, luego se mencionó la columna N por error — esa es NOMBRES, no STATUS —, y finalmente se confirmó): **la columna M es el registro real de ventas; la columna H debe ignorarse por completo**. El criterio correcto es `vendido = columna M = 'VENDIDO'`, que da **605 vendido / 423 disponible**. Ver `20261114_correccion_estado_vendido.sql` más abajo — revierte exactamente los 189 puestos que quedaron en `vendido` solo porque la columna H lo decía, sin tocar precio/área/sector (esos se calcularon bien, el bug era únicamente en `estado`).

### Archivos

- `../../scripts/prepare-market-update-1028.py`: genera el UPDATE/INSERT guardado, con la misma regla que `prepare-market-update.py` — **omite cualquier puesto actualmente `separado` o `bloqueado`** en producción, para no pisar reservas o bloqueos hechos desde la app.
- `../../supabase/imports/20261113_actualizacion_inventario_1028.sql`: salida de lo anterior. **Ya ejecutado por el usuario el 2026-11-14** en el proyecto Supabase `lhxcreidqswmbkhsebly` (confirmado: 0 filas omitidas, 1028 puestos en total) — pero con el criterio de `estado` equivocado, ver corrección abajo.
- `puestos-extraidos.csv`: actualizado a las 1028 filas de esta fuente (sigue sin nombres ni apellidos de compradores); es la nueva base para el próximo diff.
- `../../scripts/fix-vendido-column-m.py`: genera la corrección final del 2026-11-14 (189 puestos, solo columna `estado`), usando la columna M como autoritativa. Reemplaza una versión anterior del mismo día que asumía lo contrario (columna H); esa versión nunca se ejecutó ni se subió al repositorio.
- `../../supabase/imports/20261114_correccion_estado_vendido.sql`: salida de lo anterior. **Ya ejecutado por el usuario el 2026-11-14** en `lhxcreidqswmbkhsebly` (confirmado: 605 vendido / 423 disponible).

## Actualización 2026-11-14 (v2) — fuente "ACTUALIZADOok"

El usuario subió `TABLA DE MERCADO 1028 - SUPER OFICIAL PROMMASA ACTUALIZADOok.xlsx`, una versión más limpia de la fuente: **una sola columna STATUS** (ya no hay dos bloques STATUS/NOMBRES duplicados — se acabó la ambigüedad de la corrección anterior). Da **607 vendido / 421 disponible** — coincide con lo que el usuario había reportado desde el principio.

Diff contra la base anterior (605/423, tras la corrección de columna M):

- **10 renombrados**: `V-291`–`V-300` → `A-291`–`A-300` (mismo rubro JUGUERIA, solo cambia el prefijo de zona).
- **2 puestos pasan a vendido**: `V-121` y `A-706`.
- **74 correcciones de precio**, sobre todo en `A-877`–`A-910` (VERDURAS) y `S-911`–`S-956` (zona de servicios).
- 0 cambios de rubro.

### Archivos

- `../../scripts/prepare-market-update-1114.py`: genera el UPDATE guardado para estos 86 cambios (10+2+74), misma regla de **omitir `separado`/`bloqueado`**.
- `../../supabase/imports/20261114_actualizacion_1028_v2.sql`: salida de lo anterior. **No ejecutado desde aquí** — pendiente de correr en `lhxcreidqswmbkhsebly`.
- `../../src/data/plano-geometria.json`: re-indexadas las 10 claves de geometría `V-291..300` → `A-291..300` (misma posición física), para que no vuelvan a aparecer en gris en el mapa como pasó con el lote de 317 el 2026-11-13.
- `puestos-extraidos.csv`: actualizado a esta fuente (607/421); nueva base para el próximo diff.
- `../../Plano Mercado Naranjal - puestos 2026-11-14 v2.pdf`: plano imprimible (posiciones aproximadas desde el DXF 11/11, color por disponible/ocupado, sin nombres de compradores).

### Pendiente

- Geometría de los 8 puestos nuevos (`C-1021`–`C-1028`): no tienen posición trazada en el plano todavía.
- El conflicto de 272 compradores duplicados en la tabla fuente, para cuando se construya la vista de administrador con el detalle de comprador/pago.

## Actualización 2026-11-17

El usuario entregó `TABLA_DE_MERCADO_1028-17-11.md`, una exportación markdown de la misma fuente de una sola columna STATUS. Mismos 1028 puestos, mismos 50 rubros (0 renombres de rubro). Da **686 vendido / 342 disponible**.

Diff contra la base anterior (683/345, tras la actualización de servicios del 2026-11-15):

- **43 renombrados**: mismo número físico, solo cambia el prefijo de zona (ej. `V-41` → `A-41`); mismo rubro en los 43 casos.
- **3 puestos pasan a vendido**: `A-91`, `V-208`, `V-247`.
- **0 cambios de rubro, 0 cambios de precio**.

### Archivos

- `../../scripts/prepare-market-update-1117.py`: genera el UPDATE guardado para estos 46 cambios (43+3), misma regla de **omitir `separado`/`bloqueado`**.
- `../../supabase/imports/20261117_actualizacion_1028.sql`: salida de lo anterior. **No ejecutado desde aquí** — pendiente de correr en `lhxcreidqswmbkhsebly`.
- `../../src/data/plano-geometria.json`: re-indexadas las 43 claves de geometría afectadas por el cambio de prefijo (misma posición física), para que no aparezcan en gris en el mapa mientras no se ejecute el SQL.
- `puestos-extraidos.csv`: actualizado a esta fuente (686/342); nueva base para el próximo diff.

### Pendiente

- Ejecutar `20261117_actualizacion_1028.sql` en Supabase. Hasta entonces, el plano visual (que lee la geometría de este repo en tiempo de build) y la base de datos (que aún tiene los códigos/estado anteriores) quedarán desincronizados para esos 46 puestos.

### Corrección 2026-11-17 — los SQL pendientes fallaban con `relation "_omitidos" does not exist`

Al intentar ejecutar `20261115_servicios_vendidos.sql` el runner usado devolvió `ERROR: 42P01: relation "_omitidos" does not exist`. Causa: ese archivo (y los otros dos todavía pendientes, `20261114_actualizacion_1028_v2.sql` y `20261117_actualizacion_1028.sql`) usaban `begin; ... create temporary table _omitidos(...) on commit drop; ...` repartido en muchos statements separados por `;`. Esto asume que el cliente mantiene una sola sesión/transacción para todo el script; si el runner autocommitea cada statement por separado (o los manda por conexiones distintas de un pool), el `on commit drop` borra la tabla temporal apenas se crea, antes del primer `insert`.

Los tres archivos se reescribieron como un único bloque `do $$ ... end $$;` (un solo statement): cada fila a tocar usa `if exists (...) then <se registra como omitida> else <update> end if;` dentro del mismo bloque, con el conteo final (`<> 1028` → `raise exception`) y el aviso de omitidos (`raise notice`) al cierre. Al ser un solo statement, no depende de que el runner preserve sesión entre statements, y conserva la misma atomicidad (si `raise exception` dispara, Postgres revierte todo el bloque). `../../scripts/prepare-market-update-1114.py` se actualizó para emitir este formato en futuros usos; `20261114_actualizacion_1028_v2.sql` y `20261117_actualizacion_1028.sql` se reescribieron mecánicamente a partir del SQL ya generado (mismos cambios exactos, sin recalcular el diff) porque la base CSV ya había avanzado más allá de su punto de partida original.

## Actualización 2026-11-18 — datos de ocupante (nombre del comprador) en el admin

El usuario pidió mostrar en `/admin/puestos` el nombre del comprador de cada puesto ocupado, revirtiendo la política previa de no importar datos de compradores (ver secciones anteriores) — con la condición explícita de que sea **solo visible para admin**.

Antes de cargar los nombres se corrigió un hueco de seguridad: la columna `ocupante` (agregada en `20261115_admin_ocupante.sql`) era legible por cualquier rol autenticado (`admin`, `asesor`, `lector`) vía consulta directa a la tabla — las políticas RLS son por fila, no por columna, así que no alcanzaban a ocultarla aunque la UI de `/admin/puestos` sí verifica el rol antes de mostrar el dashboard.

- `../../supabase/migrations/202611180001_ocupante_solo_admin.sql`: revoca el `select` de la columna `ocupante` para el rol `authenticated` y agrega `puestos_admin()` (security definer), que solo devuelve filas cuando `mi_rol()='admin'`. **Ya ejecutado por el usuario el 2026-11-18** en `lhxcreidqswmbkhsebly`.
- `../../src/pages/admin/puestos.astro`: ahora carga los datos vía `puestos_admin()` en vez de `select` directo a la tabla (con fallback si la migración todavía no corrió); agrega un botón "Descargar CSV" (exporta lo que esté filtrado en pantalla, incluye ocupante); y corrige un bug donde las acciones de fila (`Marcar ocupado` / `Ver detalles`) se veían como texto plano sin ningún estilo — el `<style>` de la página estaba *scoped* por Astro, pero las filas se inyectan en tiempo de ejecución vía `innerHTML`, y esos elementos nunca reciben el atributo de scope, así que ninguna regla les aplicaba (ni botones ni las etiquetas de estado). Se cambió a `<style is:global>`. Desplegado a producción (Vercel) el 2026-11-18.
- `../../scripts/prepare-ocupantes-1117.py` → `../../supabase/imports/20261118_ocupantes_desde_tabla.sql`: carga nombre + referencia ("PROMMASA") para los 686 puestos vendidos, desde `NOMBRES`/`APELLIDOS`/`REFERENCIA` de `TABLA_DE_MERCADO_1028-17-11.md`. No hay documento ni teléfono en esa fuente. Solo toca filas con `estado='vendido'` (igual disciplina que las demás cargas masivas). **Ya ejecutado por el usuario el 2026-11-18**, después de la migración anterior.

## Actualización 2026-11-26 — rubro (typo y reconciliación 25-11)

- `../../supabase/imports/20261126_corrige_rubro_joyeria.sql`: corrige el typo de sector `JOLLERIA` → `JOYERIA` en Supabase; unifica `PAPA` / `PAPAS Y TUBERCULOS` en la fuente 25-11 para que coincida con el nombre ya usado en Supabase. `../../src/lib/plano/market-map.ts` gana la entrada `JOYERIA` en el diccionario de nombres cortos (acento para mostrar). **Ya corrido en producción.**
- `../../supabase/imports/20261126_reconcilia_rubro_1028.sql`: reconcilia el `sector_id` de 34 puestos con `TABLA DE MERCADO 1028 - 25-11.md` (`A-701..710` → GRANOS VERDES, `A-791..800` → CHOCLOS, `A-411..420` y `S-983..986` en sectores nuevos `YUCA / OLLUCO` y `LIBRES`, que no existían). Solo toca `sector_id`, no precio ni estado. **Ya corrido en producción.**

## Actualización 2026-11-28 — diff 26-11 vs 28-11 (`Cambios_Tabla_Mercado_26-11_vs_28-11.pdf`)

El cliente entregó un PDF comparativo entre `TABLA_DE_MERCADO_1028_ACTUALIZADO_AL_26-11.md` y `TABLA_DE_MERCADO_1028_actualizado_28-11.md`. Se verificó fila por fila contra ambos `.md` (no solo se confió en el PDF): coincide exactamente. Sin cambios de precio.

- **4 puestos pasan a vendido** (antes disponibles): `A-422`, `A-424` (PAPAS Y TUBERCULOS, titular LISBETH CARMEN SOTO BACILIO), `A-639`, `A-640` (VERDURAS, titular CHABELA BARZOLA OSORIO).
- **7 puestos pasan a disponible** (antes vendidos, se limpia ocupante): `A-287`, `A-322`, `A-324`, `A-337`, `A-445`, `A-561`, `A-562`.
- **2 puestos siguen vendido pero cambian de titular**: `A-563`, `A-564` → KARINA BARZOLA BARZOLA.
- **10 puestos cambian de rubro** VERDURAS → AJI AMARILLO-ROCOTO-KION (`A-691`..`A-700`). Ese rubro no existía como sector en Supabase; se crea igual que `YUCA / OLLUCO` y `LIBRES` el 2026-11-26 (decisión del cliente, `orden` provisional).

Nuevo total de referencia: **683 vendido / 345 disponible** (antes 686/342).

### Archivos

- `../../supabase/imports/20261128_actualizacion_26_11_vs_28_11.sql`: el `UPDATE` para los 23 puestos de arriba, mismo bloque `do $$ ... end $$` con guarda de **omitir `separado`/`bloqueado`** y chequeo de conteo final 1028. **No ejecutado desde aquí** — pendiente de correr en `lhxcreidqswmbkhsebly`.
- `puestos-extraidos.csv`: actualizado a esta fuente (683/345); nueva base para el próximo diff. No tiene columna de titular/ocupante, así que el cambio de titular en `A-563`/`A-564` no queda reflejado ahí, solo en el SQL.
- No se tocó `../../src/data/plano-geometria.json`: ningún código de puesto cambió (solo estado, ocupante y rubro), así que la geometría existente sigue siendo válida.

### Pendiente

- Ejecutar `20261128_actualizacion_26_11_vs_28_11.sql` en Supabase. Hasta entonces, el plano visual y el admin mostrarán el estado anterior (26-11) para estos 23 puestos.
