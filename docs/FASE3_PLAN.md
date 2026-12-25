# Fase 3: carga real desde las hojas (plan para aprobación)

Plan del 2026-12-24. Parte del informe aprobado de la Fase 2 (`scripts/carga-prueba.ts`). **Nada de esto está
programado todavía.** Sin datos personales.

## 1. Qué hace la carga real

La misma lectura y comparación de la Fase 2. La diferencia es que **escribe** en la matriz las fichas válidas,
con la cuenta `carga_hoja` (no borra socios ni pagos y no toca el plano ni los parámetros).

Por cada ficha, **en una sola transacción** (si algo falla, esa ficha queda como estaba y las demás siguen):

1. actualiza `socios` (o la crea si es nueva) y `socio_firmas`;
2. si cambian los locales, reemplaza la lista de la ficha (un puesto que sale queda libre en la matriz);
3. agrega los pagos nuevos (nunca edita ni anula uno existente);
4. anota cada campo cambiado en `ingestion.sync_changes` (antes → después);
5. guarda el estado de la fila en `ingestion.sync_rows`: hash del contenido y **los valores que dejó la carga**.

El historial de la matriz muestra estos cambios como **"Carga desde hoja"** (migración 0005).

### Reglas de seguridad

| Regla | Cómo |
|---|---|
| Repetir la carga no duplica | Si el hash de la fila no cambió desde la última carga, no se toca. Los pagos se reconocen por concepto. |
| Fichas en revisión | No se escriben (hoy 14). Quedan en la lista de revisión hasta que se corrija la hoja. |
| Un dato inválido no borra uno bueno | Igual que en la Fase 2: se conserva lo de la matriz. |
| Cambios hechos a mano en la aplicación | **Conflicto**: si un campo de la matriz ya no es el que dejó la última carga (alguien lo editó), no se sobrescribe; queda en revisión con los dos valores. |
| Faltan fichas en la hoja | Se marcan "no está en la hoja", no se borran. **Si falta más del 10 % de golpe, la carga entera se detiene** y avisa. |
| Encabezado renombrado o pestaña cambiada | Se cancela toda la hoja (ya probado en la Fase 2). |
| Dos cargas a la vez | Imposible: una sola ejecución en curso por hoja (índice de la migración 0005). |
| Errores de red o de Google | Se reintenta con espera creciente (3 intentos); si sigue fallando, la ejecución queda "fallida" sin cambios a medias. |

## 2. Copia y reversa

- **Antes de cada carga real**, el programa guarda una copia de todo lo que puede tocar (socios, firmas, locales
  y pagos) en un archivo local fuera de git (`supabase/privado/copias/`). Si la copia falla, no se carga.
- **Revertir una carga**: `npx tsx scripts/carga-revertir.ts <ejecución>` devuelve cada campo a su valor anterior
  usando `sync_changes`. Los pagos agregados se **anulan con motivo** ("Reversa de la carga N"), porque un pago
  nunca se borra.
- La primera vez, además, conviene la copia completa de Supabase (`pg_dump`); te doy el comando si lo quieres.

## 3. Primera carga: de a pocos

1. Tú eliges **5 a 10 fichas** (por N° de orden) que conozcas bien.
2. Corro la carga solo para esas: `npx tsx scripts/carga-real.ts --solo 1,2,3`.
3. Las revisas en `/gestion/matriz` (datos, locales, firmas, pagos e historial).
4. Si están bien: la carga completa de las válidas (hoy 126 que cambian; las 55 sin cambios no se tocan).
5. Si algo está mal: se revierte esa carga y se corrige la regla.

## 4. Cambios en la aplicación

### 4.1 Revisión de la carga (nuevo, solo para quien ve la matriz)

Una pestaña **"Carga desde hoja"** en `/gestion/matriz`:

- última ejecución: hora, resultado y conteos;
- fichas en revisión y avisos, con el motivo y la fila de la hoja donde corregirlo;
- conflictos (campo editado en la aplicación y en la hoja), con los dos valores.

Los datos salen de una función de solo lectura (`carga_estado()`) que exige el permiso de lectura de la matriz
(con 2FA); el esquema `ingestion` sigue sin exponerse.

### 4.2 Campos que manda la hoja

En la ficha de la matriz, los campos que vienen de la hoja se muestran **bloqueados** con la nota "Se edita en
la hoja de Drive". Siguen editables: pagos, documentos, firmas escaneadas, cambio de titularidad, email y los
campos que la hoja no trae. El seguimiento de firmas sigue editable en `/gestion/firmas` (respuesta 2).

## 5. Cada cuánto corre (pregunta 1)

| Opción | Cómo | Ventajas | Contras |
|---|---|---|---|
| **A. Manual** | Tú me pides "corre la carga" o ejecutas un comando | Control total; para empezar | Depende de alguien |
| **B. GitHub Actions** (recomendada después de la primera semana) | Tarea programada en el repositorio, p. ej. cada 30 min de 7 a 21 h | Gratis (repo público), sin servidor | Las claves van como *secretos* de GitHub; el horario no es exacto (±10 min) |
| C. Vercel Cron | Función de Vercel | Mismo lugar que la web | El plan gratuito solo permite **una vez al día** |

## 6. Acceso a las hojas (pregunta 3)

Hoy el programa descarga las hojas por su **enlace público**: cualquiera con el enlace ve los datos personales.
Lo recomendado:

1. crear una **cuenta de servicio de Google** (te guío paso a paso, gratis);
2. compartir las dos hojas con esa cuenta **solo como lectora**;
3. quitar el "cualquiera con el enlace".

## 7. Avisos

- Cada ejecución deja su resultado en la pestaña "Carga desde hoja".
- Si la carga falla **dos veces seguidas**, aviso por correo al responsable (pregunta 4). Las notificaciones de la
  PWA llegan con el Módulo B.

## 8. Preguntas

**Respondidas (2026-12-24):**
- **1. Frecuencia:** primero a pedido (A); después de una semana, GitHub Actions cada 30 min (B).
- **2. Módulo Firmas:** sigue editable. Si se cambia ahí un campo que también trae la hoja, la carga no lo
  sobrescribe y lo muestra como **conflicto**. En la ficha de la matriz se bloquean solo los campos de `socios`.

- **4. Avisos:** el correo está en `.env` (`AVISO_CORREO`), fuera del repositorio.
- **5. Primera carga:** las fichas las elige el agente, cubriendo los casos (locales, firma, cónyuge, pagos, comprador).
- **6. La hoja manda:** la matriz deja de ser el centro de trabajo y solo se llena con los datos de la hoja. Se
  confirman los cambios de la primera carga. **Las hojas de Drive nunca se modifican** (solo lectura).

**Pendiente (no bloquea):** 3. Acceso a las hojas con cuenta de servicio y sin enlace público (cambia solo cómo se
comparten las hojas, no su contenido).

**Siguiente paso:** con tus respuestas programo la Fase 3 (migración de `carga_estado()`, escritura, copia,
reversa y la pestaña de revisión), siempre probada primero en la base de pruebas local.
