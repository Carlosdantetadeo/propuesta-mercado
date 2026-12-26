# Agente de voz: cómo funciona y cómo ponerlo en marcha

## Qué es

- **Página `/agente`** (PWA): se instala en el celular ("Agregar a inicio" en iPhone, "Instalar aplicación" en Android).
  Mismo inicio de sesión de la aplicación; solo entran las cuentas del tablero de indicadores (`ver_indicadores`).
- Se pregunta **con la voz** (mantener pulsado el micrófono, o tocar para empezar y tocar para enviar; máximo 30 s) **o escribiendo**.
- Cada respuesta trae: **voz** (resumen corto), **texto**, **cifras** y **un gráfico**, más el periodo, los filtros y la hora de la última carga desde las hojas de Drive.

## Cadena completa

```text
Hojas de Drive (solo lectura) ──carga──► matriz (Supabase) ──► agente /api/agent ──► voz + gráfico en /agente
```

El agente **no lee el Excel**: responde con lo que ya está en la matriz. Solo lee; no modifica datos.

## Servidor `/api/agent` (función de Vercel)

1. Verifica la sesión de Supabase y el permiso `ver_indicadores` **en el servidor** (no en el prompt).
2. Límite de preguntas por usuario y minuto (`AGENT_MAX_QUESTIONS_PER_MINUTE`, 10 por defecto).
3. Audio → texto con **Groq** (`whisper-large-v3-turbo`, español). El audio no se guarda.
4. **Claude** elige UNA de las 8 herramientas (`docs/INDICADORES.md`) con parámetros estrictos, validados con Zod. No escribe SQL ni calcula cifras.
5. La herramienta calcula con **las mismas funciones del tablero de ctadeo**, con los datos que la sesión de quien pregunta puede ver.
6. **Google Text-to-Speech** (voz `es-US-Neural2-A`, cambiable con `GOOGLE_TTS_VOICE`) lee el resumen en MP3, con cifras en palabras. Si falla, el texto se entrega igual.

Código: `src/pages/api/agent.ts`, `src/lib/agente/` (herramientas, modelo, audio, servidor, gráfico, interfaz).
Pruebas: `tests/unit/agente.test.ts`.

## Claves (solo en Vercel y en `.env` local; nunca en el repositorio ni en el chat)

| Variable | De dónde sale |
|---|---|
| `AGENT_MODEL_API_KEY` | Consola de Claude (platform.claude.com) → API Keys. Uso por pregunta: centavos. |
| `GROQ_API_KEY` | console.groq.com → API Keys (tiene plan gratuito). |
| `GOOGLE_CREDENTIALS_JSON` | Contenido del JSON de la cuenta de servicio de Google Cloud (con Text-to-Speech y Google Sheets API activadas). La misma cuenta lee las hojas como Lector. En local se usa la ruta en `GOOGLE_APPLICATION_CREDENTIALS`. |

En Vercel: Project → Settings → Environment Variables → agregar cada una (entorno Production y Preview) → volver a desplegar.

Sin clave de Claude el agente funciona con reglas por palabras clave ("modo sin IA"); sin Groq no hay micrófono
(solo texto); sin credenciales de Google responde sin voz.

## Migración

`supabase/migrations/202612240003_carga_ultima.sql`: función `carga_ultima()` (hora de la última carga, sin datos personales).
