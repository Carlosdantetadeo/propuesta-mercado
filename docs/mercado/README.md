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
- `../../scripts/archivo/extract-market.py`: extracción por posición y color de fondo del documento.
- `../../scripts/archivo/prepare-market-import.py`: validación y generación del SQL.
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

- `../../scripts/archivo/extract-market.py`: reescrito para el nuevo layout de columnas y para excluir explícitamente las columnas con datos personales.
- `../../scripts/archivo/map-market-plan.py`: misma malla trazada sobre `plano-original.webp`; ahora conserva el código anterior como alias cuando un número se renombra, y reporta qué códigos quedan sin coordenadas en vez de fallar.
- `../../scripts/archivo/prepare-market-update.py`: genera un UPDATE/INSERT guardado (no una carga inicial) que **omite cualquier puesto actualmente `separado` o `bloqueado`** en producción, para no pisar reservas o bloqueos hechos desde la app después del 21/10.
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

- `../../scripts/archivo/prepare-market-update-1028.py`: genera el UPDATE/INSERT guardado, con la misma regla que `prepare-market-update.py` — **omite cualquier puesto actualmente `separado` o `bloqueado`** en producción, para no pisar reservas o bloqueos hechos desde la app.
- `../../supabase/imports/20261113_actualizacion_inventario_1028.sql`: salida de lo anterior. **Ya ejecutado por el usuario el 2026-11-14** en el proyecto Supabase `lhxcreidqswmbkhsebly` (confirmado: 0 filas omitidas, 1028 puestos en total) — pero con el criterio de `estado` equivocado, ver corrección abajo.
- `puestos-extraidos.csv`: actualizado a las 1028 filas de esta fuente (sigue sin nombres ni apellidos de compradores); es la nueva base para el próximo diff.
- `../../scripts/archivo/fix-vendido-column-m.py`: genera la corrección final del 2026-11-14 (189 puestos, solo columna `estado`), usando la columna M como autoritativa. Reemplaza una versión anterior del mismo día que asumía lo contrario (columna H); esa versión nunca se ejecutó ni se subió al repositorio.
- `../../supabase/imports/20261114_correccion_estado_vendido.sql`: salida de lo anterior. **Ya ejecutado por el usuario el 2026-11-14** en `lhxcreidqswmbkhsebly` (confirmado: 605 vendido / 423 disponible).

## Actualización 2026-11-14 (v2) — fuente "ACTUALIZADOok"

El usuario subió `TABLA DE MERCADO 1028 - SUPER OFICIAL PROMMASA ACTUALIZADOok.xlsx`, una versión más limpia de la fuente: **una sola columna STATUS** (ya no hay dos bloques STATUS/NOMBRES duplicados — se acabó la ambigüedad de la corrección anterior). Da **607 vendido / 421 disponible** — coincide con lo que el usuario había reportado desde el principio.

Diff contra la base anterior (605/423, tras la corrección de columna M):

- **10 renombrados**: `V-291`–`V-300` → `A-291`–`A-300` (mismo rubro JUGUERIA, solo cambia el prefijo de zona).
- **2 puestos pasan a vendido**: `V-121` y `A-706`.
- **74 correcciones de precio**, sobre todo en `A-877`–`A-910` (VERDURAS) y `S-911`–`S-956` (zona de servicios).
- 0 cambios de rubro.

### Archivos

- `../../scripts/archivo/prepare-market-update-1114.py`: genera el UPDATE guardado para estos 86 cambios (10+2+74), misma regla de **omitir `separado`/`bloqueado`**.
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

- `../../scripts/archivo/prepare-market-update-1117.py`: genera el UPDATE guardado para estos 46 cambios (43+3), misma regla de **omitir `separado`/`bloqueado`**.
- `../../supabase/imports/20261117_actualizacion_1028.sql`: salida de lo anterior. **No ejecutado desde aquí** — pendiente de correr en `lhxcreidqswmbkhsebly`.
- `../../src/data/plano-geometria.json`: re-indexadas las 43 claves de geometría afectadas por el cambio de prefijo (misma posición física), para que no aparezcan en gris en el mapa mientras no se ejecute el SQL.
- `puestos-extraidos.csv`: actualizado a esta fuente (686/342); nueva base para el próximo diff.

### Pendiente

- Ejecutar `20261117_actualizacion_1028.sql` en Supabase. Hasta entonces, el plano visual (que lee la geometría de este repo en tiempo de build) y la base de datos (que aún tiene los códigos/estado anteriores) quedarán desincronizados para esos 46 puestos.

### Corrección 2026-11-17 — los SQL pendientes fallaban con `relation "_omitidos" does not exist`

Al intentar ejecutar `20261115_servicios_vendidos.sql` el runner usado devolvió `ERROR: 42P01: relation "_omitidos" does not exist`. Causa: ese archivo (y los otros dos todavía pendientes, `20261114_actualizacion_1028_v2.sql` y `20261117_actualizacion_1028.sql`) usaban `begin; ... create temporary table _omitidos(...) on commit drop; ...` repartido en muchos statements separados por `;`. Esto asume que el cliente mantiene una sola sesión/transacción para todo el script; si el runner autocommitea cada statement por separado (o los manda por conexiones distintas de un pool), el `on commit drop` borra la tabla temporal apenas se crea, antes del primer `insert`.

Los tres archivos se reescribieron como un único bloque `do $$ ... end $$;` (un solo statement): cada fila a tocar usa `if exists (...) then <se registra como omitida> else <update> end if;` dentro del mismo bloque, con el conteo final (`<> 1028` → `raise exception`) y el aviso de omitidos (`raise notice`) al cierre. Al ser un solo statement, no depende de que el runner preserve sesión entre statements, y conserva la misma atomicidad (si `raise exception` dispara, Postgres revierte todo el bloque). `../../scripts/archivo/prepare-market-update-1114.py` se actualizó para emitir este formato en futuros usos; `20261114_actualizacion_1028_v2.sql` y `20261117_actualizacion_1028.sql` se reescribieron mecánicamente a partir del SQL ya generado (mismos cambios exactos, sin recalcular el diff) porque la base CSV ya había avanzado más allá de su punto de partida original.

## Actualización 2026-11-18 — datos de ocupante (nombre del comprador) en el admin

El usuario pidió mostrar en `/admin/puestos` el nombre del comprador de cada puesto ocupado, revirtiendo la política previa de no importar datos de compradores (ver secciones anteriores) — con la condición explícita de que sea **solo visible para admin**.

Antes de cargar los nombres se corrigió un hueco de seguridad: la columna `ocupante` (agregada en `20261115_admin_ocupante.sql`) era legible por cualquier rol autenticado (`admin`, `asesor`, `lector`) vía consulta directa a la tabla — las políticas RLS son por fila, no por columna, así que no alcanzaban a ocultarla aunque la UI de `/admin/puestos` sí verifica el rol antes de mostrar el dashboard.

- `../../supabase/migrations/202611180001_ocupante_solo_admin.sql`: revoca el `select` de la columna `ocupante` para el rol `authenticated` y agrega `puestos_admin()` (security definer), que solo devuelve filas cuando `mi_rol()='admin'`. **Ya ejecutado por el usuario el 2026-11-18** en `lhxcreidqswmbkhsebly`.
- `../../src/pages/admin/puestos.astro`: ahora carga los datos vía `puestos_admin()` en vez de `select` directo a la tabla (con fallback si la migración todavía no corrió); agrega un botón "Descargar CSV" (exporta lo que esté filtrado en pantalla, incluye ocupante); y corrige un bug donde las acciones de fila (`Marcar ocupado` / `Ver detalles`) se veían como texto plano sin ningún estilo — el `<style>` de la página estaba *scoped* por Astro, pero las filas se inyectan en tiempo de ejecución vía `innerHTML`, y esos elementos nunca reciben el atributo de scope, así que ninguna regla les aplicaba (ni botones ni las etiquetas de estado). Se cambió a `<style is:global>`. Desplegado a producción (Vercel) el 2026-11-18.
- `../../scripts/archivo/prepare-ocupantes-1117.py` → `../../supabase/imports/20261118_ocupantes_desde_tabla.sql`: carga nombre + referencia ("PROMMASA") para los 686 puestos vendidos, desde `NOMBRES`/`APELLIDOS`/`REFERENCIA` de `TABLA_DE_MERCADO_1028-17-11.md`. No hay documento ni teléfono en esa fuente. Solo toca filas con `estado='vendido'` (igual disciplina que las demás cargas masivas). **Ya ejecutado por el usuario el 2026-11-18**, después de la migración anterior.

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

- `../../supabase/imports/20261128_actualizacion_26_11_vs_28_11.sql`: el `UPDATE` para los 23 puestos de arriba, mismo bloque `do $$ ... end $$` con guarda de **omitir `separado`/`bloqueado`** y chequeo de conteo final 1028. **Ya ejecutado por el usuario** en `lhxcreidqswmbkhsebly`; confirmado también en `/admin/puestos`.
- `puestos-extraidos.csv`: actualizado a esta fuente (683/345); nueva base para el próximo diff. No tiene columna de titular/ocupante, así que el cambio de titular en `A-563`/`A-564` no queda reflejado ahí, solo en el SQL.
- No se tocó `../../src/data/plano-geometria.json`: ningún código de puesto cambió (solo estado, ocupante y rubro), así que la geometría existente sigue siendo válida.

## Actualización 2026-12-02 — nuevo plano vectorial (`MARKETING Y VENTAS.pdf`) y color por rubro

El cliente entregó `MARKETING Y VENTAS.pdf` (lámina A-1, "PLANO: MARKETING VENTAS"), un plano CAD vectorial — no un escaneo — cuyo tamaño de página (3370.39×1870.87) coincide casi exactamente con el `viewBox` del mapa publicado (3370×1871). Se usó como la nueva fuente visual y de geometría, reemplazando el trazado anterior (que venía de OCR sobre una imagen rasterizada, `26 10 MASTER PLAN DE VENTAS.pdf` del 03/11).

**Verificación de rubros antes de regenerar nada**: se extrajo, por posición de texto y color de relleno vectorial, el rubro de 1008 de los 1028 puestos y se comparó contra `puestos-extraidos.csv` (fuente vigente desde el 28/11). **1004 de 1008 coinciden exactamente** (99.6%) — el plano nuevo confirma el inventario actual, no lo reordena. Quedan 4 discrepancias de baja confianza (mayoría de bloque 60-75%, no 100%): `A-461` (PAPA Y TUBERCULOS → PAPAS Y TUBERCULOS, probablemente un solo rótulo mal leído dentro de un bloque ya mixto a propósito), `S-945`/`S-948` (BANCOS O CAJAS → T. TECNOLOGIA) y `S-965` (FARMACIA → TELEFONIA). **Pendiente de decisión del cliente** antes de tocar `sector_id` en Supabase para esas 4 filas — no se asumió ningún cambio.

Al revisar visualmente la franja de servicios (la zona de menor confianza, ya señalada en la actualización del 03/11) se encontró además que el plano nuevo dibuja el quiebre entre **FARMACIA / TIENDA DE CONVENIENCIA / APUESTAS / LIBRES** en una posición ligeramente distinta a la numeración de `puestos-extraidos.csv` para `S-971`–`S-973`: el rótulo impreso "TIENDA DE CONVENIENCIA" en el plano nuevo parece arrancar una celda antes de donde la tabla lo tiene hoy. No se corrigió a ciegas — queda para que el cliente lo confirme contra el plano físico junto con los 4 puntos anteriores.

**20 códigos no aparecen en el plano nuevo** (`A-491`; `S-978`–`S-986`, APUESTAS/LIBRES; `V-121`–`V-130`, COSTURA) — la misma zona de numeración en disputa ya señalada el 03/11 entre la tabla de ventas y el plano maestro. Conservan su posición y color de zona anteriores sin cambios.

### Geometría regenerada

Con los 1008 puestos resueltos se recalculó `../../src/data/plano-geometria.json` directamente desde los vectores del PDF (método de "pitch" por vecino más cercano, igual familia de técnica que `scripts/archivo/merge-plano-ocr.py`): para cada puesto se promedia la distancia a sus vecinos de fila/columna y se dimensiona la celda al 85% de esa distancia. Verificación exhaustiva: 0 pares de puestos con más de 20% de superposición, 0 celdas con área fuera de 30%–300% de la mediana de su bloque. Los 20 códigos sin posición en el PDF nuevo conservan su rect anterior (ningún puesto queda sin dibujar). Mismos 1028 códigos que antes — cero altas, cero bajas.

La geometría anterior era notablemente menos precisa en la franja de servicios (ej. `S-911` se corrigió ~170 unidades en x) — coincide con que esa era la zona digitalizada por OCR con menor confianza desde el 03/11.

### Imagen de fondo reemplazada

`../../public/promarsa/plano-fondo-2026.webp` se regeneró renderizando la página del PDF nuevo a 3x con PyMuPDF y reduciendo con LANCZOS a 3370×1871 (mismo tamaño exacto que la imagen anterior), igual método que `scripts/archivo/extract-plan.py`. `../../public/promarsa/plano-original.pdf` (el enlace "Plano original ↗" del pie del mapa) también se actualizó al PDF nuevo.

### Color por rubro (zona, no puesto)

Se agregó una capa `#map-sector-wash` (debajo de los puestos, en `MarketMap.astro` / `market-map.ts`) que tiñe el polígono de cada sector con un color de "familia" — 8 colores categóricos validados con el validador de paletas accesibles del repo (separación CVD y contraste verificados). El color de **estado** del puesto (disponible/vendido/separado/bloqueado) no cambia; sigue siendo lo único que se pinta sobre el puesto mismo.

Los contornos de zona se calcularon agrupando por cercanía los puestos de cada rubro en la geometría nueva (excluyendo los 20 códigos sin posición real, para no heredar cajas obsoletas). `COSTURA`, `APUESTAS` y `LIBRES` quedan sin tinte por ahora porque sus puestos están en la zona de numeración en disputa — se completan cuando se resuelva esa disputa.

Se eliminó la capa de texto `#map-rubros` (61 `<text>` con coordenadas fijas a mano) en vez de reposicionarla: el plano nuevo ya imprime los nombres de rubro en negrita sobre cada bloque, con mejor tipografía y cobertura que la capa manual anterior — mantenerla duplicaba el texto. Mismo criterio que ya se había aplicado una vez en este componente (ver comentario en `market-map.ts`: la imagen de fondo con rótulos impresos no necesita rótulos propios encima).

### Archivos

- `../../supabase/imports/20261201_color_por_rubro.sql`: asigna el color de familia a los ~50 sectores (todos nacieron en `#64748b`, gris placeholder, desde el import inicial del 21/10 y nunca se habían coloreado). Incluye verificación final de sectores que no hicieron match. **Ya ejecutado por el usuario el 2026-12-04** en `lhxcreidqswmbkhsebly`. Verificado: solo quedan en gris los sectores sin puestos (`EMBUTIDOS`, `OLLUCO`, `YUCA`, `REGALO`, huérfanos de fusiones anteriores) y el placeholder `Sin asignar`.
- `../../supabase/imports/20261202_contorno_por_rubro.sql`: puebla `sectores.contorno` con los polígonos calculados; antes todos tenían `'[]'::jsonb`. **Ya ejecutado por el usuario el 2026-12-04** en `lhxcreidqswmbkhsebly`. Verificado: solo quedan sin contorno `COSTURA`, `APUESTAS`, `LIBRES` (numeración en disputa, como se esperaba), los mismos sectores huérfanos sin puestos, y `Sin asignar`. `TIENDA DE CONVENIENCIA` sí recibió contorno correctamente.
- `../../src/data/plano-geometria.json`, `../../public/promarsa/plano-fondo-2026.webp`, `../../public/promarsa/plano-original.pdf`: reemplazados como se describe arriba.
- `../../src/components/plano/MarketMap.astro`, `../../src/lib/plano/market-map.ts`, `../../src/styles/market-map.css`: capa `#map-sector-wash` agregada; capa `#map-rubros` vaciada.

### Pendiente

- Confirmar con el cliente las 4 discrepancias de rubro de baja confianza y el quiebre `S-971`–`S-973` antes de tocar `sector_id` en Supabase (no incluido en ningún SQL de esta actualización — son solo color/contorno/geometría/imagen).
- Resolver la numeración en disputa de `COSTURA` (`V-121`–`V-130`) y `APUESTAS`/`LIBRES` (`S-978`–`S-986`) contra el plano físico, para poder trazarles geometría y contorno reales (hoy quedan sin tinte de zona).

## Actualización 2026-12-03 — plano final (`MASTER PLAN 1 DIC`) y tabla `liberación de puestos`

El cliente indicó que `MASTER PLAN 1 DIC (2).pdf` ("PLANO EXCLUSIVO DE VENTAS", PROMMASA) es el plano definitivo de trabajo, y entregó `TABLA DE MERCADO 1028 - ULTIMO ACTUALIZADO 03-12 (LIBERACIÓN DE PUESTOS).xlsx` (exportada también como `.md`) como la fuente de datos más reciente.

A diferencia de `MARKETING Y VENTAS.pdf` (vectorial), este plano nuevo es una imagen rasterizada (0 texto/vectores extraíbles) — no se pudo instalar Tesseract OCR en esta máquina (requiere permisos de administrador), así que la lectura se hizo visualmente, bloque por bloque, con capturas en alta resolución. Dado el volumen (1028 puestos), se cubrió en profundidad la zona de alimentos y toda la franja de servicios/boutique (238 códigos verificados directamente), no los 1028 uno por uno.

**Esto resuelve, de dos formas independientes, el quiebre de servicios que había quedado pendiente de la actualización anterior**: tanto la lectura visual del plano nuevo como el diff de texto contra la tabla `03-12` coinciden exactamente en los nuevos límites de zona:

| Zona | Rango nuevo (plano + tabla 03-12) | Rango anterior en la base |
|---|---|---|
| BANCOS O CAJAS | `S-939`–`S-948` | `S-945`–`S-954` |
| TELEFONIA | `S-949`–`S-955` | `S-955`–`S-964` |
| FARMACIA | `S-956`–`S-965` | `S-965`–`S-972` |
| TIENDA DE CONVENIENCIA | `S-966`–`S-970` | `S-973`–`S-977` |
| APUESTAS | `S-971`–`S-973` | `S-978`–`S-982` |
| T. TECNOLOGIA | `S-974`–`S-977` | (no existía en este tramo; antes en `S-942`–`S-944`) |

El rubro **"LIBRES"** (antes en `S-983`–`S-986`) no aparece en ningún punto revisado del plano ni de la tabla nueva — desaparece de esta franja.

**`A-491` (LIMONES) está completo en este plano nuevo** — el hueco que tenía `MARKETING Y VENTAS.pdf` ahí era un error de tipeo específico de *ese* PDF (el arquitecto repitió "A-497" dos veces en vez de escribir "A-491" una vez), no un problema de la base.

**El rubro "MALETA" desaparece por completo de la tabla nueva** (0 ocurrencias): el plano nuevo imprime "COSTURA" sobre `V-211`–`V-220`, el rango que la base tenía como MALETA. `V-121`–`V-130` (COSTURA en la base actual) sigue sin trazarse en ningún plano visto hasta ahora — pendiente real, no se inventó su ubicación.

**Diff completo de la tabla `03-12` contra `puestos-extraidos.csv`** (snapshot del 28-11): 1028 códigos en ambas, sin altas ni bajas, sin cambios de precio.

- **85 cambios de rubro** — incluye la reconciliación de `A-701`–`710`/`A-791`–`800` que ya se había aplicado en producción el 2026-11-26 (el CSV de referencia local nunca se actualizó con ese cambio, así que reaparece aquí; volver a aplicarlo es inofensivo), todo el reordenamiento de la franja de servicios de la tabla de arriba, y `V-211`–`220` MALETA → COSTURA.
- **78 cambios de estado**: 34 pasan a VENDIDO (con comprador, tomado de NOMBRES/APELLIDOS/REFERENCIA de la fuente) y 44 pasan a DISPONIBLE (se limpia ocupante).

### Archivos

- `../../trabajo JOHANA mejorado/TABLA_DE_MERCADO_1028_ultimo_actualizado_03-12_liberacion_de_puestos.md`: fuente de esta actualización.
- `../../supabase/imports/20261203_sync_tabla_1028_liberacion_puestos.sql`: el `UPDATE` para los 146 puestos afectados (85 rubro + 78 estado, con solape), mismo bloque `do $$ ... end $$` con guarda de **omitir `separado`/`bloqueado`** y chequeo de conteo final 1028. **Ya ejecutado por el usuario el 2026-12-04** en `lhxcreidqswmbkhsebly` ("Success. No rows returned" — confirma que el conteo final dio 1028 exacto, si no el bloque habría abortado con excepción).

`../../docs/mercado/puestos-extraidos.csv` regenerado desde la tabla `03-12` (673 vendido / 355 disponible); verificado con un diff de ida y vuelta contra la fuente que da 0 diferencias. Es la nueva base para el próximo diff.

### Pendiente

- Ninguno de esta actualización. Quedan los pendientes de más arriba: ubicación real de `V-121`–`130` (COSTURA) y del tramo `S-978`–`986` (antes APUESTAS/LIBRES).
- Las 4 discrepancias de baja confianza de la actualización anterior (`A-461`, `S-945`, `S-948`, `S-965` contra `MARKETING Y VENTAS.pdf`) quedan superadas por este hallazgo: la franja de servicios completa se reordenó, confirmado contra el plano definitivo — no hace falta seguir investigando esos 4 puntualmente.
- Seguir sin resolver: ubicación real de `V-121`–`130` (COSTURA) y de `APUESTAS`/`LIBRES` tal como estaban en `S-978`–`986` (ninguno de los dos aparece trazado en el plano definitivo todavía).

## Actualización 2026-12-05 — mínimas modificaciones del master plan sobre el plano existente (no se reemplaza el plano)

Decisión del cliente: **no** reemplazar todo el plano por `MASTER PLAN 1 DIC` (ese PDF es una imagen rasterizada sin texto/vectores; reubicar los 1028 puestos a su espacio de coordenadas no se puede hacer con precisión sin el archivo CAD ni OCR — se verificó: una transformación afín da ~100 pt de error ≈ 3-4 puestos fuera de lugar, y la segmentación por color falla en los bloques pálidos). Como las modificaciones del master plan son pocas y las posiciones físicas no cambian, se mantiene el plano que ya teníamos y solo se aplican esos cambios puntuales.

**Zonas de color (contorno)** — `../../supabase/imports/20261204_recontorno_servicios_reordenados.sql`: recalcula el contorno de los 19 sectores afectados por el reordenamiento de servicios (`S-939`–`977`), `COSTURA` (absorbió `MALETA`, que se vacía) y `GRANOS VERDES`/`CHOCLO`. Mantiene la geometría del plano existente; solo reasigna estas zonas. **Ya ejecutado por el usuario el 2026-12-05** en `lhxcreidqswmbkhsebly`.

**Etiquetas de la imagen de fondo** — `../../public/promarsa/plano-fondo-2026.webp` retocada con PIL (Arial Bold Italic, calibrado al tamaño del texto existente) para calzar con el master plan. Al comparar el fondo (render de `MARKETING Y VENTAS.pdf`) contra el master plan, los encabezados del grid (incl. `GRANOS VERDES`, `CHOCLO`, `COSTURA`) **ya coincidían** — el `MALETA` solo existía en la base, no en los planos. Los únicos retoques necesarios fueron en las dos franjas de servicios:
- Franja superior: `LIBRES` → `T. TECNOLOGIA` (sobre `S-974`–`977`).
- Franja inferior: `VARIOS` → `ARTICULOS PARA MASCOTAS` (sobre `S-911`–`912`).
- Franja inferior: se borró el `T. TECNOLOGIA` sobrante del extremo derecho (sin celdas; `T. TECNOLOGIA` ahora vive en la franja superior).

Todo verificado visualmente con recortes en alta resolución antes de reemplazar el asset. No se tocó geometría, código ni otros rótulos.

### Pendiente

- Commit + deploy (Vercel) para que el fondo retocado salga en vivo.

## Actualización 2026-12-05 (tarde) — el plano pasa a dibujarse desde el CAD `5dic master plan.dwg`

Decisión del cliente: el dibujo sale del DWG del 5-DIC y los textos, del `MASTER PLAN 1 DIC`. No hay PDF ploteado, así que el fondo se renderizó directamente desde el CAD.

**Conversión.** El DWG (AutoCAD 2018, AC1032) se convirtió a DXF con LibreDWG 0.15 (`dwg2dxf`, binario oficial win64 verificado por SHA256) y se renderizó con `ezdxf` (backend PyMuPDF). Scripts en `../../scripts/archivo/dwg-5dic/`.

**Contenido del DWG frente al plano anterior.** Es el mismo dibujo que `MARKETING Y VENTAS.pdf`, actualizado: los mismos 1008 códigos de puesto, en las mismas posiciones. La transformación DWG→mapa, ajustada sobre 955 etiquetas «A-»/«V-»/… contra el PDF anterior, tiene error 0,0 (máx. 0,29 pt): `x = 10.896·X − 54715.675`, `y = −10.896·Y + 89028.397`. Tampoco están dibujados en el DWG: `V-121`–`130` (COSTURA) ni `S-978`–`986`. Conservan su rectángulo anterior.

**Arreglos de render.** Son necesarios para que el resultado se parezca al ploteo de AutoCAD:
- Se respeta el orden de dibujo del CAD (`draw_layout` con filtro, no `draw_entities`). Así los rellenos no tapan los códigos y el fondo sale blanco.
- 169 sombreados con estilo «outer» cuyas celdas no tienen la marca de borde externo (AutoCAD las rellena; ezdxf las omitía, por ejemplo `A-851`–`858` y `S-911`–`916`) se pasan a estilo normal.
- Los 52 rótulos de rubro (MTEXT con formato inline `\fArial|b1|i1`) se pasan a un estilo `HDR_BI` (arialbi.ttf). Sin esto, ezdxf los dibujaba sin cursiva y con las palabras pegadas.

**Textos según el master plan 1-DIC**, aplicados en el DXF antes de renderizar: `LIBRES` → `T. TECNOLOGIA` (franja superior), `VARIOS` → `ARTICULOS PARA MASCOTAS` (franja inferior) y se borra el `T. TECNOLOGIA` sobrante del extremo inferior derecho. El resto de rótulos del DWG ya coincidía. Los colores son los del DWG; por ejemplo, `S-971`–`973` (APUESTAS) se ve amarillo, como en el CAD.

**A-491 / A-497.** El CAD repite la etiqueta «A-497» donde va `A-491` (el master plan 1-DIC sí trae `A-491`). En el render se corrige la etiqueta. En `../../src/data/plano-geometria.json` había quedado heredado el error: `A-497` estaba en la celda de `A-491` (y=419,2) y `A-491` fuera del grid (y=326,5, sobre la franja de servicios). Se corrige: `A-491` → (1469,9; 419,2) y `A-497` → (1469,9; 517,3), a la izquierda de `A-498`.

### Archivos
- `../../public/promarsa/plano-fondo-2026.webp`: render del DWG en 3370×1871 (render 3x, ajuste afín exacto al espacio del mapa, LANCZOS). Verificado con la superposición de la geometría: cada celda cae sobre su puesto.
- `../../public/promarsa/plano-original.pdf` (enlace «Plano original ↗»): PDF vectorial del render del DWG, con los textos del 1-DIC.
- `../../src/data/plano-geometria.json`: `source` actualizado y corrección `A-491`/`A-497`. Las demás posiciones no cambian.
- No hay SQL nuevo: ni códigos, ni estados, ni rubros cambian. Si se quiere, se puede recalcular el contorno de `LIMONES` para que `A-491` entre en él.

### COSTURA: se quitan del mapa las posiciones provisionales de `V-121`–`130`

En el plano DWG del 5-DIC, `COSTURA` ocupa solo `V-211`–`220`; su contorno de color ya estaba ahí (`20261204`). `V-121`–`130`, también COSTURA y disponibles en la base, no existen en el DWG ni en el master plan. Sus rectángulos eran posiciones heredadas e inventadas, encima del edificio administrativo y solapadas con `V-119`/`V-120`. Se borran de `../../src/data/plano-geometria.json`: el mapa ya no los dibuja y avisa «10 puestos pendientes de ubicar». Siguen en la base, y al buscarlos se abre su ficha. Se volverán a dibujar cuando el cliente indique su ubicación física. (`S-978`–`986` están en la misma situación: hoy flotan sobre el plano, por encima de la franja superior de servicios.)

### APUESTAS/LIBRES: se quitan del mapa las posiciones provisionales de `S-978`–`986`

Mismo caso que `V-121`–`130`. No existen en el DWG del 5-DIC ni en el master plan; APUESTAS ocupa `S-971`–`973` y LIBRES desaparece de la franja. Sus rectángulos flotaban fuera del plano, por encima de la franja superior de servicios. Se borran de `plano-geometria.json`, a pedido del cliente: el mapa avisa «19 puestos pendientes de ubicar» y los puestos siguen en la base.

## Actualización 2026-12-05 — tabla `actualizado 05-12`

Fuente: `../../trabajo JOHANA mejorado/TABLA_DE_MERCADO_1028_actualizado_05-12.md`. Diff campo por campo contra la tabla `03-12` (la última aplicada): 1028 códigos en ambas, sin altas/bajas ni cambios de rubro, área o precio. Los 19 `ELIMINADO` (V-121..130, S-978..986) son los mismos de antes.

8 cambios de estado:

- A disponible: A-15, A-17, A-19 (PESCADO), A-443 (GOLOSINAS), A-560 (CHIFA), A-564 (FRUTOS SECOS).
- A vendido: A-473 (P. SIERRA Y MENESTRA) → JEFFERSON BARZOLA BARZOLA; A-865 (VERDURAS) → MIGUEL ANGEL RODRIGUEZ BOHORQUEZ.

SQL: `../../supabase/imports/20261205_sync_tabla_1028_05_12.sql` (mismo bloque con guarda de `separado`/`bloqueado` y conteo final 1028). **Ya ejecutado por el usuario el 2026-12-07** en `lhxcreidqswmbkhsebly`: la consulta de verificación devolvió los 8 puestos con el estado y ocupante esperados. `puestos-extraidos.csv` actualizado: 669 vendido / 359 disponible (incluye los 19 eliminados).

**Corrección 2026-12-07:** el plano mostraba 670 ocupados en vez de 669. A-298 y A-300 seguían vendidos y A-702 disponible en la base, porque el sync del 03-12 se comparó contra `puestos-extraidos.csv` y no contra producción. Corregido con `../../supabase/imports/20261207_corrige_desfase_a298_a300_a702.sql` (ejecutado por el usuario el 2026-12-07). Verificado contra producción: 669 ocupados / 340 disponibles / 1009 en el plano, y 0 diferencias de estado con la tabla 05-12 en los 1028 puestos. **En los próximos syncs, comparar la tabla contra producción (`consultar_plano_publico`), no contra el CSV.**
