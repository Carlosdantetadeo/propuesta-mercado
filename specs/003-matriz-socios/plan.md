# Plan de implementación: Matriz de socios y compradores

**Spec**: [spec.md](spec.md) · **Modelo**: [data-model.md](data-model.md) · **Estado**: implementado

## Contexto técnico

| Aspecto | Valor |
|---|---|
| UI | Astro (`src/pages/gestion/matriz.astro`) + TS sin framework (`src/lib/matriz/app.ts`) |
| Lógica pura | `calculo.ts` (montos, cuota, cronograma, alertas, etapas, dos titulares), `pagos.ts` (estado de cuenta), `reportes.ts` (CSV) |
| Acceso a datos | `repo.ts`: `SupabaseRepo` (tablas con RLS + RPC) y `DemoRepo` (memoria) |
| Seguridad | `mi_gestion()`; lectura/escritura `matriz_lector()` / `matriz_editor()` = superadmin con 2FA (TOTP, `aal2`) |
| Pruebas | `tests/unit/matriz.test.ts`, `tests/db/matriz.test.mjs` (PGlite) |

## Constitution Check

| Principio | Cumple | Nota |
|---|---|---|
| I. Fuente única | Sí | Excel solo como origen de importación y exportación CSV |
| II. Calcular | Sí | coeficiente por área, cuota del simulador, fecha 2.º pago desde la cita |
| III. Documentos completos | Sí | `alertas()` en la ficha; `faltantes()` en 004 |
| IV. Rastro | Sí | auditoría, pagos anulables, copia al eliminar |
| V. Mínimo privilegio | Sí | un superadmin con 2FA; comerciales sin acceso |
| VI. Concurrencia | Sí | `update … where version = X`; locales con versión |

## Estructura

```
src/pages/gestion/matriz.astro      # lista, filtros, ficha (drawer), pagos, historial, reportes, parámetros
src/lib/matriz/
  calculo.ts   # Socio, resumen(), cronograma(), alertas(), etapa(), segundoTitular(), pctInicial()
  pagos.ts     # conceptos(), estadoCuenta()
  reportes.ts  # reporteMatriz/Resumen/Cobranza/Cronograma/Firmas/Locales/Pagos, fechaPago3Meses()
  repo.ts      # SupabaseRepo / DemoRepo
  app.ts       # UI
src/lib/gestion/acceso.ts           # accesoGestion(), pedir2FA()
supabase/migrations/202612180001, 202612190001, 202612200001, 202612210001, 202612210004
scripts/archivo/prepare-matriz-socios.py, prepare-compradores.py   # importación desde Excel (salida en supabase/privado/)
```

## Contratos

| Operación | Mecanismo |
|---|---|
| Leer matriz | `select` en vista `matriz_socios` (RLS: superadmin 2FA) |
| Guardar ficha | `update socios … eq(version)`; `insert` para nuevos |
| Locales | `rpc matriz_asignar_locales(p_socio, p_version, p_locales)` — atómico |
| Firmas desde la ficha | `upsert socio_firmas` |
| Pagos | `insert` / `update` (solo anular) en `socio_pagos`; trigger `socio_pagos_proteger` |
| Eliminar | `rpc matriz_eliminar_socio(p_socio, p_version, p_motivo, p_confirmacion)` |
| Historial | `select matriz_auditoria`, `socios_eliminados` |
| Cálculo en BD | `cuota_simulador()`, `cronograma_simulador()` (iguales a `calculo.ts`) |

## Fórmulas clave

- `precio_final = Σ precio locales − descuento`
- `monto_financiar = precio_final − pago_anticipado − contrato_10 − pago_3_meses`
- Cuota: sistema francés con tasa mensual `(1+TEA)^(1/12) − 1` + desgravamen (sobre el monto) + portes.
- % inicial: socios 10% + 10%; compradores 20% + 20%; contado 40% + pago final.
- Fecha 2.º pago: `diaLima(cita) + 3 meses`.

## Operación

- Las migraciones se aplican **a mano** en el SQL Editor de Supabase, **antes** del deploy.
- Vercel despliega solo desde `main`.
