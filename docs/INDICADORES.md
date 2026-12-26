# Indicadores del agente de voz

Aprobados el 2026-12-24 (los 8, opción A de voz, servidor en `/api/agent`). Implementados en `src/lib/agente/herramientas.ts`. El agente de voz (PWA `/agente`) responde **solo** con estos indicadores.

## Una sola fuente de verdad

El agente **no tiene cálculos propios**. Usa las mismas funciones que el tablero de ctadeo (`/admin/indicadores`):
`src/lib/indicadores/calculo.ts` y los reportes de la matriz (`src/lib/matriz/reportes.ts`), sobre los mismos datos
(`indicadores_datos()`, `ocupacion_diaria`, `indicadores_liberaciones()`). Si el tablero dice 62,4 %, el agente dice
62,4 %. Los datos se leen **con la sesión de quien pregunta**: solo pueden usar el agente las cuentas que hoy ven el
tablero de indicadores (`ver_indicadores`).

**Sin datos personales:** el agente da cifras totales. Nunca nombres, DNI, teléfonos ni montos de una persona.

**Toda respuesta dice:** el periodo, los filtros y la hora de la última carga desde las hojas de Drive
(función `carga_ultima()`, migración `202612240003_carga_ultima.sql`, sin datos personales).

## Indicadores (herramientas del agente)

| # | Herramienta | Qué responde | Fórmula (función existente) | Filtros | Ejemplo de pregunta → respuesta |
|---|---|---|---|---|---|
| 1 | `ocupacion` | Puestos ocupados, disponibles y bloqueados hoy, y % de ocupación | `contar(puestos)`, `ocupacion()` = ocupados / total | — (todo el mercado; por rubro, ver 2) | "¿Cuántos puestos están ocupados?" → "Hoy hay 642 ocupados de 1.009 (63,6 %), 341 disponibles y 26 bloqueados." |
| 2 | `ocupacion_por_rubro` | Ocupación de un rubro o los rubros con más / menos ocupación | `porRubro(puestos)` | rubro (opcional) | "¿Cómo va el rubro frutas?" → "Frutas: 88 de 120 puestos ocupados (73,3 %)." |
| 3 | `variacion_ocupacion` | Cuánto cambió la ocupación en un periodo y cuántos puestos se liberaron | `serie()` + `variacion()`; liberaciones de `indicadores_liberaciones()` | semana / mes / desde una fecha | "¿Cuánto subió la ocupación este mes?" → "Del 1 al 24 de diciembre pasó de 60,1 % a 63,6 % (+35 ocupados); se liberaron 114 puestos." |
| 4 | `ventas` | Socios y compradores, locales asignados, valor pactado, inventario por vender | `ventas()` + reporte "Resumen por categoría" | categoría A / B / C / compradores | "¿Cuánto llevamos vendido?" → "Valor pactado: USD 11,2 millones en 195 personas y 520 locales." |
| 5 | `firmas` | Contratos firmados, Anexo I firmado, por firmar, citas de los próximos 7 días y citas pasadas sin firma | `firmas()` | categoría | "¿Cuántos firmaron contrato?" → "65 de 195 (33 %). Hay 12 citas esta semana y 4 citas pasadas sin firma." |
| 6 | `cobranza` | Cobrado, saldo por cobrar, avance %, cobrado este mes, atrasos (cuotas, 2.º pago, pago a la firma) | `cobranza()` + reporte "Cobranza" | categoría | "¿Cuánto falta cobrar?" → "Saldo por cobrar: USD 9,8 millones; avance 12 %. Este mes se cobraron USD 48.300." |
| 7 | `cobrado_por_mes` | Pagos registrados por mes | `cobradoPorMes()` | últimos N meses (máx. 12) | "¿Cuánto se cobró en noviembre?" → "En noviembre se registraron 14 pagos por USD 152.400." |
| 8 | `cuotas_esperadas` | Cuotas que se esperan cobrar por mes | reporte "Cronograma" de la matriz | próximos N meses con cuotas | "¿Cuánto entra en cuotas en marzo de 2028?" → "Se esperan USD 210.500 de 168 personas." |

Las cifras de los ejemplos son ilustrativas; las reales salen siempre de las funciones.

## Reglas del agente

- Elige una de estas 8 herramientas con parámetros validados. **No escribe ni ejecuta SQL** y no modifica datos.
- Si la pregunta es ambigua, hace **una** pregunta corta ("¿De socios o de compradores?").
- Si no hay datos o la pregunta no corresponde a un indicador, lo dice. Nunca estima.
- Distingue el dato ("63,6 % ocupado") de su lectura ("subió respecto al mes pasado").
- La voz lee un resumen de una o dos frases; las cifras completas van en pantalla.

## Decisiones

1. Los 8 indicadores alcanzan para empezar.
2. Usan el agente las mismas cuentas que ven el tablero de ctadeo (`ver_indicadores`).
3. Solo cifras totales, sin nombres.

Puesta en marcha: `docs/AGENTE.md`.
