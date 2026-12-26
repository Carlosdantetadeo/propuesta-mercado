// Lectura de los datos de indicadores desde Supabase, sin informacion personal (rpc indicadores_datos,
// indicadores_liberaciones y tabla ocupacion_diaria). La usan el tablero /admin/indicadores (navegador)
// y el agente de voz (/api/agent, con la sesion de quien pregunta): una sola fuente para las mismas cifras.
import type { SupabaseClient } from '@supabase/supabase-js';
import { pagoDesdeFila, socioDesdeVista, numParams, type PuestoRef } from '../matriz/repo';
import type { Parametros, Socio } from '../matriz/calculo';
import type { CambioTabla, Foto } from './calculo';

export type Datos = { socios: Socio[]; puestos: PuestoRef[]; params: Parametros };
export type DatosIndicadores = {
  carga: Datos;
  historial: Foto[];                                   // fotos diarias del plano (sin las historicas)
  tablas: (Foto & { archivo?: string })[];             // una por tabla de Johana
  tablaPuestos: { codigo: string; estado: string }[];  // estado por puesto en la ultima tabla
  cambios: CambioTabla[];
  titularidadesMes: number;
  liberaciones: { fecha: string; codigo: string; antes: string }[] | null; // null: falta la migracion 0004
  faltaTablas: boolean;                                // falta la migracion 202612230002
};

/** Error con codigo para que cada pantalla elija su mensaje. */
export class ErrorIndicadores extends Error {
  constructor(public codigo: 'sin_permiso' | 'sin_parametros' | 'otro', mensaje: string) { super(mensaje); }
}

export async function leerIndicadores(sb: SupabaseClient): Promise<DatosIndicadores> {
  const [d, lib, h] = await Promise.all([
    sb.rpc('indicadores_datos'),
    sb.rpc('indicadores_liberaciones'),
    sb.from('ocupacion_diaria').select('fecha,total,vendidos,disponibles,separados,bloqueados,origen').order('fecha'),
  ]);
  if (d.error) throw new ErrorIndicadores(d.error.code === '42501' ? 'sin_permiso' : 'otro', d.error.code === '42501' ? 'Tu cuenta no tiene acceso al tablero de indicadores.' : d.error.message);
  if (h.error) throw new ErrorIndicadores('otro', h.error.message);
  const r = d.data as any;
  if (!r?.params) throw new ErrorIndicadores('sin_parametros', 'Faltan los parámetros de la matriz.');
  return {
    carga: {
      params: numParams(r.params),
      puestos: (r.puestos || []).map((p: any) => ({ ...p, area: p.area == null ? null : Number(p.area), precio: p.precio == null ? null : Number(p.precio) })),
      socios: (r.socios || []).map((x: any) => ({ ...socioDesdeVista(x), pagos: (x.pagos || []).map(pagoDesdeFila) })),
    },
    historial: ((h.data || []) as Foto[]).filter(f => f.origen !== 'historico'),
    tablas: r.tablas || [],
    tablaPuestos: r.tabla_puestos || [],
    cambios: r.cambios || [],
    titularidadesMes: Number(r.titularidades_mes) || 0,
    liberaciones: lib.error ? null : ((lib.data as any) || []),
    faltaTablas: !r.tablas,
  };
}
