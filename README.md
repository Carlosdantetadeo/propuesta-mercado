# PROMASA · Mercado Mayorista — aplicación de gestión

Aplicación web (Astro 4 + Supabase, publicada en Vercel) para la venta y gestión de los puestos del mercado.

| Ruta | Qué es | Quién entra |
|---|---|---|
| `/plano` | Plano interactivo de puestos | Público |
| `/recursos` | Documentos comerciales para asesores | Público / asesores |
| `/admin/puestos` | Estado de cada puesto | Administradores |
| `/admin/indicadores`, `/admin/tablas` | Tablero de indicadores y tablas de mercado | `ver_indicadores` / `subir_tablas` |
| `/gestion/matriz`, `/gestion/documentos`, `/gestion/firmas` | Matriz de socios, documentos y firmas | Superadmin con 2FA / comerciales |
| `/agente`, `/agente/uso` | Agente de voz (PWA) y su registro de uso | `usar_agente` o `ver_indicadores` / solo `ver_indicadores` |

**Flujo de datos:** hojas de Excel en Drive (solo lectura) → carga a la matriz en Supabase (`scripts/carga-*.ts`,
cuenta `carga_hoja`) → indicadores y agente del gerente.

## Desarrollo

```bash
npm install
npm run dev        # sin variables de Supabase arranca en modo demostración (datos ficticios)
npm test           # tipos + pruebas unitarias + pruebas de base de datos (PGlite)
npm run build
```

Variables: ver `.env.example`. Nunca subir `.env`, `reports/` ni `supabase/privado/` (el repositorio no debe
contener datos de personas ni claves).

## Documentación

- `docs/AGENTE.md` — agente de voz, registro y evals · `docs/INDICADORES.md` — tablero
- `docs/plano-promarsa.md` y `docs/mercado/` — plano e inventario · `specs/` — especificaciones por módulo
- `supabase/migrations/` — estructura y permisos de la base · `scripts/archivo/` — importaciones ya aplicadas
