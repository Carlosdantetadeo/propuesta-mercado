// Reportes descargables de la matriz (archivos CSV que abre Excel). Todos reciben la lista ya
// filtrada en pantalla (categoria, etapa, busqueda), asi que respetan el filtro elegido.
// Funciones puras: no tocan el DOM (se prueban en tests/unit/matriz.test.ts).
import { diaLima, sumarMeses, MESES_PLAZO_20 } from '../documentos/datos';
import { estadoCuenta, etiquetaConcepto, MEDIOS } from './pagos';
import { alertas, codigoOrden, cronograma, ETAPAS, etapa, etiquetaTipo, pctInicial, resumen, segundoTitular, TIPOS, type Parametros, type Socio } from './calculo';

export type Celda = string | number | null | undefined;
export type Tabla = { archivo: string; filas: Celda[][] };
export type IdReporte = 'matriz' | 'resumen' | 'cobranza' | 'cronograma' | 'firmas' | 'locales' | 'pagos';

export const REPORTES: { id: IdReporte; nombre: string; detalle: string }[] = [
  { id: 'matriz', nombre: 'Matriz completa', detalle: 'Una fila por persona: datos, locales, pagos, cuotas y pendientes.' },
  { id: 'resumen', nombre: 'Resumen por categoría', detalle: 'Socios A, B, C y compradores: personas, vendido, cobrado, saldo y cuotas.' },
  { id: 'cobranza', nombre: 'Cobranza', detalle: 'Qué falta pagar de cada persona: 2.º pago (firma + 3 meses), cuotas atrasadas y saldo.' },
  { id: 'cronograma', nombre: 'Cuotas por mes (todos)', detalle: 'Cuánto se espera cobrar cada mes sumando los cronogramas de todos.' },
  { id: 'firmas', nombre: 'Avance de firmas', detalle: 'Etapa de cada persona, cita, contrato firmado y qué le falta.' },
  { id: 'locales', nombre: 'Locales vendidos', detalle: 'Cada puesto con su titular, área, ubicación, rubro y precio.' },
  { id: 'pagos', nombre: 'Pagos registrados', detalle: 'Cada pago recibido (y los anulados, con su motivo), con fecha, concepto, medio y N° de operación.' },
];

const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
const fecha = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const siNo = (b: boolean) => (b ? 'SÍ' : 'NO');
const etiquetaEtapa = (s: Socio) => ETAPAS.find(e => e.id === etapa(s.firmas))!.label;
/** Socios primero (por N°), luego compradores (por N°). */
const ordenar = (l: Socio[]) => [...l].sort((a, b) => (+(a.tipo_socio === 'COMPRADOR') - +(b.tipo_socio === 'COMPRADOR')) || a.n_orden - b.n_orden);
const dia = (hoy: string) => hoy.slice(0, 10);
/** FECHA PAGO 3 MESES (col. BK del Excel): cita de firma + 3 meses. Sin cita o al contado no hay fecha. */
export const fechaPago3Meses = (s: { forma_pago: string; firmas: { cita_contrato: string | null } }) =>
  s.forma_pago === 'CONTADO' || !s.firmas.cita_contrato ? null : sumarMeses(diaLima(s.firmas.cita_contrato), MESES_PLAZO_20);

/** "TITULAR 1 Y TITULAR 2" cuando hay dos titulares. */
const titulares = (s: Socio) => s.nombre + (segundoTitular(s) ? ` Y ${segundoTitular(s)!.nombre}` : '');

// ------------------------------------------------------------------ 0. matriz completa
export function reporteMatriz(lista: Socio[], p: Parametros, hoyISO = new Date().toISOString()): Celda[][] {
  const cab = ['N° orden', 'Categoría', 'Nombre', 'DNI', 'Teléfono', 'Dirección', 'Distrito', 'Estado civil', 'Cónyuge', 'DNI cónyuge',
    'Cónyuge también titular', 'Segundo titular', 'DNI segundo titular', 'Forma de pago', 'Rubro', 'Locales', 'Precio total', 'Descuento', 'Precio final',
    'Pago anticipado', '% de cada pago (firma y 3 meses)', 'Pago a la firma del contrato', '2.º pago (máx. 3 meses)',
    'Fecha pago 3 meses (cita + 3 meses)', 'Monto a financiar / pago final', 'N° cuotas', 'Inicio cuotas', 'Cuota mensual', 'Total a pagar', 'Pagado', 'Saldo',
    'Cuotas atrasadas', 'Etapa', 'Pendientes'];
  return [cab, ...ordenar(lista).map(s => {
    const r = resumen(s, p), e = estadoCuenta(s, s.pagos ?? [], p, hoyISO);
    return [codigoOrden(s), etiquetaTipo(s.tipo_socio), s.nombre, s.dni, s.telefono, s.direccion, s.distrito, s.estado_civil,
      s.conyuge_nombre, s.conyuge_dni, s.conyuge_cotitular ? 'SÍ' : '', s.cocomprador_nombre, s.cocomprador_dni, s.forma_pago === 'CONTADO' ? 'AL CONTADO' : 'CUOTAS',
      s.rubro, s.locales.map(l => l.codigo).join(' / '), r.precio_total, s.descuento, r.precio_final, s.pago_anticipado,
      `${pctInicial(s.tipo_socio)}%`, s.contrato_10, s.pago_3_meses, fecha(fechaPago3Meses(s)), r.monto_financiar,
      s.forma_pago === 'CONTADO' ? '' : s.n_cuotas, fecha(s.inicio_cuotas), r.cuota_mensual || '', e.total_a_pagar, e.total_pagado, e.saldo,
      e.cuotas.atrasadas || '', etiquetaEtapa(s), alertas(s, p).join(' · ')];
  })];
}

// ------------------------------------------------------------------ 1. resumen por categoria
export function reporteResumen(lista: Socio[], p: Parametros, hoyISO = new Date().toISOString()): Celda[][] {
  const cab = ['Categoría', 'Personas', 'Locales', 'Precio total', 'Descuentos', 'Precio final (vendido)', 'Pago anticipado',
    'Pagos a la firma', '2.º pagos (máx. 3 meses)', 'Saldo a financiar / pago final', 'Total en cuotas (con intereses)',
    'Cuota mensual sumada', 'Total a pagar', 'Cobrado (anticipado + pagos registrados)', 'Saldo por cobrar', 'Cuotas atrasadas (USD)',
    'En cuotas', 'Al contado', 'Contrato firmado', 'Con pendientes'];
  const fila = (nombre: string, g: Socio[]): Celda[] => {
    const rs = g.map(s => resumen(s, p));
    const es = g.map(s => estadoCuenta(s, s.pagos ?? [], p, hoyISO));
    const suma = (f: (i: number) => number) => r2(g.reduce((a, _, i) => a + (f(i) || 0), 0));
    return [nombre, g.length, g.reduce((a, s) => a + s.locales.length, 0), suma(i => rs[i].precio_total), suma(i => g[i].descuento),
      suma(i => rs[i].precio_final), suma(i => g[i].pago_anticipado), suma(i => g[i].contrato_10), suma(i => g[i].pago_3_meses),
      suma(i => rs[i].monto_financiar), suma(i => rs[i].total_cuotas), suma(i => rs[i].cuota_mensual),
      suma(i => es[i].total_a_pagar), suma(i => es[i].total_pagado), suma(i => es[i].saldo), suma(i => es[i].cuotas.monto_atrasado),
      g.filter(s => s.forma_pago !== 'CONTADO').length, g.filter(s => s.forma_pago === 'CONTADO').length,
      g.filter(s => s.firmas.contrato_firmado).length, g.filter(s => alertas(s, p).length).length];
  };
  const filas = TIPOS.map(t => [etiquetaTipo(t), lista.filter(s => s.tipo_socio === t)] as const).filter(([, g]) => g.length);
  const sinTipo = lista.filter(s => !s.tipo_socio);
  if (sinTipo.length) filas.push(['Sin categoría', sinTipo]);
  return [cab, ...filas.map(([n, g]) => fila(n, g)), fila('TOTAL', lista), [],
    ['Nota: "cobrado" = pago anticipado de la ficha + pagos registrados no anulados. "Total a pagar" incluye los intereses de las cuotas.']];
}

// ------------------------------------------------------------------ 2. cobranza
/** Situacion de cobro de cada persona, de lo mas urgente a lo menos. Fecha de firma = cita del contrato. */
const SITUACIONES = ['Cuotas atrasadas', '2.º pago vencido', 'Falta el pago a la firma', 'Falta el pago final',
  '2.º pago vence en 30 días o menos', 'Sin fecha de firma', 'Al día', 'Pagado completo'] as const;

export function reporteCobranza(lista: Socio[], p: Parametros, hoyISO = new Date().toISOString()): Celda[][] {
  const hoy = dia(hoyISO);
  const cab = ['N° orden', 'Categoría', 'Nombre', 'Teléfono', 'Forma de pago', 'Etapa', 'Fecha de firma (cita)',
    'Pago a la firma', 'Pagado a la firma', 'Falta a la firma',
    'Fecha límite 2.º pago', '2.º pago', 'Pagado 2.º pago', 'Falta 2.º pago', 'Días para vencer',
    'Cuotas pagadas', 'Cuotas atrasadas', 'Monto atrasado', 'Próxima cuota', 'Vence',
    'Total pagado', 'Saldo', 'Situación'];
  const filas = lista.map(s => {
    const e = estadoCuenta(s, s.pagos ?? [], p, hoyISO);
    const contado = s.forma_pago === 'CONTADO';
    const firma = s.firmas.cita_contrato ? diaLima(s.firmas.cita_contrato) : null;
    const limite = firma && !contado && e.segundo.debe > 0 ? sumarMeses(firma, MESES_PLAZO_20) : null;
    const dias = limite ? Math.round((Date.parse(limite) - Date.parse(hoy)) / 86400000) : null;
    const falta = (t: { debe: number; pagado: number }) => r2(Math.max(0, t.debe - t.pagado));
    const firmo = s.firmas.contrato_firmado || (!!firma && firma <= hoy);
    const situacion: typeof SITUACIONES[number] =
      e.saldo <= 0.005 ? 'Pagado completo'
      : e.cuotas.atrasadas ? 'Cuotas atrasadas'
      : !e.segundo.completo && dias != null && dias < 0 ? '2.º pago vencido'
      : !e.firma.completo && firmo ? 'Falta el pago a la firma'
      : contado && !e.final.completo && firmo ? 'Falta el pago final'
      : !e.segundo.completo && dias != null && dias <= 30 ? '2.º pago vence en 30 días o menos'
      : !firma ? 'Sin fecha de firma' : 'Al día';
    const sig = e.cuotas.siguiente;
    return { s, limite, rango: SITUACIONES.indexOf(situacion), fila: [codigoOrden(s), etiquetaTipo(s.tipo_socio), titulares(s), s.telefono,
      contado ? 'AL CONTADO' : 'CUOTAS', etiquetaEtapa(s), fecha(firma),
      e.firma.debe, e.firma.pagado, falta(e.firma),
      fecha(limite), contado ? '' : e.segundo.debe, contado ? '' : e.segundo.pagado, contado ? '' : falta(e.segundo), dias ?? '',
      e.cuotas.n ? `${e.cuotas.pagadas} de ${e.cuotas.n}` : '', e.cuotas.atrasadas || '', e.cuotas.monto_atrasado || '',
      sig && e.cuotas.n ? `N° ${sig.n} · ${sig.monto}` : '', sig ? fecha(sig.vencimiento) : '',
      e.total_pagado, e.saldo, situacion] as Celda[] };
  });
  filas.sort((a, b) => a.rango - b.rango || (a.limite ?? '9999').localeCompare(b.limite ?? '9999')
    || (+(a.s.tipo_socio === 'COMPRADOR') - +(b.s.tipo_socio === 'COMPRADOR')) || a.s.n_orden - b.s.n_orden);
  return [cab, ...filas.map(f => f.fila), [],
    ['Nota: "pagado" = pagos registrados en la ficha (no anulados). Al contado, el pago a la firma es el 40% y luego el pago final.'],
    ['El 2.º pago vence 3 meses después de la cita de firma; sin cita registrada no hay fecha límite.']];
}

// ------------------------------------------------------------------ 3. cuotas por mes
export function reporteCronograma(lista: Socio[], p: Parametros): Celda[][] {
  const grupos = TIPOS.filter(t => lista.some(s => s.tipo_socio === t));
  const meses = new Map<string, { n: number; cuota: number; amort: number; interes: number; desg: number; portes: number; porTipo: Map<string, number> }>();
  let sinFecha = 0;
  for (const s of lista) {
    if (s.forma_pago === 'CONTADO') continue;
    const r = resumen(s, p);
    if (!(r.monto_financiar > 0) || !s.n_cuotas) continue;
    if (!s.inicio_cuotas) { sinFecha++; continue; }
    for (const f of cronograma(r.monto_financiar, s.n_cuotas, p, s.inicio_cuotas)) {
      const mes = f.vencimiento!.slice(0, 7);
      const m = meses.get(mes) ?? { n: 0, cuota: 0, amort: 0, interes: 0, desg: 0, portes: 0, porTipo: new Map() };
      m.n++; m.cuota += f.cuota; m.amort += f.amortizacion; m.interes += f.interes; m.desg += f.desgravamen; m.portes += f.portes;
      m.porTipo.set(s.tipo_socio ?? '', (m.porTipo.get(s.tipo_socio ?? '') ?? 0) + f.cuota);
      meses.set(mes, m);
    }
  }
  const cab = ['Mes', 'Personas que pagan', 'Total cuotas del mes', ...grupos.map(t => `Cuotas ${etiquetaTipo(t)}`),
    'Amortización (capital)', 'Interés', 'Seg. desgravamen', 'Portes', 'Acumulado'];
  let acum = 0;
  const filas = [...meses.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([mes, m]) => {
    acum += m.cuota;
    return [`${mes.slice(5)}/${mes.slice(0, 4)}`, m.n, r2(m.cuota), ...grupos.map(t => r2(m.porTipo.get(t) ?? 0)),
      r2(m.amort), r2(m.interes), r2(m.desg), r2(m.portes), r2(acum)];
  });
  const notas: Celda[][] = [[], ['Nota: solo cuotas mensuales (no incluye pagos a la firma ni de 3 meses). Las personas al contado no tienen cuotas.']];
  if (sinFecha) notas.push([`${sinFecha} persona(s) con cuotas sin fecha de inicio no están incluidas.`]);
  return [cab, ...filas, ...notas];
}

// ------------------------------------------------------------------ 4. avance de firmas
export function reporteFirmas(lista: Socio[], p: Parametros): Celda[][] {
  const cab = ['N° orden', 'Categoría', 'Nombre', 'Teléfono', 'Etapa', 'Anexo I enviado', 'Anexo I firmado', 'Cita programada',
    'Fecha y hora de cita', 'Nota de la cita', 'Contrato firmado', 'Letras pendientes', 'Documentos', 'Lo que falta completar'];
  return [cab, ...ordenar(lista).map(s => {
    const f = s.firmas, a = alertas(s, p);
    return [codigoOrden(s), etiquetaTipo(s.tipo_socio), titulares(s), s.telefono, etiquetaEtapa(s), siNo(f.anexo_enviado), siNo(f.anexo_firmado),
      siNo(f.programado || !!f.cita_contrato), f.cita_contrato ? `${fecha(f.cita_contrato)} ${f.cita_contrato.slice(11, 16)}` : '',
      f.cita_nota, siNo(f.contrato_firmado), f.letras_pendientes, a.length ? 'BLOQUEADOS' : 'LISTOS', a.join(' · ')];
  })];
}

// ------------------------------------------------------------------ 5. locales vendidos
export function reporteLocales(lista: Socio[]): Celda[][] {
  const cab = ['Puesto', 'Área (m²)', 'Coeficiente', 'Ubicación', 'Rubro', 'Precio', 'N° orden', 'Categoría', 'Titular', 'DNI',
    'Segundo titular', 'DNI segundo titular', 'Cónyuge (firma, no titular)', 'Forma de pago', 'Etapa'];
  const filas = lista.flatMap(s => s.locales.map(l => [l.codigo, l.area, l.coeficiente == null ? '' : `${(l.coeficiente * 100).toFixed(3)}%`,
    l.ubicacion, l.rubro || s.rubro, l.precio, codigoOrden(s), etiquetaTipo(s.tipo_socio), s.nombre, s.dni,
    segundoTitular(s)?.nombre, segundoTitular(s)?.dni, s.conyuge_cotitular ? '' : s.conyuge_nombre, s.forma_pago === 'CONTADO' ? 'AL CONTADO' : 'CUOTAS', etiquetaEtapa(s)] as Celda[]));
  // orden natural por puesto: A-9 antes que A-10
  filas.sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'es', { numeric: true }));
  const total = r2(lista.reduce((t, s) => t + s.locales.reduce((u, l) => u + (Number(l.precio) || 0), 0), 0));
  return [cab, ...filas, [], ['TOTAL', '', '', '', '', total, '', '', `${filas.length} locales`]];
}

// ------------------------------------------------------------------ 6. pagos registrados
export function reportePagos(lista: Socio[]): Celda[][] {
  const cab = ['Fecha', 'N° orden', 'Categoría', 'Nombre', 'Concepto', 'Monto', 'Medio', 'N° operación', 'Nota', 'Estado', 'Motivo de anulación',
    'Registrado el'];
  const filas = lista.flatMap(s => (s.pagos ?? []).map(x => ({ x, s })))
    .sort((a, b) => a.x.fecha.localeCompare(b.x.fecha) || a.x.creado_en.localeCompare(b.x.creado_en))
    .map(({ x, s }) => [fecha(x.fecha), codigoOrden(s), etiquetaTipo(s.tipo_socio), titulares(s), etiquetaConcepto(x.concepto, x.cuota_n), x.monto,
      MEDIOS.find(m => m.id === x.medio)?.label ?? x.medio, x.operacion, x.nota, x.anulado ? 'ANULADO' : 'VÁLIDO', x.anulado_motivo,
      `${fecha(x.creado_en)} ${new Date(x.creado_en).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' })}`] as Celda[]);
  const validos = lista.flatMap(s => (s.pagos ?? []).filter(x => !x.anulado));
  return [cab, ...filas, [], ['TOTAL VÁLIDO', '', '', '', `${validos.length} pagos`, r2(validos.reduce((a, x) => a + x.monto, 0))],
    ['Los anulados no suman. El pago anticipado de la ficha no aparece aquí (no es un pago registrado).']];
}

// ------------------------------------------------------------------ armado
export function reporte(id: IdReporte, lista: Socio[], p: Parametros, hoyISO = new Date().toISOString()): Tabla {
  const filas = id === 'matriz' ? reporteMatriz(lista, p, hoyISO) : id === 'resumen' ? reporteResumen(lista, p, hoyISO)
    : id === 'cobranza' ? reporteCobranza(lista, p, hoyISO) : id === 'cronograma' ? reporteCronograma(lista, p)
    : id === 'firmas' ? reporteFirmas(lista, p) : id === 'pagos' ? reportePagos(lista) : reporteLocales(lista);
  const nombre = id === 'matriz' ? 'matriz-socios' : `reporte-${id}`;
  return { archivo: `${nombre}-${dia(hoyISO)}.csv`, filas };
}

/** CSV para Excel en espanol: separador ";", BOM UTF-8 (tildes) y saltos CRLF. */
export function aCSV(filas: Celda[][]): string {
  const celda = (v: Celda) => { const s = String(v ?? ''); return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + filas.map(f => f.map(celda).join(';')).join('\r\n');
}
