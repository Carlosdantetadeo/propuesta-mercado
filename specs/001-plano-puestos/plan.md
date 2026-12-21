# Plan de implementación: Plano de puestos e inventario

**Spec**: [spec.md](spec.md) · **Estado**: implementado

## Contexto técnico

| Aspecto | Valor |
|---|---|
| Lenguaje / framework | TypeScript, Astro 4 (páginas estáticas), Tailwind |
| Datos | Supabase Postgres (RLS + RPC security definer), Realtime |
| Render del plano | SVG/canvas propio con cámara (zoom/pan) — `src/lib/plano/camera.ts`, `market-map.ts` |
| Pruebas | `tests/unit/plano.test.ts`, `tests/db/rules.test.mjs` (PGlite), `tests/e2e/plano.spec.ts` (Playwright + Axe) |
| Despliegue | Vercel, `astro build` |

## Constitution Check

| Principio | Cumple | Nota |
|---|---|---|
| I. Fuente única | Sí | `public.puestos` es el inventario |
| IV. Rastro | **Parcial** | Separar/liberar público no guarda actor (excepción decidida el 2026-11-03) |
| V. Mínimo privilegio | Sí | `ocupante` solo admin; escrituras solo por RPC |
| VI. Concurrencia | Sí | versión por puesto, bloqueo de filas en orden estable |

## Estructura

```
src/pages/index.astro, plano.astro        # plano público
src/pages/admin/puestos.astro             # tablero admin (login, contadores, filtros, ocupar, CSV)
src/components/plano/MarketMap.astro, MapSurroundings.astro
src/lib/plano/
  types.ts      # Puesto, Sector, Rol, acciones(p, rol) y conteo()
  store.ts      # PlanoStore: estado en memoria + aplicación de eventos por versión
  provider.ts   # Provider: Supabase o demo; sincronización paginada + realtime
  market-map.ts # startMarketMap(): UI, búsqueda, acciones
  camera.ts     # zoom/pan
  csv.ts        # parseCSV, assignmentsCSV (codigo,sector)
src/data/plano-geometria.json, plano-demo.json, estacionamiento-*.json, promarsa.ts
supabase/migrations/2026102000{01,02}, 202610220001, 202611030001, 202611180001
supabase/imports/*.sql                    # cargas y conciliaciones del inventario real
scripts/prepare-market-*.py, map-market-plan.py, extract-plan.py, dwg-5dic/*
```

## Contratos (RPC)

| Función | Quién | Qué hace |
|---|---|---|
| `consultar_plano_publico()` | anon, auth | Sectores + puestos sin datos personales |
| `separar_o_liberar_publico(p_cambios, p_accion)` | anon, auth | separar / liberar, sin actor |
| `cambiar_estado_puestos(p_cambios, p_accion, p_motivo)` | auth (rol) | separar, liberar, vender, bloquear, desbloquear; lote atómico |
| `asignar_sectores(p_asignaciones, p_motivo)` | admin | asignación masiva |
| `contadores_sectores()` | auth | contadores con RLS |
| `puestos_admin()` | admin | filas con `ocupante` (vacío para no admin) |
| `mi_rol()` | auth | `admin`/`asesor`/`lector` |

`p_cambios`: `[{id, version}]`. Error si la versión no coincide (se recarga).
