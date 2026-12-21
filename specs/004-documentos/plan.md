# Plan de implementación: Documentos

**Spec**: [spec.md](spec.md) · **Estado**: implementado

## Contexto técnico

| Aspecto | Valor |
|---|---|
| Plantillas | Word oficiales → `scripts/crear-plantillas.py` → `{campos}` docxtemplater → bucket privado `plantillas` |
| Llenado | `docxtemplater` + `pizzip` en el navegador (`src/lib/documentos/generar.ts`) |
| Vista previa / PDF | `docx-preview` con paginación propia por marcas `lastRenderedPageBreak` |
| Constancia de accionista | HTML A4 propio (`constancias.ts`), sin Word |
| Datos | `datos.ts`: `faltantes()`, `datosPlantilla()` (montos, cronograma, fechas, dos titulares, director) |
| Pruebas | `tests/unit/documentos.test.ts` (llena las 4 plantillas reales si existen en `supabase/privado/plantillas`) |

## Constitution Check

| Principio | Cumple | Nota |
|---|---|---|
| I. Fuente única | Sí | documentos solo desde la matriz |
| III. Completos | Sí | `faltantes()` bloquea; prueba que no queden `{campos}` |
| IV. Rastro | Sí | `documento_datos` registra la consulta; `documento_registrar` / `constancias_accionista` la emisión |
| V. Privacidad | Sí | búsqueda enmascarada; plantillas y datos fuera de git |

## Estructura

```
src/pages/gestion/documentos.astro
src/lib/documentos/
  app.ts          # búsqueda, selección, director, tarjetas de documentos, vista previa
  datos.ts        # faltantes(), datosPlantilla(), fechas en letras, montos en letras
  generar.ts      # llenar + paginar + imprimir
  constancias.ts  # constancias de accionista en bloque
  repo.ts         # SupabaseDocsRepo / DemoDocsRepo
scripts/crear-plantillas.py, saltos-word.py, llenar-ejemplo.ts
public/brand/logo-constancia.png
```

## Contratos (RPC)

| Función | Quién | Qué hace |
|---|---|---|
| `documentos_buscar(p_q)` | superadmin, comercial | lista con DNI/teléfono enmascarados; busca por nombre, DNI, N°, puesto, 2.º titular |
| `documento_datos(p_socio)` | superadmin, comercial | ficha completa + parámetros; registra "consulta" |
| `documento_registrar(p_socio, p_documentos, p_formato, p_fecha_firma, p_director)` | ídem (word solo superadmin) | registra la emisión |
| `documentos_directores()` | ídem | socios N° 2–8 con cargo Director/Directora |
| `constancias_accionista(p_socios, p_fecha)` | ídem | datos de A/B/C elegidos (incl. 2.º titular) + registra cada uno |

## Campos de plantilla destacados

`comprador` (identificación con cónyuge o 2.º titular), `nombre`/`dni` (firma principal),
`hay_conyuge` + `conyuge_nombre`/`conyuge_dni` (segunda firma del contrato), `nombre_anexo`/`dni_anexo`
(Anexo I), `nombre_firma`/`dni_firma` (firmas de anexos, constancia, reglamento),
`suscrito`/`declaro_recibo`/`instruido`/`acepto` (reglamento singular/plural),
`director_*`, montos, `cuotas[]`, `fecha_pago_3_meses`, `locales[]`.
