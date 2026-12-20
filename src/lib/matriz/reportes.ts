// Reportes descargables de la matriz (archivos CSV que abre Excel). Todos reciben la lista ya
// filtrada en pantalla (categoria, etapa, busqueda), asi que respetan el filtro elegido.
// Funciones puras: no tocan el DOM (se prueban en tests/unit/matriz.test.ts).
import { sumarMeses, MESES_PLAZO_20 } from '../documentos/datos';
import { alertas, codigoOrden, cronograma, ETAPAS, etapa, etiquetaTipo, pctInicial, resumen, TIPOS, type Parametros, type Socio } from './calculo';

export type Celda = string | number | null | undefined;
export type Tabla = { archivo: string; filas: Celda[][] };
export type IdReporte = 'matriz' | 'resumen' | 'cobranza' | 'cronograma' | 'firmas' | 'locales';

export const REPORTES: { id: IdReporte; nombre: string; detalle: string }[] = [
  { id: 'matriz', nombre: 'Matriz completa', detalle: 'Una fila por persona: datos, locales, pagos, cuotas y pendientes.' },
  { id: 'resumen', nombre: 'Resumen por categoría', detalle: 'Socios A, B, C y compradores: personas, vendido, recibido, por cobrar y cuotas.' },
  { id: 'cobranza', nombre: 'Cobranza del 2.º pago', detalle: 'Fecha límite (firma + 3 meses) y monto, ordenado de lo más próximo a vencer.' },
  { id: 'cronograma', nombre: 'Cuotas por mes (todos)', detalle: 'Cuánto se espera cobrar cada mes sumando los cronogramas de todos.' },
  { id: 'firmas', nombre: 'Avance de firmas', detalle: 'Etapa de cada persona, cita, contrato firmado y qué le falta.' },
  { id: 'locales', nombre: 'Locales vendidos', detalle: 'Cada puesto con su titular, área, ubicación, rubro y precio.' },
];

const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
const fecha = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const siNo = (b: boolean) => (b ? 'SÍ' : 'NO');
const etiquetaEtapa = (s: Socio) => ETAPAS.find(e => e.id === etapa(s.firmas))!.label;
/** Socios primero (por N°), luego compradores (por N°). */
const ordenar = (l: Socio[]) => [...l].sort((a, b) => (+(a.tipo_socio === 'COMPRADOR') - +(b.tipo_socio === 'COMPRADOR')) || a.n_orden - b.n_orden);
const dia = (hoy: string) => hoy.slice(0, 10);

// ------------------------------------------------------------------ 0. matriz completa
export function reporteMatriz(lista: Socio[], p: Parametros): Celda[][] {
  const cab = ['N° orden', 'Categoría', 'Nombre', 'DNI', 'Teléfono', 'Dirección', 'Distrito', 'Estado civil', 'Cónyuge', 'DNI cónyuge',
    'Co-comprador', 'DNI co-comprador', 'Forma de pago', 'Rubro', 'Locales', 'Precio total', 'Descuento', 'Precio final',
    'Pago anticipado', '% de cada pago (firma y 3 meses)', 'Pago a la firma del contrato', '2.º pago (máx. 3 meses)',
    'Monto a financiar / pago final', 'N° cuotas', 'Inicio cuotas', 'Cuota mensual', 'Etapa', 'Pendientes'];
  return [cab, ...ordenar(lista).map(s => {
    const r = resumen(s, p);
    return [codigoOrden(s), etiquetaTipo(s.tipo_socio), s.nombre, s.dni, s.telefono, s.direccion, s.distrito, s.estado_civil,
      s.conyuge_nombre, s.conyuge_dni, s.cocomprador_nombre, s.cocomprador_dni, s.forma_pago === 'CONTADO' ? 'AL CONTADO' : 'CUOTAS',
      s.rubro, s.locales.map(l => l.codigo).join(' / '), r.precio_total, s.descuento, r.precio_final, s.pago_anticipado,
      `${pctInicial(s.tipo_socio)}%`, s.contrato_10, s.pago_3_meses, r.monto_financiar,
      s.forma_pago === 'CONTADO' ? '' : s.n_cuotas, fecha(s.inicio_cuotas), r.cuota_mensual || '', etiquetaEtapa(s), alertas(s, p).join(' · ')];
  })];
}

// ------------------------------------------------------------------ 1. resumen por categoria
export function reporteResumen(lista: Socio[], p: Parametros): Celda[][] {
  const cab = ['Categoría', 'Personas', 'Locales', 'Precio total', 'Descuentos', 'Precio final (vendido)', 'Pago anticipado (recibido)',
    'Pagos a la firma', '2.º pagos (máx. 3 meses)', 'Saldo a financiar / pago final', 'Total en cuotas (con intereses)',
    'Cuota mensual sumada', 'En cuotas', 'Al contado', 'Contrato firmado', 'Con pendientes'];
  const fila = (nombre: string, g: Socio[]): Celda[] => {
    const rs = g.map(s => resumen(s, p));
    const suma = (f: (i: number) => number) => r2(g.reduce((a, _, i) => a + (f(i) || 0), 0));
    return [nombre, g.length, g.reduce((a, s) => a + s.locales.length, 0), suma(i => rs[i].precio_total), suma(i => g[i].descuento),
      suma(i => rs[i].precio_final), suma(i => g[i].pago_anticipado), suma(i => g[i].contrato_10), suma(i => g[i].pago_3_meses),
      suma(i => rs[i].monto_financiar), suma(i => rs[i].total_cuotas), suma(i => rs[i].cuota_mensual),
      g.filter(s => s.forma_pago !== 'CONTADO').length, g.filter(s => s.forma_pago === 'CONTADO').length,
      g.filter(s => s.firmas.contrato_firmado).length, g.filter(s => alertas(s, p).length).length];
  };
  const filas = TIPOS.map(t => [etiquetaTipo(t), lista.filter(s => s.tipo_socio === t)] as const).filter(([, g]) => g.length);
  const sinTipo = lista.filter(s => !s.tipo_socio);
  if (sinTipo.length) filas.push(['Sin categoría', sinTipo]);
  return [cab, ...filas.map(([n, g]) => fila(n, g)), fila('TOTAL', lista), [],
    ['Nota: "recibido" es solo el pago anticipado registrado en la matriz; los pagos posteriores no se registran aquí.']];
}

// ------------------------------------------------------------------ 2. cobranza del 2.o pago
/** Fecha de firma: la cita del contrato registrada en el proceso de firma. */
export function reporteCobranza(lista: Socio[], p: Parametros, hoyISO = new Date().toISOString()): Celda[][] {
  const hoy = dia(hoyISO);
  const cab = ['N° orden', 'Categoría', 'Nombre', 'Teléfono', 'Forma de pago', 'Etapa', 'Fecha de firma (cita)', '% de cada pago',
    'Pago a la firma', 'Fecha límite 2.º pago', '2.º pago', 'Días para vencer', 'Situación', 'Saldo después del 2.º pago'];
  const filas = lista.filter(s => s.forma_pago === 'CONTADO' || s.pago_3_meses > 0).map(s => {
    const firma = s.firmas.cita_contrato ? dia(s.firmas.cita_contrato) : null;
    const contado = s.forma_pago === 'CONTADO';
    // al contado ambos pagos se hacen a la firma
    const limite = firma ? (contado ? firma : sumarMeses(firma, MESES_PLAZO_20)) : null;
    const dias = limite ? Math.round((Date.parse(limite) - Date.parse(hoy)) / 86400000) : null;
    const situacion = !limite ? 'Sin fecha de firma' : dias! < 0 ? 'Venció: verificar si pagó' : dias! <= 30 ? 'Vence en 30 días o menos' : 'Al día';
    return { limite, fila: [codigoOrden(s), etiquetaTipo(s.tipo_socio), s.nombre, s.telefono, contado ? 'AL CONTADO (todo a la firma)' : 'CUOTAS',
      etiquetaEtapa(s), fecha(firma), `${pctInicial(s.tipo_socio)}%`, s.contrato_10, fecha(limite), s.pago_3_meses,
      dias ?? '', situacion, resumen(s, p).monto_financiar] as Celda[], s };
  });
  filas.sort((a, b) => (a.limite ?? '9999') < (b.limite ?? '9999') ? -1 : (a.limite ?? '9999') > (b.limite ?? '9999') ? 1
    : (+(a.s.tipo_socio === 'COMPRADOR') - +(b.s.tipo_socio === 'COMPRADOR')) || a.s.n_orden - b.s.n_orden);
  return [cab, ...filas.map(f => f.fila), [],
    ['Nota: la matriz no registra si el pago ya se hizo; este reporte muestra lo programado. Sin cita de firma no hay fecha límite.']];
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
    return [codigoOrden(s), etiquetaTipo(s.tipo_socio), s.nombre, s.telefono, etiquetaEtapa(s), siNo(f.anexo_enviado), siNo(f.anexo_firmado),
      siNo(f.programado || !!f.cita_contrato), f.cita_contrato ? `${fecha(f.cita_contrato)} ${f.cita_contrato.slice(11, 16)}` : '',
      f.cita_nota, siNo(f.contrato_firmado), f.letras_pendientes, a.length ? 'BLOQUEADOS' : 'LISTOS', a.join(' · ')];
  })];
}

// ------------------------------------------------------------------ 5. locales vendidos
export function reporteLocales(lista: Socio[]): Celda[][] {
  const cab = ['Puesto', 'Área (m²)', 'Coeficiente', 'Ubicación', 'Rubro', 'Precio', 'N° orden', 'Categoría', 'Titular', 'DNI',
    'Co-titular (cónyuge o co-comprador)', 'Forma de pago', 'Etapa'];
  const filas = lista.flatMap(s => s.locales.map(l => [l.codigo, l.area, l.coeficiente == null ? '' : `${(l.coeficiente * 100).toFixed(3)}%`,
    l.ubicacion, l.rubro || s.rubro, l.precio, codigoOrden(s), etiquetaTipo(s.tipo_socio), s.nombre, s.dni,
    s.conyuge_nombre || s.cocomprador_nombre, s.forma_pago === 'CONTADO' ? 'AL CONTADO' : 'CUOTAS', etiquetaEtapa(s)] as Celda[]));
  // orden natural por puesto: A-9 antes que A-10
  filas.sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'es', { numeric: true }));
  const total = r2(lista.reduce((t, s) => t + s.locales.reduce((u, l) => u + (Number(l.precio) || 0), 0), 0));
  return [cab, ...filas, [], ['TOTAL', '', '', '', '', total, '', '', `${filas.length} locales`]];
}

// ------------------------------------------------------------------ armado
export function reporte(id: IdReporte, lista: Socio[], p: Parametros, hoyISO = new Date().toISOString()): Tabla {
  const filas = id === 'matriz' ? reporteMatriz(lista, p) : id === 'resumen' ? reporteResumen(lista, p)
    : id === 'cobranza' ? reporteCobranza(lista, p, hoyISO) : id === 'cronograma' ? reporteCronograma(lista, p)
    : id === 'firmas' ? reporteFirmas(lista, p) : reporteLocales(lista);
  const nombre = id === 'matriz' ? 'matriz-socios' : `reporte-${id}`;
  return { archivo: `${nombre}-${dia(hoyISO)}.csv`, filas };
}

/** CSV para Excel en espanol: separador ";", BOM UTF-8 (tildes) y saltos CRLF. */
export function aCSV(filas: Celda[][]): string {
  const celda = (v: Celda) => { const s = String(v ?? ''); return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + filas.map(f => f.map(celda).join(';')).join('\r\n');
}
