# Especificación: Firmas

**Carpeta**: `specs/005-firmas` · **Estado**: Implementado (18–21 dic 2026) · **Ruta**: `/gestion/firmas`

## Resumen

Bandeja del equipo comercial para llevar a cada persona desde el envío del Anexo I hasta la
firma del contrato: etapas, agenda de citas y escaneos opcionales de lo firmado.

Etapas: **Falta enviar Anexo I → Anexo I enviado → Anexo I firmado → Cita programada → Contrato firmado**.

## Escenarios de usuario y pruebas

### Historia 1 — Avanzar el proceso (P1)
1. **Dado** un comercial, **cuando** marca "Anexo I enviado", "Marcar como firmado" (Anexo I o
   contrato) o programa la cita (fecha/hora Lima + nota), **entonces** la persona cambia de etapa.
2. **Dado** que otra sesión cambió a la misma persona, **entonces** se rechaza y se recarga (control por `actualizado_en`).

### Historia 2 — Escaneos opcionales (P2)
1. **Dado** un archivo escaneado, **cuando** se sube, **entonces** se guarda en el bucket privado
   `firmas` y también marca el paso como firmado.
2. **Dado** un escaneo equivocado, **entonces** solo el superadmin lo anula con motivo (no se borra).

### Historia 3 — Agenda (P2)
Lista de citas por día en hora de Lima, con la persona y sus locales.

### Casos borde
- Desmarcar un paso ya firmado: solo superadmin.
- Escaneo no es obligatorio desde 2026-12-21 (antes sí): agilidad pedida por la usuaria.

## Requisitos

- **FR-001**: Acceso para superadmin y comerciales (`firmas_equipo()`); teléfono enmascarado.
- **FR-002**: Cambios por `firma_actualizar(p_socio, p_cambios, p_actualizado_en)` con control de concurrencia.
- **FR-003**: Escaneos por `firma_registrar_escaneo`; anulación por `firma_anular_escaneo` (motivo ≥ 5).
- **FR-004**: Toda acción queda en `matriz_auditoria` con actor.
- **FR-005**: La cita alimenta la fecha del 2.º pago (cita + 3 meses) en 003 y 004.

## Criterios de éxito

- **SC-001**: Marcar un paso toma un clic.
- **SC-002**: En todo momento se sabe cuántas personas hay en cada etapa (también en el reporte de firmas de 003).

## Plan (resumen)

- `src/pages/gestion/firmas.astro`, `src/lib/firmas/app.ts`, `src/lib/firmas/repo.ts`.
- Migraciones `202612180003_firmas.sql`, `202612210002_firmas_escaneo_opcional.sql`,
  `202612210004_dos_titulares.sql` (la bandeja muestra a los dos titulares).
- RPC: `firmas_bandeja()`, `firma_actualizar()`, `firma_registrar_escaneo()`,
  `firma_anular_escaneo()`, `socio_existe()`.

## Brechas

- La prueba de BD "marcar firmado exige escaneo" refleja la regla anterior y no carga la
  migración `202612210002`; hay que actualizarla.
- Sin recordatorios automáticos de citas (WhatsApp/correo).
