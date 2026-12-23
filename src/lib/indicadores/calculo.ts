// Indicadores del tablero /gestion/indicadores. Funciones puras (sin DOM): reciben lo que ya
// carga la matriz (socios, pagos, puestos) y el historial diario de ocupabilidad
// (tabla ocupacion_diaria, 202612230001). Se prueban en tests/unit/indicadores.test.ts.
import { diaLima } from '../documentos/datos';
import { ETAPAS, etapa, alertas, resumen, TIPOS, type Etapa, type Parametros, type Socio, type TipoSocio } from '../matriz/calculo';
import { estadoCuenta } from '../matriz/pagos';
import { fechaPago3Meses } from '../matriz/reportes';
import type { PuestoRef } from '../matriz/repo';

const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
/** Porcentaje con 1 decimal; 0 si no hay base. */
export const pct = (parte: number, total: number) => (total > 0 ? Math.round((1000 * parte) / total) / 10 : 0);

// ------------------------------------------------------------------ ocupabilidad
export type Conteo = { total: number; vendidos: number; disponibles: number; separados: number; bloqueados: number };
export type Foto = Conteo & { fecha: string; origen?: 'automatico' | 'historico' };
export const ESTADOS = [
  { id: 'vendidos', label: 'Ocupados', estado: 'vendido' },
  { id: 'disponibles', label: 'Disponibles', estado: 'disponible' },
  { id: 'bloqueados', label: 'Bloqueados', estado: 'bloqueado' },
  { id: 'separados', label: 'Separados', estado: 'separado' },
] as const;
export type IdEstado = (typeof ESTADOS)[number]['id'];

export function contar(puestos: Pick<PuestoRef, 'estado'>[]): Conteo {
  const c: Conteo = { total: puestos.length, vendidos: 0, disponibles: 0, separados: 0, bloqueados: 0 };
  for (const p of puestos) {
    if (p.estado === 'vendido') c.vendidos++;
    else if (p.estado === 'disponible') c.disponibles++;
    else if (p.estado === 'separado') c.separados++;
    else if (p.estado === 'bloqueado') c.bloqueados++;
  }
  return c;
}

/** % ocupado = vendidos / total de puestos (como el informe de diciembre). */
export const ocupacion = (c: Conteo) => pct(c.vendidos, c.total);

export type FilaRubro = Conteo & { rubro: string; ocupacion: number };
/** Ocupabilidad por rubro (sector del plano), de mayor a menor cantidad de puestos. */
export function porRubro(puestos: Pick<PuestoRef, 'estado' | 'rubro'>[]): FilaRubro[] {
  const grupos = new Map<string, Pick<PuestoRef, 'estado'>[]>();
  for (const p of puestos) {
    const k = p.rubro || 'Sin asignar';
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }
  return [...grupos].map(([rubro, l]) => { const c = contar(l); return { rubro, ...c, ocupacion: ocupacion(c) }; })
    .sort((a, b) => b.total - a.total || a.rubro.localeCompare(b.rubro));
}

/**
 * Historial a mostrar: las fotos guardadas desde `desde` (YYYY-MM-DD) y, al final, el estado
 * actual de hoy si todavia no hay foto de hoy (o si difiere de la guardada).
 */
export function serie(historial: Foto[], actual: Conteo, hoy: string, desde: string | null = null): Foto[] {
  const l = [...historial].sort((a, b) => a.fecha.localeCompare(b.fecha)).filter(f => !desde || f.fecha >= desde);
  const ult = l[l.length - 1];
  if (ult?.fecha === hoy) l[l.length - 1] = { ...ult, ...actual };
  else if (!desde || hoy >= desde) l.push({ fecha: hoy, ...actual, origen: 'automatico' });
  return l;
}

export type Variacion = { inicio: Foto; fin: Foto; delta: Record<IdEstado, number>; ocupacion: [number, number] };
export function variacion(s: Foto[]): Variacion | null {
  if (!s.length) return null;
  const inicio = s[0], fin = s[s.length - 1];
  const delta = Object.fromEntries(ESTADOS.map(e => [e.id, fin[e.id] - inicio[e.id]])) as Record<IdEstado, number>;
  return { inicio, fin, delta, ocupacion: [ocupacion(inicio), ocupacion(fin)] };
}

/** Primer dia del mes de `hoy` (YYYY-MM-01). */
export const inicioMes = (hoy: string) => `${hoy.slice(0, 7)}-01`;
/** `hoy` menos n dias (YYYY-MM-DD). */
export function restarDias(hoy: string, n: number) {
  const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ socios y ventas
export type Ventas = {
  personas: Record<TipoSocio | 'SIN_TIPO', number>;
  total_personas: number;
  locales_asignados: number;
  valor_pactado: number;      // precio final (con descuento) de todos los socios y compradores
  valor_lista_disponible: number; // precio de lista de los puestos disponibles (inventario por vender)
  valor_lista_vendido: number;
  con_datos_faltantes: number; // socios con algun dato que bloquea sus documentos
};

export function ventas(socios: Socio[], puestos: PuestoRef[], p: Parametros): Ventas {
  const personas = Object.fromEntries([...TIPOS, 'SIN_TIPO'].map(t => [t, 0])) as Ventas['personas'];
  for (const s of socios) personas[s.tipo_socio ?? 'SIN_TIPO']++;
  const lista = (estado: string) => r2(puestos.filter(x => x.estado === estado).reduce((a, x) => a + (x.precio || 0), 0));
  return {
    personas, total_personas: socios.length,
    locales_asignados: socios.reduce((a, s) => a + s.locales.length, 0),
    valor_pactado: r2(socios.reduce((a, s) => a + resumen(s, p).precio_final, 0)),
    valor_lista_disponible: lista('disponible'), valor_lista_vendido: lista('vendido'),
    con_datos_faltantes: socios.filter(s => alertas(s, p).length > 0).length,
  };
}

// ------------------------------------------------------------------ firmas
export type IndFirmas = {
  por_etapa: { id: Etapa; label: string; n: number }[];
  total: number;
  contratos_firmados: number;
  avance: number;             // % con contrato firmado
  citas_7_dias: number;       // citas de hoy a 7 dias, sin contrato firmado
  citas_pasadas: number;      // cita pasada (antes de hoy) y contrato sin firmar
};

export function firmas(socios: Socio[], ahoraISO = new Date().toISOString()): IndFirmas {
  const hoy = diaLima(ahoraISO), en7 = restarDias(hoy, -7);
  const cuenta = new Map<Etapa, number>(ETAPAS.map(e => [e.id, 0]));
  let citas7 = 0, pasadas = 0;
  for (const s of socios) {
    cuenta.set(etapa(s.firmas), cuenta.get(etapa(s.firmas))! + 1);
    const c = s.firmas.cita_contrato;
    if (!c || s.firmas.contrato_firmado) continue;
    const d = diaLima(c);
    if (d < hoy) pasadas++; else if (d <= en7) citas7++;
  }
  const firmados = cuenta.get('contrato_firmado')!;
  return {
    por_etapa: ETAPAS.map(e => ({ ...e, n: cuenta.get(e.id)! })), total: socios.length,
    contratos_firmados: firmados, avance: pct(firmados, socios.length), citas_7_dias: citas7, citas_pasadas: pasadas,
  };
}

// ------------------------------------------------------------------ cobranza
export type IndCobranza = {
  total_a_cobrar: number;     // todo lo que deben pagar (incluye intereses de las cuotas)
  cobrado: number;            // pago anticipado de la ficha + pagos registrados no anulados
  saldo: number;
  avance: number;             // % cobrado
  cuotas_atrasadas: { personas: number; cuotas: number; monto: number };
  firma_pendiente: { personas: number; monto: number };   // contrato firmado, pago a la firma incompleto
  segundo_vencido: { personas: number; monto: number };   // paso la fecha del 2.o pago y no esta completo
  cobrado_mes: number;        // pagos registrados con fecha en el mes de hoy
};

export function cobranza(socios: Socio[], p: Parametros, ahoraISO = new Date().toISOString()): IndCobranza {
  const hoy = diaLima(ahoraISO), mes = hoy.slice(0, 7);
  const o: IndCobranza = {
    total_a_cobrar: 0, cobrado: 0, saldo: 0, avance: 0, cuotas_atrasadas: { personas: 0, cuotas: 0, monto: 0 },
    firma_pendiente: { personas: 0, monto: 0 }, segundo_vencido: { personas: 0, monto: 0 }, cobrado_mes: 0,
  };
  for (const s of socios) {
    const pagos = s.pagos ?? [];
    const e = estadoCuenta(s, pagos, p, `${hoy}T12:00:00-05:00`);
    o.total_a_cobrar += e.total_a_pagar; o.cobrado += e.total_pagado; o.saldo += e.saldo;
    if (e.cuotas.atrasadas) { o.cuotas_atrasadas.personas++; o.cuotas_atrasadas.cuotas += e.cuotas.atrasadas; o.cuotas_atrasadas.monto += e.cuotas.monto_atrasado; }
    if (s.firmas.contrato_firmado && !e.firma.completo) { o.firma_pendiente.personas++; o.firma_pendiente.monto += e.firma.debe - e.firma.pagado; }
    const f2 = fechaPago3Meses(s);
    if (f2 && f2 < hoy && !e.segundo.completo) { o.segundo_vencido.personas++; o.segundo_vencido.monto += e.segundo.debe - e.segundo.pagado; }
    o.cobrado_mes += pagos.filter(x => !x.anulado && x.fecha.slice(0, 7) === mes).reduce((a, x) => a + x.monto, 0);
  }
  o.total_a_cobrar = r2(o.total_a_cobrar); o.cobrado = r2(o.cobrado); o.saldo = r2(o.saldo);
  o.cuotas_atrasadas.monto = r2(o.cuotas_atrasadas.monto); o.firma_pendiente.monto = r2(o.firma_pendiente.monto);
  o.segundo_vencido.monto = r2(o.segundo_vencido.monto); o.cobrado_mes = r2(o.cobrado_mes);
  o.avance = pct(o.cobrado, o.total_a_cobrar);
  return o;
}

/** Pagos registrados (no anulados) por mes, los ultimos `meses` meses hasta el de hoy. */
export function cobradoPorMes(socios: Socio[], meses = 6, ahoraISO = new Date().toISOString()): { mes: string; monto: number; pagos: number }[] {
  const hoy = diaLima(ahoraISO);
  let [y, m] = hoy.slice(0, 7).split('-').map(Number);
  const lista: string[] = [];
  for (let i = 0; i < meses; i++) { lista.unshift(`${y}-${String(m).padStart(2, '0')}`); if (--m === 0) { m = 12; y--; } }
  const acc = new Map(lista.map(k => [k, { monto: 0, pagos: 0 }]));
  for (const s of socios) for (const x of s.pagos ?? []) {
    const a = acc.get(x.fecha.slice(0, 7));
    if (a && !x.anulado) { a.monto += x.monto; a.pagos++; }
  }
  return lista.map(mes => ({ mes, monto: r2(acc.get(mes)!.monto), pagos: acc.get(mes)!.pagos }));
}

// ------------------------------------------------------------------ tablas de Johana y conciliacion
/** Numero del puesto: 'A- 291', 'V-291' y 'A-291' son el mismo puesto (hubo cambios de prefijo). */
export const numeroPuesto = (codigo: string) => Number(/(\d+)\s*$/.exec(codigo)?.[1] ?? NaN);

export type TipoCambio = 'vendido' | 'liberado' | 'separado' | 'bloqueado' | 'desbloqueado' | 'eliminado' | 'restaurado' | 'cambio_titular';
export type CambioTabla = { fecha: string; codigo: string; tipo: TipoCambio };
export const TIPOS_CAMBIO: { id: TipoCambio; label: string }[] = [
  { id: 'vendido', label: 'Vendidos' }, { id: 'liberado', label: 'Liberados' }, { id: 'cambio_titular', label: 'Cambio de titular' },
  { id: 'bloqueado', label: 'Bloqueados' }, { id: 'desbloqueado', label: 'Desbloqueados' }, { id: 'separado', label: 'Separados' },
  { id: 'eliminado', label: 'Eliminados' }, { id: 'restaurado', label: 'Restaurados' },
];

export type FilaCambios = { fecha: string; por_tipo: Partial<Record<TipoCambio, string[]>>; total: number };
/** Cambios agrupados por fecha (la mas reciente primero), desde `desde` si se indica. */
export function cambiosPorFecha(cambios: CambioTabla[], desde: string | null = null): FilaCambios[] {
  const m = new Map<string, FilaCambios>();
  for (const c of cambios) {
    if (desde && c.fecha < desde) continue;
    const f = m.get(c.fecha) ?? { fecha: c.fecha, por_tipo: {}, total: 0 };
    (f.por_tipo[c.tipo] ??= []).push(c.codigo);
    f.total++;
    m.set(c.fecha, f);
  }
  return [...m.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export type Diferencia = { codigo: string; tabla: string; plano: string };
export type ConcTablaPlano = { coinciden: number; diferencias: Diferencia[] };
/**
 * Ultima tabla de Johana contra el plano (app), puesto por puesto (por numero).
 * Un puesto ELIMINADO en la tabla que no existe en el plano coincide; si existe en el plano, es diferencia.
 */
export function conciliarTablaPlano(tabla: { codigo: string; estado: string }[], plano: Pick<PuestoRef, 'codigo' | 'estado'>[]): ConcTablaPlano {
  const t = new Map(tabla.map(x => [numeroPuesto(x.codigo), x]));
  const p = new Map(plano.map(x => [numeroPuesto(x.codigo), x]));
  const nums = [...new Set([...t.keys(), ...p.keys()])].filter(n => !Number.isNaN(n)).sort((a, b) => a - b);
  let coinciden = 0;
  const diferencias: Diferencia[] = [];
  for (const n of nums) {
    const et = t.get(n)?.estado ?? 'no está', ep = p.get(n)?.estado ?? 'no está';
    if (et === ep || (et === 'eliminado' && ep === 'no está')) { coinciden++; continue; }
    diferencias.push({ codigo: p.get(n)?.codigo ?? t.get(n)!.codigo, tabla: et, plano: ep });
  }
  return { coinciden, diferencias };
}

export type ConcPlanoMatriz = {
  locales_matriz: number;
  asignados_no_vendidos: { codigo: string; estado: string }[]; // en la matriz, pero en el plano no figura vendido
  vendidos_sin_asignar: string[];                             // vendido en el plano, sin socio/comprador en la matriz
  asignados_dos_veces: string[];                              // el mismo puesto en dos fichas de la matriz
};
export function conciliarPlanoMatriz(puestos: Pick<PuestoRef, 'codigo' | 'estado'>[], socios: Pick<Socio, 'locales'>[]): ConcPlanoMatriz {
  const veces = new Map<string, number>();
  for (const s of socios) for (const l of s.locales) veces.set(l.codigo, (veces.get(l.codigo) ?? 0) + 1);
  const estado = new Map(puestos.map(p => [p.codigo, p.estado]));
  const orden = (a: string, b: string) => numeroPuesto(a) - numeroPuesto(b);
  return {
    locales_matriz: [...veces.values()].reduce((a, n) => a + n, 0),
    asignados_no_vendidos: [...veces.keys()].filter(c => estado.get(c) !== 'vendido').sort(orden)
      .map(codigo => ({ codigo, estado: estado.get(codigo) ?? 'no está en el plano' })),
    vendidos_sin_asignar: puestos.filter(p => p.estado === 'vendido' && !veces.has(p.codigo)).map(p => p.codigo).sort(orden),
    asignados_dos_veces: [...veces].filter(([, n]) => n > 1).map(([c]) => c).sort(orden),
  };
}
