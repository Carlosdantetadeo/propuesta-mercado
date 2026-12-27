// Las 8 herramientas del agente de voz (docs/INDICADORES.md). Funciones puras: reciben los mismos datos
// que el tablero de ctadeo (leerIndicadores) y usan sus mismas funciones de calculo, asi el agente y el
// tablero dan las mismas cifras. Solo totales: ninguna respuesta lleva nombres, DNI ni telefonos.
// El modelo de IA solo elige la herramienta y sus parametros (validados aqui con Zod); no calcula nada.
import { z } from 'zod';
import { TIPOS, type Socio, type TipoSocio } from '../matriz/calculo';
import { reporteCobranza, reporteCronograma } from '../matriz/reportes';
import {
  cobradoPorMes, cobranza, contar, ESTADOS, firmas, inicioMes, ocupacion, pct, porRubro, restarDias, serie, variacion, ventas,
  type Foto, type IdEstado,
} from '../indicadores/calculo';
import type { DatosIndicadores } from '../indicadores/datos';
import * as P from './palabras';

// ------------------------------------------------------------------ tipos
export type Grafico =
  | { tipo: 'barras'; titulo: string; unidad: 'usd' | 'n' | 'pct'; datos: { label: string; valor: number; color?: string; nota?: string }[] }
  | { tipo: 'lineas'; titulo: string; series: { id: string; label: string; color: string }[]; puntos: { fecha: string; valores: Record<string, number> }[] };

export type Cifra = { label: string; valor: string; nota?: string; alerta?: boolean };

export type Respuesta = {
  herramienta: NombreHerramienta;
  titulo: string;
  texto: string;        // una o dos frases para la pantalla
  voz: string;          // lo mismo, con cifras en palabras, para Google Text-to-Speech
  cifras: Cifra[];
  grafico?: Grafico;
  periodo: string;
  filtros: string;
};

export type Contexto = DatosIndicadores & { hoy: string };   // hoy: YYYY-MM-DD en Lima

// ------------------------------------------------------------------ formato (igual que el tablero)
const num = (n: number) => n.toLocaleString('es-PE');
const usd = (n: number) => '$ ' + Math.round(n).toLocaleString('es-PE');
const fCorta = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fMes = (ym: string) => `${MESES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const COLOR: Record<IdEstado, string> = { vendidos: '#2563eb', disponibles: '#ea7a1f', bloqueados: '#0f9f7a', separados: '#d4a017' };
const VISIBLES = ESTADOS.filter(e => e.id !== 'separados');
const ETIQUETA: Record<TipoSocio, string> = { A: 'Socios A', B: 'Socios B', C: 'Socios C', COMPRADOR: 'Compradores' };
const mediodia = (hoy: string) => `${hoy}T12:00:00-05:00`;
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

// ------------------------------------------------------------------ parametros (Zod) y definiciones para el modelo
const categoria = z.enum(['A', 'B', 'C', 'COMPRADOR']).nullable();
const fechaISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha AAAA-MM-DD');
const mesISO = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'mes AAAA-MM');

export const PARAMETROS = {
  ocupacion: z.object({}).strict(),
  ocupacion_por_rubro: z.object({ rubro: z.string().max(60).nullable(), orden: z.enum(['mas', 'menos']).nullable() }).strict(),
  variacion_ocupacion: z.object({
    periodo: z.enum(['semana', 'mes', '30_dias', 'todo', 'desde']),
    desde: fechaISO.nullable(),
    fuente: z.enum(['tablas', 'plano']).nullable(),
  }).strict(),
  ventas: z.object({ categoria }).strict(),
  firmas: z.object({ categoria }).strict(),
  cobranza: z.object({ categoria }).strict(),
  cobrado_por_mes: z.object({ meses: z.number().int().min(1).max(12).nullable(), mes: mesISO.nullable() }).strict(),
  cuotas_esperadas: z.object({ meses: z.number().int().min(1).max(12).nullable(), mes: mesISO.nullable() }).strict(),
} as const;
export type NombreHerramienta = keyof typeof PARAMETROS;
export const NOMBRES = Object.keys(PARAMETROS) as NombreHerramienta[];

const nulo = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });
const CAT = { categoria: { ...nulo({ type: 'string', enum: ['A', 'B', 'C', 'COMPRADOR'] }), description: 'UNA sola categoría: A, B o C = socios de esa categoría; COMPRADOR = compradores. null = todos, con el desglose por categoría (úsalo también si piden varias categorías)' } };
const obj = (props: Record<string, object>) => ({ type: 'object' as const, properties: props, required: Object.keys(props), additionalProperties: false });

/** Definiciones de herramientas para Claude (strict: los parametros siempre cumplen el esquema). */
export const DEFINICIONES = [
  { name: 'ocupacion', description: 'Puestos del mercado hoy según el plano de la app: ocupados, disponibles, bloqueados y % de ocupación.', input_schema: obj({}) },
  {
    name: 'ocupacion_por_rubro', description: 'Ocupación por rubro (frutas, abarrotes, etc.): la de un rubro, o los rubros con más o menos ocupación.',
    input_schema: obj({
      rubro: { ...nulo({ type: 'string' }), description: 'Rubro preguntado, tal como lo dijo el usuario; null si pregunta por todos' },
      orden: { ...nulo({ type: 'string', enum: ['mas', 'menos'] }), description: 'mas = los más ocupados; menos = los menos ocupados; null = ambos' },
    }),
  },
  {
    name: 'variacion_ocupacion', description: 'Cuánto cambió la ocupación en un periodo (evolución de ocupados, disponibles y bloqueados) y cuántos puestos se liberaron.',
    input_schema: obj({
      periodo: { type: 'string', enum: ['semana', 'mes', '30_dias', 'todo', 'desde'], description: 'semana = últimos 7 días; mes = mes en curso; desde = a partir de la fecha en "desde"' },
      desde: { ...nulo({ type: 'string' }), description: 'Fecha AAAA-MM-DD, solo si periodo = desde' },
      fuente: { ...nulo({ type: 'string', enum: ['tablas', 'plano'] }), description: 'tablas = tablas de mercado de Johana (predeterminada); plano = fotos diarias del plano de la app' },
    }),
  },
  { name: 'ventas', description: 'Socios y compradores, locales asignados, valor pactado (vendido) y puestos por vender a precio de lista.', input_schema: obj(CAT) },
  { name: 'firmas', description: 'Contratos firmados, Anexo I firmado, por firmar, citas de los próximos 7 días y citas pasadas sin firma.', input_schema: obj(CAT) },
  { name: 'cobranza', description: 'Cobrado, saldo por cobrar, % de avance, cobrado este mes y atrasos (cuotas, 2.º pago, pago a la firma).', input_schema: obj(CAT) },
  {
    name: 'cobrado_por_mes', description: 'Pagos registrados por mes: lo cobrado en un mes concreto o en los últimos meses.',
    input_schema: obj({
      meses: { ...nulo({ type: 'integer' }), description: 'Cantidad de meses hacia atrás, 1 a 12 (predeterminado 6)' },
      mes: { ...nulo({ type: 'string' }), description: 'Mes concreto AAAA-MM, si el usuario nombra uno' },
    }),
  },
  {
    name: 'cuotas_esperadas', description: 'Cuotas mensuales que se esperan cobrar según el cronograma: en un mes concreto o en los próximos meses.',
    input_schema: obj({
      meses: { ...nulo({ type: 'integer' }), description: 'Cantidad de meses con cuotas hacia adelante, 1 a 12 (predeterminado 6)' },
      mes: { ...nulo({ type: 'string' }), description: 'Mes concreto AAAA-MM, si el usuario nombra uno' },
    }),
  },
].map(d => ({ ...d, strict: true as const }));

/** Valida los parametros; devuelve un mensaje en palabras si no sirven. */
export function validar(nombre: string, params: unknown): { ok: true; nombre: NombreHerramienta; params: any } | { ok: false; mensaje: string } {
  if (!(NOMBRES as string[]).includes(nombre)) return { ok: false, mensaje: 'Esa consulta no está entre los indicadores del agente.' };
  const r = PARAMETROS[nombre as NombreHerramienta].safeParse(params ?? {});
  if (!r.success) return { ok: false, mensaje: 'No entendí bien la fecha o el filtro. ¿Puedes repetirlo de otra forma?' };
  return { ok: true, nombre: nombre as NombreHerramienta, params: r.data };
}

const deCategoria = (socios: Socio[], c: TipoSocio | null) => (c ? socios.filter(s => s.tipo_socio === c) : socios);
const textoCategoria = (c: TipoSocio | null) => (c ? ETIQUETA[c] : 'Socios y compradores');

// ------------------------------------------------------------------ fuente de los puestos
// Fuente ÚNICA: el panel de Puestos (/admin/puestos, tabla public.puestos). Al guardar cada tabla de mercado en
// Tablas de mercado, el panel queda igual a la tabla (sincronizar_plano_tabla): los ELIMINADOS salen y el estado
// es el de la tabla. Ocupados + disponibles + bloqueados = total.
const FUENTE = 'panel de Puestos (actualizado con la tabla de mercado)';

// ------------------------------------------------------------------ 1. ocupacion de hoy
function hOcupacion(ctx: Contexto): Respuesta {
  const c = contar(ctx.carga.puestos), o = ocupacion(c);
  return {
    herramienta: 'ocupacion', titulo: 'Ocupación del mercado hoy',
    texto: `Hoy el mercado está ${o}% ocupado: ${num(c.vendidos)} de ${num(c.total)} puestos. Hay ${num(c.disponibles)} disponibles y ${num(c.bloqueados)} bloqueados.`,
    voz: `Hoy el mercado está ${P.porcentaje(o)} ocupado: ${P.entero(c.vendidos)} de ${P.entero(c.total)} puestos. Hay ${P.entero(c.disponibles)} disponibles y ${P.entero(c.bloqueados)} bloqueados.`,
    cifras: [
      { label: '% ocupado', valor: `${o}%` },
      ...VISIBLES.map(e => ({ label: e.label, valor: num(c[e.id]), nota: `${pct(c[e.id], c.total)}% del total` })),
    ],
    grafico: { tipo: 'barras', titulo: 'Puestos por estado', unidad: 'n', datos: VISIBLES.map(e => ({ label: e.label, valor: c[e.id], color: COLOR[e.id] })) },
    periodo: `Hoy, ${fCorta(ctx.hoy)}`, filtros: `Todo el mercado · fuente: ${FUENTE}`,
  };
}

// ------------------------------------------------------------------ 2. ocupacion por rubro
function hRubro(ctx: Contexto, p: z.infer<typeof PARAMETROS.ocupacion_por_rubro>): Respuesta {
  const filas = porRubro(ctx.carga.puestos);
  const fuente = FUENTE;
  const base = { herramienta: 'ocupacion_por_rubro' as const, periodo: `Hoy, ${fCorta(ctx.hoy)}`, filtros: `Fuente: ${fuente}` };
  if (p.rubro) {
    const q = norm(p.rubro).replace(/S$/, '');
    const f = filas.find(x => norm(x.rubro) === norm(p.rubro!)) ?? filas.find(x => norm(x.rubro).includes(q) || q.includes(norm(x.rubro).replace(/S$/, '')));
    if (!f) {
      const lista = filas.map(x => x.rubro.toLowerCase()).join(', ');
      return { ...base, titulo: 'Rubro no encontrado', texto: `No encontré el rubro "${p.rubro}". Los rubros son: ${lista}.`, voz: `No encontré ese rubro. Los rubros son: ${lista}.`, cifras: [], filtros: `Rubro: ${p.rubro}` };
    }
    return {
      ...base, titulo: `Ocupación del rubro ${f.rubro.toLowerCase()}`,
      texto: `${f.rubro}: ${num(f.vendidos)} de ${num(f.total)} puestos ocupados (${f.ocupacion}%). ${num(f.disponibles)} disponibles y ${num(f.bloqueados)} bloqueados.`,
      voz: `En ${f.rubro.toLowerCase()} hay ${P.entero(f.vendidos)} de ${P.entero(f.total)} puestos ocupados, el ${P.porcentaje(f.ocupacion)}.`,
      cifras: [{ label: '% ocupado', valor: `${f.ocupacion}%` }, ...VISIBLES.map(e => ({ label: e.label, valor: num(f[e.id]) }))],
      grafico: { tipo: 'barras', titulo: `Puestos de ${f.rubro.toLowerCase()} por estado`, unidad: 'n', datos: VISIBLES.map(e => ({ label: e.label, valor: f[e.id], color: COLOR[e.id] })) },
      filtros: `Rubro: ${f.rubro} · fuente: ${fuente}`,
    };
  }
  const orden = [...filas].sort((a, b) => b.ocupacion - a.ocupacion || b.total - a.total);
  if (!orden.length) return { ...base, titulo: 'Ocupación por rubro', texto: 'No hay puestos con rubro en el panel de Puestos.', voz: 'No hay puestos con rubro en el panel de Puestos.', cifras: [] };
  const mas = orden[0], menos = orden[orden.length - 1];
  const lista = p.orden === 'menos' ? [...orden].reverse() : orden;
  const texto = p.orden === 'menos'
    ? `El rubro con menos ocupación es ${menos.rubro} (${menos.ocupacion}%: ${num(menos.vendidos)} de ${num(menos.total)}).`
    : p.orden === 'mas'
      ? `El rubro con más ocupación es ${mas.rubro} (${mas.ocupacion}%: ${num(mas.vendidos)} de ${num(mas.total)}).`
      : `El rubro con más ocupación es ${mas.rubro} (${mas.ocupacion}%) y el de menos, ${menos.rubro} (${menos.ocupacion}%).`;
  const voz = p.orden === 'menos'
    ? `El rubro con menos ocupación es ${menos.rubro.toLowerCase()}, con ${P.porcentaje(menos.ocupacion)}.`
    : p.orden === 'mas'
      ? `El rubro con más ocupación es ${mas.rubro.toLowerCase()}, con ${P.porcentaje(mas.ocupacion)}.`
      : `El rubro con más ocupación es ${mas.rubro.toLowerCase()}, con ${P.porcentaje(mas.ocupacion)}, y el de menos, ${menos.rubro.toLowerCase()}, con ${P.porcentaje(menos.ocupacion)}.`;
  return {
    ...base, titulo: 'Ocupación por rubro', texto, voz,
    cifras: lista.slice(0, 6).map(f => ({ label: f.rubro, valor: `${f.ocupacion}%`, nota: `${num(f.vendidos)} de ${num(f.total)}` })),
    grafico: { tipo: 'barras', titulo: `% ocupado por rubro${filas.length > 10 ? ` (${p.orden === 'menos' ? 'los 10 menos' : 'los 10 más'} ocupados)` : ''}`, unidad: 'pct', datos: lista.slice(0, 10).map(f => ({ label: f.rubro, valor: f.ocupacion, color: COLOR.vendidos, nota: `${num(f.vendidos)} de ${num(f.total)}` })) },
    filtros: `Todos los rubros (${filas.length}) · fuente: ${fuente}`,
  };
}

// ------------------------------------------------------------------ 3. variacion de la ocupacion
function hVariacion(ctx: Contexto, p: z.infer<typeof PARAMETROS.variacion_ocupacion>): Respuesta {
  const desde = p.periodo === 'semana' ? restarDias(ctx.hoy, 7) : p.periodo === 'mes' ? inicioMes(ctx.hoy)
    : p.periodo === '30_dias' ? restarDias(ctx.hoy, 30) : p.periodo === 'desde' ? (p.desde ?? inicioMes(ctx.hoy)) : null;
  const fuente = p.fuente ?? (ctx.tablas.length ? 'tablas' : 'plano');
  const s: Foto[] = fuente === 'plano'
    ? serie(ctx.historial, contar(ctx.carga.puestos), ctx.hoy, desde)
    : [...ctx.tablas].sort((a, b) => a.fecha.localeCompare(b.fecha)).filter(f => !desde || f.fecha >= desde);
  const nombreFuente = fuente === 'tablas' ? 'tablas de mercado de Johana' : 'plano de la app';
  const periodo = desde ? `Del ${fCorta(desde)} al ${fCorta(ctx.hoy)}` : 'Todo el historial';
  const liberados = ctx.liberaciones?.filter(l => !desde || l.fecha >= desde).length ?? null;
  const base = { herramienta: 'variacion_ocupacion' as const, titulo: 'Evolución de la ocupación', periodo, filtros: `Fuente: ${nombreFuente}` };
  if (!s.length) return { ...base, texto: `No hay datos de ocupación en este periodo (${nombreFuente}).`, voz: 'No hay datos de ocupación en ese periodo.', cifras: [] };
  const v = variacion(s)!;
  const [o0, o1] = v.ocupacion;
  const sentido = o1 < o0 ? 'bajó' : o1 > o0 ? 'subió' : 'se mantuvo';
  const signo = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0');
  const lib = liberados === null ? '' : ` Se ${plural(liberados, 'liberó', 'liberaron')} ${num(liberados)} ${plural(liberados, 'puesto', 'puestos')} en el plano.`;
  const libVoz = liberados === null ? '' : ` Se ${plural(liberados, 'liberó', 'liberaron')} ${P.entero(liberados)} ${plural(liberados, 'puesto', 'puestos')}.`;
  const texto = s.length < 2
    ? `Al ${fCorta(v.fin.fecha)} la ocupación es ${o1}% (solo hay un dato en el periodo).${lib}`
    : `Del ${fCorta(v.inicio.fecha)} al ${fCorta(v.fin.fecha)} la ocupación ${sentido} ${o1 === o0 ? `en ${o1}%` : `de ${o0}% a ${o1}%`}: ${signo(v.delta.vendidos)} ocupados y ${signo(v.delta.disponibles)} disponibles.${lib}`;
  const voz = s.length < 2
    ? `Al ${P.fecha(v.fin.fecha)} la ocupación es ${P.porcentaje(o1)}.${libVoz}`
    : `Del ${P.fecha(v.inicio.fecha)} al ${P.fecha(v.fin.fecha)} la ocupación ${sentido} ${o1 === o0 ? `en ${P.porcentaje(o1)}` : `de ${P.porcentaje(o0)} a ${P.porcentaje(o1)}`}.${libVoz}`;
  return {
    ...base, texto, voz,
    cifras: [
      { label: '% ocupado al inicio', valor: `${o0}%`, nota: fCorta(v.inicio.fecha) },
      { label: '% ocupado al final', valor: `${o1}%`, nota: fCorta(v.fin.fecha) },
      { label: 'Cambio en ocupados', valor: signo(v.delta.vendidos) },
      ...(liberados === null ? [] : [{ label: 'Puestos liberados (plano)', valor: num(liberados) }]),
    ],
    grafico: {
      tipo: 'lineas', titulo: `Puestos por estado · ${nombreFuente}`,
      series: VISIBLES.map(e => ({ id: e.id, label: e.label, color: COLOR[e.id] })),
      puntos: s.map(f => ({ fecha: f.fecha, valores: Object.fromEntries(VISIBLES.map(e => [e.id, f[e.id]])) })),
    },
  };
}

// ------------------------------------------------------------------ 4. ventas
function hVentas(ctx: Contexto, p: z.infer<typeof PARAMETROS.ventas>): Respuesta {
  const todos = ctx.carga.socios, lista = deCategoria(todos, p.categoria);
  const vigentes = ctx.carga.puestos;
  const v = ventas(lista, vigentes, ctx.carga.params);
  const disponibles = contar(vigentes).disponibles;
  const porCat = TIPOS.map(t => ({ t, v: ventas(deCategoria(todos, t), vigentes, ctx.carga.params) })).filter(x => x.v.total_personas);
  const quien = p.categoria ? ETIQUETA[p.categoria].toLowerCase() : `${plural(v.total_personas, 'persona', 'personas')}`;
  return {
    herramienta: 'ventas', titulo: p.categoria ? `Ventas · ${ETIQUETA[p.categoria]}` : 'Ventas',
    texto: `Valor pactado: ${usd(v.valor_pactado)} en ${num(v.total_personas)} ${quien} y ${num(v.locales_asignados)} locales.` +
      (p.categoria ? '' : ` Quedan ${num(disponibles)} puestos disponibles por vender (${usd(v.valor_lista_disponible)} a precio de lista).`),
    voz: `El valor pactado es de ${P.dolares(v.valor_pactado)}, en ${P.entero(v.total_personas)} ${quien} y ${P.entero(v.locales_asignados)} locales.` +
      (p.categoria ? '' : ` Quedan ${P.entero(disponibles)} puestos disponibles por vender.`),
    cifras: [
      { label: 'Valor pactado', valor: usd(v.valor_pactado) },
      { label: p.categoria ? ETIQUETA[p.categoria] : 'Personas', valor: num(v.total_personas), nota: p.categoria ? undefined : TIPOS.map(t => `${t === 'COMPRADOR' ? 'Comp.' : t} ${v.personas[t]}`).join(' · ') },
      { label: 'Locales asignados', valor: num(v.locales_asignados) },
      ...(p.categoria ? [] : [{ label: 'Por vender (precio de lista)', valor: usd(v.valor_lista_disponible), nota: `${num(disponibles)} puestos disponibles` }]),
      { label: 'Con datos faltantes', valor: num(v.con_datos_faltantes), alerta: v.con_datos_faltantes > 0 },
    ],
    grafico: { tipo: 'barras', titulo: 'Valor pactado por categoría', unidad: 'usd', datos: porCat.map(x => ({ label: ETIQUETA[x.t], valor: x.v.valor_pactado, color: !p.categoria || x.t === p.categoria ? '#2563eb' : '#b8c4d6', nota: `${num(x.v.total_personas)} personas` })) },
    periodo: `Al ${fCorta(ctx.hoy)}`, filtros: textoCategoria(p.categoria),
  };
}

// ------------------------------------------------------------------ 5. firmas
function hFirmas(ctx: Contexto, p: z.infer<typeof PARAMETROS.firmas>): Respuesta {
  const lista = deCategoria(ctx.carga.socios, p.categoria);
  const f = firmas(lista, mediodia(ctx.hoy));
  const anexo = lista.filter(s => s.firmas.anexo_firmado).length;
  // sin categoría: desglose A / B / C / compradores (y el total de socios A+B+C)
  const porCat = p.categoria ? [] : TIPOS.map(t => ({ t, f: firmas(deCategoria(lista, t), mediodia(ctx.hoy)) })).filter(x => x.f.total);
  const deSocios = porCat.filter(x => x.t !== 'COMPRADOR');
  const socios = deSocios.reduce((a, x) => ({ fir: a.fir + x.f.contratos_firmados, tot: a.tot + x.f.total }), { fir: 0, tot: 0 });
  const desglose = porCat.length
    ? ` Socios A, B y C: ${num(socios.fir)} de ${num(socios.tot)} firmaron (${deSocios.map(x => `${x.t}: ${num(x.f.contratos_firmados)} de ${num(x.f.total)}`).join('; ')}).` +
      porCat.filter(x => x.t === 'COMPRADOR').map(x => ` Compradores: ${num(x.f.contratos_firmados)} de ${num(x.f.total)}.`).join('')
    : '';
  const desgloseVoz = porCat.length
    ? ` Por categoría: ${porCat.map(x => `${x.t === 'COMPRADOR' ? 'compradores' : `socios ${x.t}`}, ${P.entero(x.f.contratos_firmados)} de ${P.entero(x.f.total)}`).join('; ')}.`
    : '';
  return {
    herramienta: 'firmas', titulo: p.categoria ? `Firmas · ${ETIQUETA[p.categoria]}` : 'Firmas de contrato',
    texto: `${num(f.contratos_firmados)} de ${num(f.total)} ya firmaron contrato (${f.avance}%).${desglose} Anexo I firmado: ${num(anexo)}. Hay ${num(f.citas_7_dias)} ${plural(f.citas_7_dias, 'cita', 'citas')} en los próximos 7 días y ${num(f.citas_pasadas)} ${plural(f.citas_pasadas, 'cita pasada', 'citas pasadas')} sin firma.`,
    voz: `${P.entero(f.contratos_firmados)} de ${P.entero(f.total)} ya firmaron contrato, el ${P.porcentaje(f.avance)}.${desgloseVoz} Hay ${P.entero(f.citas_7_dias)} ${plural(f.citas_7_dias, 'cita', 'citas')} esta semana y ${P.entero(f.citas_pasadas)} ${plural(f.citas_pasadas, 'cita pasada', 'citas pasadas')} sin firma.`,
    cifras: [
      { label: 'Contratos firmados', valor: num(f.contratos_firmados), nota: `${f.avance}% del total` },
      { label: 'Anexo I firmado', valor: num(anexo) },
      { label: 'Por firmar', valor: num(f.total - f.contratos_firmados) },
      { label: 'Citas próximos 7 días', valor: num(f.citas_7_dias) },
      { label: 'Citas pasadas sin firma', valor: num(f.citas_pasadas), alerta: f.citas_pasadas > 0 },
    ],
    grafico: porCat.length
      ? { tipo: 'barras', titulo: 'Contratos firmados por categoría', unidad: 'n', datos: porCat.map(x => ({ label: ETIQUETA[x.t], valor: x.f.contratos_firmados, color: '#0f9f7a', nota: `de ${num(x.f.total)} (${x.f.avance}%)` })) }
      : { tipo: 'barras', titulo: 'Personas por etapa', unidad: 'n', datos: f.por_etapa.map(e => ({ label: e.label, valor: e.n, color: e.id === 'contrato_firmado' ? '#0f9f7a' : '#2563eb' })) },
    periodo: `Al ${fCorta(ctx.hoy)}`, filtros: textoCategoria(p.categoria),
  };
}

// ------------------------------------------------------------------ 6. cobranza
const SITUACIONES = ['Cuotas atrasadas', '2.º pago vencido', 'Falta el pago a la firma', 'Falta el pago final', '2.º pago vence en 30 días o menos', 'Sin fecha de firma', 'Al día', 'Pagado completo'];
function hCobranza(ctx: Contexto, p: z.infer<typeof PARAMETROS.cobranza>): Respuesta {
  const lista = deCategoria(ctx.carga.socios, p.categoria);
  const c = cobranza(lista, ctx.carga.params, mediodia(ctx.hoy));
  const filas = reporteCobranza(lista, ctx.carga.params, mediodia(ctx.hoy)).slice(1).filter(f => f.length > 20);
  const alertas = new Set(SITUACIONES.slice(0, 4));
  const sit = SITUACIONES.map(s => ({ s, n: filas.filter(f => f[f.length - 1] === s).length })).filter(x => x.n);
  const atraso = c.cuotas_atrasadas.personas ? ` Hay cuotas atrasadas por ${usd(c.cuotas_atrasadas.monto)} (${num(c.cuotas_atrasadas.personas)} ${plural(c.cuotas_atrasadas.personas, 'persona', 'personas')}).` : '';
  return {
    herramienta: 'cobranza', titulo: p.categoria ? `Cobranza · ${ETIQUETA[p.categoria]}` : 'Cobranza',
    texto: `Se cobró ${usd(c.cobrado)} de ${usd(c.total_a_cobrar)} (${c.avance}%). Saldo por cobrar: ${usd(c.saldo)}. Este mes se cobraron ${usd(c.cobrado_mes)}.${atraso}`,
    voz: `Se cobró el ${P.porcentaje(c.avance)}: ${P.dolares(c.cobrado)}. Falta cobrar ${P.dolares(c.saldo)}. Este mes se cobraron ${P.dolares(c.cobrado_mes)}.`,
    cifras: [
      { label: 'Cobrado', valor: usd(c.cobrado), nota: `${c.avance}% de ${usd(c.total_a_cobrar)}` },
      { label: 'Saldo por cobrar', valor: usd(c.saldo) },
      { label: 'Cobrado este mes', valor: usd(c.cobrado_mes) },
      { label: 'Cuotas atrasadas', valor: usd(c.cuotas_atrasadas.monto), nota: `${num(c.cuotas_atrasadas.personas)} personas`, alerta: c.cuotas_atrasadas.personas > 0 },
      { label: '2.º pago vencido', valor: usd(c.segundo_vencido.monto), nota: `${num(c.segundo_vencido.personas)} personas`, alerta: c.segundo_vencido.personas > 0 },
      { label: 'Pago a la firma pendiente', valor: usd(c.firma_pendiente.monto), nota: `${num(c.firma_pendiente.personas)} con contrato firmado`, alerta: c.firma_pendiente.personas > 0 },
    ],
    grafico: { tipo: 'barras', titulo: 'Situación de cobro (personas)', unidad: 'n', datos: sit.map(x => ({ label: x.s, valor: x.n, color: alertas.has(x.s) ? '#c2410c' : '#2563eb' })) },
    periodo: `Al ${fCorta(ctx.hoy)} (incluye intereses de las cuotas)`, filtros: textoCategoria(p.categoria),
  };
}

// ------------------------------------------------------------------ 7. cobrado por mes
const mesesEntre = (desde: string, hasta: string) => (Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4))) * 12 + Number(hasta.slice(5, 7)) - Number(desde.slice(5, 7));
function hCobradoMes(ctx: Contexto, p: z.infer<typeof PARAMETROS.cobrado_por_mes>): Respuesta {
  const ym = ctx.hoy.slice(0, 7);
  const base = { herramienta: 'cobrado_por_mes' as const, titulo: 'Cobrado por mes', filtros: 'Pagos registrados, no anulados' };
  if (p.mes && p.mes > ym) return { ...base, texto: `${fMes(p.mes)} todavía no llega: no hay pagos registrados.`, voz: `${P.mes(p.mes)} todavía no llega.`, cifras: [], periodo: fMes(p.mes) };
  const n = p.mes ? Math.min(36, Math.max(p.meses ?? 6, mesesEntre(p.mes, ym) + 1)) : (p.meses ?? 6);
  const todos = cobradoPorMes(ctx.carga.socios, n, mediodia(ctx.hoy));
  // mes de hace más de 3 años: fuera de lo que se calcula (antes se caía con un error)
  if (p.mes && !todos.some(x => x.mes === p.mes)) return { ...base, texto: `No tengo pagos registrados de ${fMes(p.mes)}: puedo mostrar hasta 3 años atrás.`, voz: `No tengo pagos registrados de ${P.mes(p.mes)}.`, cifras: [], periodo: fMes(p.mes) };
  const ventana = p.mes ? todos.slice(Math.max(0, todos.findIndex(x => x.mes === p.mes) - 2), todos.findIndex(x => x.mes === p.mes) + 4) : todos;
  const grafico: Grafico = { tipo: 'barras', titulo: 'Pagos registrados por mes', unidad: 'usd', datos: ventana.map(x => ({ label: fMes(x.mes), valor: x.monto, color: !p.mes || x.mes === p.mes ? '#2563eb' : '#b8c4d6', nota: `${num(x.pagos)} pagos` })) };
  if (p.mes) {
    const m = todos.find(x => x.mes === p.mes)!;
    return {
      ...base, grafico, periodo: fMes(p.mes),
      texto: `En ${fMes(p.mes)} se ${plural(m.pagos, 'registró', 'registraron')} ${num(m.pagos)} ${plural(m.pagos, 'pago', 'pagos')} por ${usd(m.monto)}.`,
      voz: `En ${P.mes(p.mes)} se ${plural(m.pagos, 'registró', 'registraron')} ${P.entero(m.pagos)} ${plural(m.pagos, 'pago', 'pagos')} por ${P.dolares(m.monto)}.`,
      cifras: [{ label: 'Cobrado', valor: usd(m.monto) }, { label: 'Pagos', valor: num(m.pagos) }],
    };
  }
  const total = todos.reduce((a, x) => a + x.monto, 0), pagos = todos.reduce((a, x) => a + x.pagos, 0);
  return {
    ...base, grafico, periodo: `${fMes(todos[0].mes)} a ${fMes(ym)}`,
    texto: `En los últimos ${n} meses se registraron ${num(pagos)} pagos por ${usd(total)}.`,
    voz: `En los últimos ${P.entero(n)} meses se registraron ${P.entero(pagos)} pagos por ${P.dolares(total)}.`,
    cifras: [{ label: 'Cobrado', valor: usd(total) }, { label: 'Pagos', valor: num(pagos) }, ...todos.slice(-3).reverse().map(x => ({ label: fMes(x.mes), valor: usd(x.monto) }))],
  };
}

// ------------------------------------------------------------------ 8. cuotas esperadas
function hCuotas(ctx: Contexto, p: z.infer<typeof PARAMETROS.cuotas_esperadas>): Respuesta {
  const ym = ctx.hoy.slice(0, 7);
  const cron = reporteCronograma(ctx.carga.socios, ctx.carga.params).slice(1)
    .filter(f => typeof f[0] === 'string' && /^\d{2}\/\d{4}$/.test(f[0] as string))
    .map(f => ({ mes: `${(f[0] as string).slice(3)}-${(f[0] as string).slice(0, 2)}`, personas: Number(f[1]) || 0, monto: Number(f[2]) || 0 }));
  const base = { herramienta: 'cuotas_esperadas' as const, titulo: 'Cuotas esperadas', filtros: 'Cronograma de cuotas de la matriz (sin pagos a la firma ni de 3 meses)' };
  if (p.mes) {
    const m = cron.find(x => x.mes === p.mes);
    const i = cron.findIndex(x => x.mes === p.mes);
    const ventana = i >= 0 ? cron.slice(Math.max(0, i - 2), i + 4) : [];
    if (!m) return { ...base, texto: `No hay cuotas programadas en ${fMes(p.mes)}.`, voz: `No hay cuotas programadas en ${P.mes(p.mes)}.`, cifras: [], periodo: fMes(p.mes) };
    return {
      ...base, periodo: fMes(p.mes),
      texto: `En ${fMes(p.mes)} se esperan ${usd(m.monto)} en cuotas de ${num(m.personas)} ${plural(m.personas, 'persona', 'personas')}.`,
      voz: `En ${P.mes(p.mes)} se esperan ${P.dolares(m.monto)} en cuotas de ${P.entero(m.personas)} ${plural(m.personas, 'persona', 'personas')}.`,
      cifras: [{ label: 'Cuotas esperadas', valor: usd(m.monto) }, { label: 'Personas que pagan', valor: num(m.personas) }],
      grafico: { tipo: 'barras', titulo: 'Cuotas esperadas por mes', unidad: 'usd', datos: ventana.map(x => ({ label: fMes(x.mes), valor: x.monto, color: x.mes === p.mes ? '#2563eb' : '#b8c4d6', nota: `${num(x.personas)} personas` })) },
    };
  }
  const prox = cron.filter(x => x.mes >= ym).slice(0, p.meses ?? 6);
  if (!prox.length) return { ...base, texto: 'No hay cuotas programadas (faltan número de cuotas o fecha de inicio en las fichas).', voz: 'No hay cuotas programadas.', cifras: [], periodo: 'Próximos meses' };
  const total = prox.reduce((a, x) => a + x.monto, 0);
  return {
    ...base, periodo: `${fMes(prox[0].mes)} a ${fMes(prox[prox.length - 1].mes)}`,
    texto: `En los próximos ${prox.length} meses con cuotas se esperan ${usd(total)}. El primero, ${fMes(prox[0].mes)}: ${usd(prox[0].monto)} de ${num(prox[0].personas)} personas.`,
    voz: `En los próximos ${P.entero(prox.length)} meses con cuotas se esperan ${P.dolares(total)}.`,
    cifras: [{ label: 'Total esperado', valor: usd(total) }, ...prox.slice(0, 3).map(x => ({ label: fMes(x.mes), valor: usd(x.monto), nota: `${num(x.personas)} personas` }))],
    grafico: { tipo: 'barras', titulo: 'Cuotas esperadas por mes', unidad: 'usd', datos: prox.map(x => ({ label: fMes(x.mes), valor: x.monto, color: '#2563eb', nota: `${num(x.personas)} personas` })) },
  };
}

/** Ejecuta una herramienta ya validada. */
export function ejecutar(nombre: NombreHerramienta, params: any, ctx: Contexto): Respuesta {
  switch (nombre) {
    case 'ocupacion': return hOcupacion(ctx);
    case 'ocupacion_por_rubro': return hRubro(ctx, params);
    case 'variacion_ocupacion': return hVariacion(ctx, params);
    case 'ventas': return hVentas(ctx, params);
    case 'firmas': return hFirmas(ctx, params);
    case 'cobranza': return hCobranza(ctx, params);
    case 'cobrado_por_mes': return hCobradoMes(ctx, params);
    case 'cuotas_esperadas': return hCuotas(ctx, params);
  }
}
