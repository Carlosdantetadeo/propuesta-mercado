# Especificación: Plano de puestos e inventario

**Carpeta**: `specs/001-plano-puestos` · **Estado**: Implementado (oct–nov 2026) · **Rutas**: `/`, `/plano`, `/admin/puestos`

## Resumen

Plano interactivo del Mercado Mayorista Naranjal con cada puesto coloreado por estado y por
sector/rubro. Los clientes ven disponibilidad y precio; el equipo comercial separa y libera
puestos; el administrador vende, bloquea, asigna sectores y registra al ocupante.

## Escenarios de usuario y pruebas

### Historia 1 — Cliente consulta disponibilidad (Prioridad: P1)
Un visitante sin cuenta abre el plano, navega (zoom, arrastre, búsqueda por código) y ve qué
puestos están disponibles, su área y su precio.

**Prueba independiente**: abrir `/plano` sin sesión y encontrar un puesto por código.

1. **Dado** un visitante anónimo, **cuando** abre `/plano`, **entonces** ve todos los puestos
   con su estado y sector, sin datos de compradores, de quién separó ni del motivo de bloqueo.
2. **Dado** un puesto vendido, **cuando** lo toca, **entonces** se muestra como no disponible.

### Historia 2 — Asesor separa o libera un puesto (P1)
1. **Dado** un puesto disponible, **cuando** alguien lo separa, **entonces** pasa a
   "separado" para todos los navegadores abiertos (tiempo real).
2. **Dado** dos personas que separan el mismo puesto a la vez, **entonces** solo una lo
   consigue (control de versión + índice único de separación abierta).
3. **Dado** un puesto bloqueado, **cuando** alguien intenta separarlo, **entonces** se rechaza.

> Desde 2026-11-03 separar/liberar **no exige iniciar sesión** y no registra quién lo hizo
> (`separar_o_liberar_publico`). Ver "Riesgos".

### Historia 3 — Administrador gestiona el inventario (P1)
1. **Dado** un admin, **cuando** vende un puesto separado, **entonces** se exige motivo y queda
   auditoría con actor, estado anterior y nuevo.
2. **Dado** un admin, **cuando** bloquea o desbloquea, **entonces** el motivo es obligatorio.
3. **Dado** un admin, **cuando** sube un CSV `codigo,sector`, **entonces** la asignación masiva
   es atómica: si una fila falla, no cambia ninguna.
4. **Dado** un admin en `/admin/puestos`, **cuando** "ocupa" un puesto, **entonces** registra
   nombre, documento, teléfono y referencia del comprador, visibles solo para administradores.

### Historia 4 — Tablero de avance (P2)
Contadores de total, ocupados, separados, bloqueados y disponibles, con % de avance (los
bloqueados no cuentan en el denominador), filtros por sector y estado, y descarga CSV.

### Casos borde
- Lote de cambios con un puesto en versión vieja → se revierte el lote completo.
- Acción nula, ids duplicados o inexistentes → error claro.
- Sin credenciales configuradas → modo demostración con 30 puestos ficticios en memoria.
- Reconexión de realtime → resincroniza todo y aplica eventos por versión.

## Requisitos

- **FR-001**: El plano muestra todos los puestos con estado `disponible | separado | vendido | bloqueado`, sector, área y precio.
- **FR-002**: Lectura pública por `consultar_plano_publico()` (sin datos personales ni de auditoría).
- **FR-003**: Separar/liberar por RPC; vender, bloquear, desbloquear y asignar sector solo `admin`, con motivo.
- **FR-004**: Toda transición de estado queda en `auditoria` (actor, antes, después, motivo); solo admin la lee.
- **FR-005**: Cambios propagados en tiempo real (Postgres Changes) y aplicados por versión.
- **FR-006**: `ocupante` (datos del comprador) legible solo por admin (privilegio de columna revocado + `puestos_admin()`).
- **FR-007**: Asignación masiva de sectores por CSV, atómica.
- **FR-008**: Accesible (WCAG 2.1 AA revisado con Axe) y usable en 360–1440 px.

## Entidades clave

- **Puesto**: código único, estado, área, precio, geometría, sector, versión, ocupante (admin).
- **Sector**: nombre, rubro, color, contorno, ícono, orden.
- **Separación**: puesto, quién, cuándo, abierta/cerrada (una abierta por puesto).
- **Auditoría**: tabla, registro, actor, acción, antes/después, motivo.

## Criterios de éxito

- **SC-001**: Nunca dos separaciones abiertas del mismo puesto (garantizado por índice + versión; probado en `tests/db/rules.test.mjs`).
- **SC-002**: Un anónimo no obtiene ningún dato personal del inventario.
- **SC-003**: Los cambios se ven en otros navegadores sin recargar.

## Riesgos y brechas

- **R1 — Acceso comercial abierto**: cualquiera con el enlace puede separar o liberar, sin
  rastro de quién lo hizo. Mitigación posible: exigir sesión de asesor, o al menos registrar
  un nombre/teléfono y limitar la frecuencia.
- **R2 — Sin vínculo con la matriz (003)**: asignar un local a un socio no cambia el estado
  del puesto; vendido en la matriz puede seguir "disponible" en el plano.
- **R3 — Geometría/servicios**: hay contornos y servicios trazados de forma esquemática; falta
  validarlos con el plano oficial.

## Supuestos

- La fuente de códigos, áreas y precios fueron importaciones desde la "TABLA DE MERCADO"
  (`supabase/imports/`, scripts `prepare-market-*.py`).
