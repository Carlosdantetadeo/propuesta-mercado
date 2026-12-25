// Agente de datos, Modulo A: compara las fichas leidas de la hoja con lo que ya esta en la matriz y
// decide, ficha por ficha, que haria la carga (nueva, modificada, sin cambios, revision).
// No escribe nada: la carga real (Fase 3) aplicara exactamente este resultado.
import { esCorreccion } from '../tablas/mercado';
import type { DatosFirmas, DatosSocio, Ficha, Hoja, Lectura, Local, Pago, Problema } from './hoja';

/** Lo que hoy tiene la matriz para un socio o comprador (SQL_MATRIZ lo devuelve con esta forma). */
export type Actual = DatosSocio & {
  id: string;
  conyuge_nombre: string | null;
  conyuge_dni: string | null;
  conyuge_cotitular: boolean;
  cocomprador_nombre: string | null;
  cocomprador_dni: string | null;
  firmas: DatosFirmas | null;
  locales: Local[];
  pagos: { concepto: string; monto: number }[];   // solo pagos vigentes (no anulados)
};

export type Cambio = { tabla: 'socios' | 'socio_firmas' | 'socio_locales'; campo: string; antes: unknown; despues: unknown };
export type Estado = 'NUEVA' | 'MODIFICADA' | 'SIN_CAMBIOS' | 'REVISION' | 'NO_ESTA_EN_HOJA';
export type Resultado = {
  hoja: Hoja;
  n_orden: number;
  fila: number | null;
  estado: Estado;
  socio_id: string | null;
  cambios: Cambio[];
  /** campos que la hoja dejaria vacios por un dato invalido: se mantiene lo de la matriz */
  conservados: string[];
  pagos_nuevos: Pago[];
  problemas: Problema[];
};

/** Todo lo necesario para comparar, en una sola consulta de solo lectura. */
export const SQL_MATRIZ = `
select coalesce(jsonb_agg(to_jsonb(s) - 'version' - 'creado_en' - 'actualizado_en' - 'aporte' - 'separacion_fecha' - 'forma_pago'
  || jsonb_build_object(
    'firmas', (select to_jsonb(f) - 'socio_id' - 'actualizado_en' from public.socio_firmas f where f.socio_id = s.id),
    'locales', coalesce((select jsonb_agg(jsonb_build_object('orden', l.orden, 'puesto_codigo', l.puesto_codigo, 'precio', l.precio, 'ubicacion', l.ubicacion) order by l.orden)
                         from public.socio_locales l where l.socio_id = s.id), '[]'::jsonb),
    'pagos', coalesce((select jsonb_agg(jsonb_build_object('concepto', p.concepto, 'monto', p.monto))
                       from public.socio_pagos p where p.socio_id = s.id and not p.anulado), '[]'::jsonb))), '[]'::jsonb) as socios,
  (select coalesce(jsonb_agg(codigo), '[]'::jsonb) from public.puestos) as puestos
from public.socios s`;

export const CAMPOS_SOCIO: (keyof DatosSocio)[] = ['tipo_socio', 'item', 'nombre', 'dni', 'copia_dni', 'fecha_nacimiento', 'dni_caducidad',
  'dni_no_caduca', 'telefono', 'direccion', 'estado_civil', 'ciudad', 'distrito', 'mercado_actual', 'rubro', 'fecha_registro',
  'tipo_comprador', 'descuento', 'pago_anticipado', 'contrato_10', 'pago_3_meses', 'fecha_pago_3_meses', 'n_cuotas',
  'inicio_cuotas', 'separacion_monto', 'observaciones'];
export const CAMPOS_FIRMAS: (keyof DatosFirmas)[] = ['anexo_enviado', 'anexo_firmado', 'programado', 'cita_contrato', 'cita_nota',
  'contrato_firmado', 'letras_pendientes'];
/** Columna de la hoja -> campo de la matriz, para no vaciar un campo por un dato invalido. */
const CAMPO_DE_COLUMNA: Record<string, string> = {
  'DNI': 'dni', 'FECHA DE NACIMIENTO': 'fecha_nacimiento', 'FECHA DE CADUCIDAD': 'dni_caducidad', 'ESTADO CIVIL': 'estado_civil',
  'TIPO DE SOCIO': 'tipo_socio', 'STATUS /PAGOS': 'separacion_monto', 'FECHA': 'fecha_registro',
};

/** Campos que una hoja no trae: la carga no los toca (quedan como esten en la matriz). */
export const NO_ESTAN: Record<Hoja, Set<string>> = {
  SOCIOS: new Set(['separacion_monto']),
  COMPRADORES: new Set(['tipo_socio', 'item', 'mercado_actual', 'fecha_registro', 'observaciones',
    'anexo_enviado', 'anexo_firmado', 'programado', 'cita_nota', 'letras_pendientes']),
};

export const iguales = (a: unknown, b: unknown): boolean => {
  if (a === null || a === undefined || a === '') return b === null || b === undefined || b === '';
  if (b === null || b === undefined || b === '') return false;
  // "145.0" de la carga anterior y "145" de la hoja son el mismo valor
  if (typeof a === 'string' && typeof b === 'string' && /^\d+(\.\d+)?$/.test(a) && /^\d+(\.\d+)?$/.test(b)) return Number(a) === Number(b);
  if (typeof a === 'number' || typeof b === 'number') return Math.abs(Number(a) - Number(b)) < 0.005;
  if (typeof a === 'string' && typeof b === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(a + b)) return Date.parse(a) === Date.parse(b);
  return a === b;
};
const grupo = (tipo: string | null): Hoja => (tipo === 'COMPRADOR' ? 'COMPRADORES' : 'SOCIOS');
const clave = (h: Hoja, n: number) => `${h}:${n}`;

export function comparar(lecturas: Lectura[], actuales: Actual[], puestos: Set<string>): Resultado[] {
  const enMatriz = new Map(actuales.map(a => [clave(grupo(a.tipo_socio), a.n_orden), a]));
  const fichas = new Map<string, Ficha>();
  for (const l of lecturas) for (const f of l.fichas) fichas.set(clave(f.hoja, f.socio.n_orden), f);
  // dueño actual de cada puesto en la matriz
  const dueno = new Map<string, Actual>();
  actuales.forEach(a => a.locales.forEach(l => dueno.set(l.puesto_codigo, a)));
  const resultados: Resultado[] = [];

  for (const l of lecturas) {
    const problemasDe = new Map<number, Problema[]>();
    l.problemas.forEach(p => { if (p.n_orden) problemasDe.set(p.n_orden, [...(problemasDe.get(p.n_orden) ?? []), p]); });
    for (const f of l.fichas) {
      const n = f.socio.n_orden;
      const actual = enMatriz.get(clave(f.hoja, n)) ?? null;
      const problemas = [...(problemasDe.get(n) ?? [])];
      const extra = (columna: string, valor: string | null, motivo: string, bloquea: boolean) =>
        problemas.push({ hoja: f.hoja, n_orden: n, fila: f.fila, columna, valor, motivo, bloquea, gravedad: bloquea ? 'REVISION' : 'AVISO' });

      // mismo N° de orden con otra persona: puede ser un cambio de titularidad (tiene su propio flujo)
      if (actual && actual.nombre !== f.socio.nombre && !esCorreccion({ nombres: actual.nombre, apellidos: '' }, { nombres: f.socio.nombre, apellidos: '' }))
        extra('NOMBRES Y APELLIDOS', null, 'El nombre es muy distinto al de la matriz: posible cambio de titular (se revisa a mano)', true);
      for (const loc of f.locales) {
        if (!puestos.has(loc.puesto_codigo)) { extra('NUMERACIÓN', loc.puesto_codigo, `El puesto ${loc.puesto_codigo} no existe en el plano`, true); continue; }
        const otro = dueno.get(loc.puesto_codigo);
        if (otro && otro.id !== actual?.id) {
          const fichaOtro = fichas.get(clave(grupo(otro.tipo_socio), otro.n_orden));
          // si la hoja tambien le quita ese puesto al otro, es un traspaso dentro de la misma carga
          if (!fichaOtro || fichaOtro.locales.some(x => x.puesto_codigo === loc.puesto_codigo))
            extra('NUMERACIÓN', loc.puesto_codigo, `El puesto ${loc.puesto_codigo} ya es de otra ficha en la matriz (${grupo(otro.tipo_socio) === 'COMPRADORES' ? `${otro.n_orden}-C` : `N° ${otro.n_orden}`})`, true);
        }
      }

      // campos que la hoja deja vacios por un dato invalido: se conserva lo de la matriz
      const conservar = new Set(problemas.filter(p => !p.bloquea && /queda vac/.test(p.motivo)).map(p => CAMPO_DE_COLUMNA[p.columna]).filter(Boolean));
      const cambios: Cambio[] = [];
      const conservados: string[] = [];
      if (actual) {
        for (const campo of CAMPOS_SOCIO) {
          if (NO_ESTAN[f.hoja].has(campo)) continue;
          const nuevo = f.socio[campo], antes = actual[campo];
          if (iguales(antes, nuevo)) continue;
          if (conservar.has(campo) && (nuevo === null || nuevo === undefined)) { if (antes !== null) conservados.push(campo); continue; }
          cambios.push({ tabla: 'socios', campo, antes, despues: nuevo });
        }
        for (const campo of CAMPOS_FIRMAS) {
          if (NO_ESTAN[f.hoja].has(campo)) continue;
          const antes = actual.firmas?.[campo] ?? null, nuevo = f.firmas[campo];
          if (!iguales(antes, nuevo)) cambios.push({ tabla: 'socio_firmas', campo, antes, despues: nuevo });
        }
        const txtLocales = (ls: Local[]) => ls.map(x => `${x.orden}:${x.puesto_codigo}:${Number(x.precio).toFixed(2)}`).join(' ');
        if (txtLocales(actual.locales) !== txtLocales(f.locales))
          cambios.push({ tabla: 'socio_locales', campo: 'locales', antes: actual.locales, despues: f.locales });
      }
      if (f.segunda) {
        const [campoN, campoD] = f.segunda.rol === 'CONYUGE' ? ['conyuge_nombre', 'conyuge_dni'] as const : ['cocomprador_nombre', 'cocomprador_dni'] as const;
        const par: [string, unknown, unknown][] = [[campoN, actual?.[campoN] ?? null, f.segunda.nombre], [campoD, actual?.[campoD] ?? null, f.segunda.dni]];
        if (f.segunda.rol === 'CONYUGE') par.push(['conyuge_cotitular', actual?.conyuge_cotitular ?? false, true]);
        for (const [campo, antes, despues] of par)
          if (actual && !iguales(antes, despues) && despues !== null) cambios.push({ tabla: 'socios', campo, antes, despues });
      }

      // pagos: uno por concepto; nunca se edita uno ya registrado
      const pagos_nuevos: Pago[] = [];
      for (const pago of f.pagos) {
        const ya = actual?.pagos.filter(x => x.concepto === pago.concepto) ?? [];
        if (!ya.length) pagos_nuevos.push(pago);
        else if (!ya.some(x => iguales(x.monto, pago.monto)))
          extra('PAGOS', null, `La hoja dice ${pago.monto} para el pago ${pago.concepto === 'FIRMA' ? 'de la firma' : 'segundo'}, distinto al registrado: se revisa en la matriz`, false);
      }

      const bloqueada = f.bloqueada || problemas.some(p => p.bloquea);
      const estado: Estado = bloqueada ? 'REVISION' : !actual ? 'NUEVA' : cambios.length || pagos_nuevos.length ? 'MODIFICADA' : 'SIN_CAMBIOS';
      resultados.push({ hoja: f.hoja, n_orden: n, fila: f.fila, estado, socio_id: actual?.id ?? null, cambios, conservados, pagos_nuevos, problemas });
    }
    // fichas de la matriz que ya no estan en la hoja: no se borran, se marcan
    for (const a of actuales) {
      if (grupo(a.tipo_socio) !== l.hoja || fichas.has(clave(l.hoja, a.n_orden))) continue;
      resultados.push({ hoja: l.hoja, n_orden: a.n_orden, fila: null, estado: 'NO_ESTA_EN_HOJA', socio_id: a.id, cambios: [], conservados: [], pagos_nuevos: [], problemas: [] });
    }
  }
  return resultados;
}
