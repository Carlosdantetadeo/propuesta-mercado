# Especificación: Matriz de socios y compradores (+ pagos y reportes)

**Carpeta**: `specs/003-matriz-socios` · **Estado**: Implementado (18–21 dic 2026) · **Ruta**: `/gestion/matriz`

## Resumen

Reemplaza el Excel "ANEXO I SOCIO A, B Y C OFICIAL" y el de compradores por una matriz única
en Supabase: datos personales, locales asignados, condiciones de pago, cálculo de cuotas,
seguimiento de firma, registro de pagos y reportes. Solo una persona (el superadministrador,
con 2FA) la modifica; de ella salen todos los documentos (004) y el seguimiento de firmas (005).

## Escenarios de usuario y pruebas

### Historia 1 — Buscar y revisar a una persona (P1)
1. **Dado** el superadmin con 2FA, **cuando** busca por nombre, DNI (de cualquiera de los dos
   titulares), N° de orden (`48`, `2-C`) o puesto, **entonces** ve la fila con categoría,
   titulares, locales, precio final, cuota y etapa.
2. **Dado** el filtro por categoría (A, B, C, Comprador), etapa o "solo con pendientes",
   **entonces** la lista y los reportes respetan el filtro.

### Historia 2 — Editar la ficha (P1)
1. **Dado** una ficha abierta, **cuando** cambia datos y guarda, **entonces** se guarda con
   control de versión; si otra sesión la cambió antes, se avisa y se recarga.
2. **Dado** estado civil casado/a, **entonces** se piden nombre y DNI del cónyuge (firma el contrato).
3. **Dado** que son dos personas que compran juntas, **entonces** se carga el **segundo titular**
   (si no son esposos) o se marca **"el cónyuge también es titular"** (si son esposos).
4. **Dado** un local, **entonces** debe existir en el inventario (001) y no pertenecer a otra
   persona; el coeficiente sale del área del puesto.
5. **Dado** cualquier dato faltante, **entonces** la ficha lista qué falta antes de generar documentos.

### Historia 3 — Condiciones y cuotas (P1)
1. **Dado** un socio A/B/C, **entonces** paga 10% a la firma + 10% en máx. 3 meses; un comprador 20% + 20%.
2. **Dado** forma de pago CONTADO, **entonces** no hay cuotas: 40% a la firma y pago final.
3. **Dado** monto a financiar, N° de cuotas y fecha de inicio, **entonces** la cuota y el
   cronograma salen con la fórmula del simulador (francés, TEA, desgravamen mensual, portes).
4. **Dado** una cita de firma, **entonces** la "fecha pago 3 meses" = día de la cita (hora de Lima) + 3 meses.

### Historia 4 — Registrar pagos (P1)
1. **Dado** el superadmin, **cuando** registra un pago (fecha, concepto, monto, medio,
   N° de operación), **entonces** se suma al estado de cuenta (pagado, saldo, cuotas atrasadas).
2. **Dado** un pago erróneo, **entonces** no se edita ni borra: se **anula con motivo** (≥ 5 caracteres).
3. **Dado** un monto mayor al sugerido, **entonces** se pide confirmación.

### Historia 5 — Altas y bajas (P2)
1. Las altas nuevas son **compradores** (numeración propia `n-C`).
2. Eliminar exige motivo + escribir el N° de orden; queda copia completa (con pagos) en `socios_eliminados`.

### Historia 6 — Reportes (P2)
Descarga CSV (Excel) de: matriz completa, resumen por categoría, cobranza, cuotas por mes,
firmas, locales vendidos, pagos.

### Historia 7 — Parámetros (P3)
El superadmin edita TEA, desgravamen, portes, cuentas bancarias, datos del vendedor y
firmantes; y el coeficiente por área.

### Casos borde
- Superadmin sin 2FA en la sesión → no puede leer ni editar la matriz (se le pide el código).
- Un comercial (no superadmin) → no entra a la matriz.
- Monto a financiar negativo → alerta y documentos bloqueados.
- Cónyuge y segundo titular a la vez → no permitido (uno solo como segundo firmante).
- Excel con dos personas en una celda → la importación separa titular 1 y 2.

## Requisitos

- **FR-001**: Lectura y escritura de la matriz solo `superadmin` con 2FA (`matriz_lector/editor()`).
- **FR-002**: N° de orden único por grupo (socios / compradores).
- **FR-003**: Un puesto pertenece como máximo a una persona y debe existir en `puestos`.
- **FR-004**: Montos derivados calculados en la vista `matriz_socios` y en `calculo.ts` (deben coincidir).
- **FR-005**: Fecha del 2.º pago = cita + 3 meses (America/Lima); sin cita, no hay fecha.
- **FR-006**: Toda modificación queda en `matriz_auditoria` con actor; nadie puede editarla.
- **FR-007**: Pagos inmutables; anulación única y con motivo; quien registra lo pone la base.
- **FR-008**: Hasta dos titulares por registro, cada uno con su DNI.
- **FR-009**: Reportes respetan el filtro activo.
- **FR-010**: Validaciones: DNI 8 dígitos o carné 9–12 caracteres; estado civil de la lista.

## Entidades clave

Ver [data-model.md](data-model.md): Socio, Local, Firmas, Pago, Parámetros, Coeficiente por
área, Socio eliminado, Auditoría.

## Criterios de éxito

- **SC-001**: La cuota y el cronograma coinciden con el simulador Excel y con el contrato (probado).
- **SC-002**: Ningún dato se pierde sin rastro (auditoría + copias + anulaciones).
- **SC-003**: Con la matriz completa, los documentos de una persona salen sin escribir nada a mano.

## Riesgos y brechas

- Locales de la matriz aún por conciliar con el inventario (pendiente de la usuaria).
- Estado del puesto (001) no se actualiza al asignarlo a un socio.
- Sexo del 2.º titular no se guarda (se deduce o se usa "señor(a)").
- Personas con datos faltantes (DNI, cónyuge, 2.º DNI) bloquean sus documentos hasta completarse.
- Un solo superadmin: si no está disponible, nadie corrige la matriz.

## Supuestos

- Origen: 183 socios (Excel oficial) + 12 compradores (Excel de compradores), importados el
  18–20 dic 2026 con `scripts/archivo/prepare-matriz-socios.py` y `scripts/archivo/prepare-compradores.py`.
