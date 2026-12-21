# Especificación: Recursos comerciales

**Carpeta**: `specs/002-recursos-comerciales` · **Estado**: Implementado (oct 2026) · **Rutas**: `/recursos`, `/recursos/asesores`

## Resumen

Dos vitrinas de documentos comerciales: una **pública** para clientes (brochure, tarifario,
documentos del mercado) y una **privada** para el equipo de asesores (PDF internos en un
bucket privado de Supabase).

## Escenarios de usuario

### Historia 1 — Cliente descarga documentos (P1)
1. **Dado** un visitante, **cuando** abre `/recursos`, **entonces** ve tarjetas por grupo y tipo
   con "Abrir" y "Descargar".

### Historia 2 — Asesor accede a recursos internos (P1)
1. **Dado** un usuario sin sesión, **cuando** abre `/recursos/asesores`, **entonces** debe iniciar sesión.
2. **Dado** un perfil `asesor` o `admin`, **entonces** ve y descarga los PDF del bucket `recursos-asesores`.
3. **Dado** un `admin`, **entonces** además puede subir, reemplazar y eliminar archivos.

### Casos borde
- Archivo que no es PDF o mayor de 100 MB → rechazado por el bucket.
- Perfil `lector` o sin perfil → no ve los recursos.

## Requisitos

- **FR-001**: `/recursos` es estático y público (archivos en `public/`).
- **FR-002**: El bucket `recursos-asesores` es privado, solo PDF, ≤ 100 MB.
- **FR-003**: Lectura para `admin` y `asesor`; subir/actualizar/eliminar solo `admin` (políticas de storage).

## Plan (resumen)

- `src/pages/recursos.astro` (lista definida en el propio archivo), `src/pages/recursos/asesores.astro`
  (login Supabase + listado del bucket + subida para admin), estilos `src/styles/recursos-asesores.css`.
- Migración `202610210001_recursos_asesores.sql` (bucket + 4 políticas).

## Brechas

- Los recursos públicos se cambian editando código y redeployando (no hay panel).
- Usa el rol de Puestos (`mi_rol`), no el acceso de Gestión: un comercial de Gestión sin rol
  de Puestos no ve estos recursos.
