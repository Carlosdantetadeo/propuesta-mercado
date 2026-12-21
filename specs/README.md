# Spec Kit — App Mercado Mayorista Naranjal (PROMMASA)

Especificación **de lo que ya existe** (ingeniería inversa del código al 2026-12-21), en el
formato de [GitHub Spec Kit](https://github.com/github/spec-kit): constitución + una carpeta
por funcionalidad con `spec.md` (qué y para quién) y `plan.md` (cómo está hecho). Sirve para
analizar la app y como base para pedir cambios nuevos con `/speckit.specify`.

- Principios: [`.specify/memory/constitution.md`](../.specify/memory/constitution.md)
- Estado: todas las funcionalidades listadas están **implementadas y en producción** (Vercel).

## Mapa de la app

| # | Funcionalidad | Rutas | Quién la usa | Carpeta |
|---|---|---|---|---|
| 001 | Plano de puestos e inventario | `/`, `/plano`, `/admin/puestos` | Público, asesores, admin | [001-plano-puestos](001-plano-puestos/) |
| 002 | Recursos comerciales | `/recursos`, `/recursos/asesores` | Público, asesores | [002-recursos-comerciales](002-recursos-comerciales/) |
| 003 | Matriz de socios y compradores (+ pagos y reportes) | `/gestion/matriz` | Superadmin (edita), comerciales (no) | [003-matriz-socios](003-matriz-socios/) |
| 004 | Documentos (contrato, Anexo I, constancias, reglamento) | `/gestion/documentos` | Superadmin y comerciales | [004-documentos](004-documentos/) |
| 005 | Firmas (seguimiento hasta firmar el contrato) | `/gestion/firmas` | Superadmin y comerciales | [005-firmas](005-firmas/) |

`/gestion` es el portal que enlaza 003, 004 y 005.

## Arquitectura en una mirada

```
Navegador (Astro estático + TypeScript, Tailwind)
   │  supabase-js (clave anon) · sesión Supabase Auth · 2FA TOTP
   ▼
Supabase
   ├─ Postgres: tablas con RLS + funciones RPC security definer (reglas de negocio)
   ├─ Realtime: cambios de puestos/sectores en el plano
   └─ Storage privado: plantillas Word, escaneos de firmas, recursos de asesores
Vercel: build `astro build` → `dist/` (deploy automático desde main)
```

- Sin servidor propio: **toda regla de seguridad vive en Postgres** (RLS + RPC).
- Documentos: plantillas Word con `{campos}` (docxtemplater) → vista previa paginada
  (docx-preview) → imprimir / PDF. Word editable solo para superadmin.
- Modo **demostración** automático sin credenciales (datos ficticios en memoria).

## Dos sistemas de acceso (importante)

| Sistema | Campo | Valores | Para |
|---|---|---|---|
| Puestos | `perfiles.rol` → `mi_rol()` | `admin`, `asesor`, `lector` | 001, 002 |
| Gestión | `perfiles.acceso_gestion` → `mi_gestion()` | `superadmin` (solo con 2FA), `comercial` | 003, 004, 005 |

Un superadmin **sin 2FA en la sesión** opera como `comercial`.

## Línea de tiempo (migraciones)

| Fecha | Migración | Qué agregó |
|---|---|---|
| 2026-10-20 | base_comercial, sectores_bloqueos | Puestos, separaciones, auditoría, sectores, bloqueo |
| 2026-10-21 | recursos_asesores | Bucket privado de PDFs para asesores |
| 2026-10-22 | plano_publico | Inventario de solo lectura para anónimos |
| 2026-11-03 | acceso_comercial_abierto | Separar/liberar sin iniciar sesión |
| 2026-11-18 | ocupante_solo_admin | Datos del comprador del puesto solo admin |
| 2026-12-18 | matriz_socios, documentos, firmas | Matriz, documentos, módulo de firmas |
| 2026-12-19 | matriz_ajustes | Categoría comprador, eliminar socio, director firmante |
| 2026-12-20 | compradores | Numeración n-C, co-comprador, contado |
| 2026-12-21 | pagos, firmas_escaneo_opcional, constancia_accionista, dos_titulares | Pagos, firma sin escaneo, constancias en bloque, dos titulares |

## Análisis: riesgos y brechas detectadas

Ordenadas por impacto. Cada una está detallada en el `spec.md` correspondiente.

1. **Separar/liberar puestos sin iniciar sesión** (001, migración 2026-11-03): cualquiera con
   el enlace puede separar o liberar un puesto y no queda quién lo hizo. Decisión tomada a
   propósito, pero es el mayor riesgo de integridad del inventario.
2. **Dos inventarios de puestos sin conciliar** (001 ↔ 003): los locales de la matriz se
   validan contra `puestos`, pero el estado del puesto (vendido/separado) no se actualiza
   automáticamente al asignarlo a un socio. Pendiente "conciliar locales".
3. **Migraciones manuales**: se pegan en el SQL Editor; si no se aplican antes del deploy, la
   app falla (ya ocurrió el 2026-12-21). No hay verificación automática de versión de esquema.
4. **Plantillas fuera de git**: viven en `supabase/privado/plantillas` y en el bucket; si se
   regeneran hay que volver a subirlas a mano. Sin control de versión de plantillas.
5. **Datos incompletos que bloquean documentos**: socios con DNI faltante, cónyuge de casados
   sin datos, segundo titular sin DNI (p. ej. un socio de dos titulares sin el 2.º DNI).
6. **Pruebas de BD desactualizadas**: `tests/db/matriz.test.mjs` (35 pruebas, todas pasan)
   carga las migraciones solo **hasta `202612210001_pagos`**. Las de escaneo opcional,
   constancias de accionista y dos titulares no se prueban contra la base, y la prueba
   "marcar firmado exige escaneo" verifica una regla que ya cambió (hoy el escaneo es opcional).
7. **Sexo/trato de la persona** se deduce del estado civil (…A / …O); del 2.º titular no se
   guarda, por eso la constancia usa "señor(a)" cuando no puede deducirlo.
8. **Coeficiente 0.98% en contratos ya firmados** (antes de la corrección a 0.098%): pendiente
   legal de adenda, fuera de la app.

## Cómo usar este Spec Kit

- Para un cambio nuevo: crear `specs/006-<nombre>/spec.md` con la plantilla de Spec Kit
  (historias con prioridad, escenarios Dado/Cuando/Entonces, requisitos FR-xxx, criterios
  SC-xxx), luego `plan.md` con el "Constitution Check".
- Si se instala la CLI (`uvx --from git+https://github.com/github/spec-kit.git specify init --here`),
  conservar esta carpeta `specs/` y la constitución.
