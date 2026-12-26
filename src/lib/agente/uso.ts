// Resumen del registro de preguntas del agente (pantalla "Uso del agente"). Funciones puras, probadas en
// tests/unit/agente.test.ts. Los datos llegan ya filtrados por la base (RLS: solo la cuenta de indicadores).
export type Consulta = {
  id: number; creado: string; pregunta: string; por_voz: boolean; resultado: 'herramienta' | 'texto' | 'error';
  herramienta: string | null; params: Record<string, unknown> | null; modo: 'ia' | 'sin_ia'; modelo: string | null;
  ms: number | null; costo_usd: number | null; valoracion: -1 | 1 | null; comentario: string | null;
};

export const NOMBRES: Record<string, string> = {
  ocupacion: 'Ocupación', ocupacion_por_rubro: 'Ocupación por rubro', variacion_ocupacion: 'Evolución de la ocupación',
  ventas: 'Ventas', firmas: 'Firmas', cobranza: 'Cobranza', cobrado_por_mes: 'Cobrado por mes', cuotas_esperadas: 'Cuotas esperadas',
};

const mediana = (xs: number[]) => {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b), m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/** Una pregunta "para revisar": el gerente marcó 👎, el agente no eligió indicador o falló. */
export const paraRevisar = (c: Consulta) => c.valoracion === -1 || c.resultado !== 'herramienta';

export function resumir(cs: Consulta[]) {
  const total = cs.length;
  const conIndicador = cs.filter(c => c.resultado === 'herramienta').length;
  const porIndicador = Object.entries(cs.reduce<Record<string, number>>((a, c) => {
    const k = c.resultado === 'herramienta' ? c.herramienta ?? '?' : c.resultado === 'error' ? 'Falló' : 'Sin indicador';
    a[k] = (a[k] ?? 0) + 1; return a;
  }, {})).map(([k, n]) => ({ nombre: NOMBRES[k] ?? k, n })).sort((a, b) => b.n - a.n);
  return {
    total,
    pctIndicador: total ? Math.round((conIndicador / total) * 1000) / 10 : null,
    pulgarArriba: cs.filter(c => c.valoracion === 1).length,
    pulgarAbajo: cs.filter(c => c.valoracion === -1).length,
    porVoz: cs.filter(c => c.por_voz).length,
    errores: cs.filter(c => c.resultado === 'error').length,
    medianaMs: mediana(cs.map(c => c.ms).filter((x): x is number => typeof x === 'number')),
    costo: cs.reduce((s, c) => s + (Number(c.costo_usd) || 0), 0),
    porIndicador,
    revisar: cs.filter(paraRevisar),
  };
}

/** Las preguntas para revisar como borrador de casos de evaluación (falta escribir la respuesta correcta). */
export function comoCasos(cs: Consulta[], hoy: string) {
  return {
    descripcion: 'Borrador desde el registro del agente. Completa "espera" con la respuesta correcta antes de agregarlo a tests/evals/casos.json. Revisa que no queden datos de personas.',
    casos: cs.map((c, i) => ({
      id: `real-${hoy}-${String(i + 1).padStart(2, '0')}`, grupo: 'real', hoy: c.creado.slice(0, 10), historial: [], pregunta: c.pregunta,
      eligio: c.resultado === 'herramienta' ? { herramienta: c.herramienta, params: c.params } : c.resultado,
      comentario: c.comentario, espera: null,
    })),
  };
}
