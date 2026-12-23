// Tablero /admin/indicadores. NO es parte de Gestion (ni matriz ni asesores): solo cuentas con
// perfiles.ver_indicadores. Los datos llegan sin informacion personal por la funcion
// indicadores_datos() (202612230001/0002). Los calculos estan en ./calculo (funciones puras).
// Fuentes: ocupabilidad = plano (app) + tablas de mercado de Johana; el resto = matriz de socios.
import { supabase } from '../supabase';
import { DemoRepo, pagoDesdeFila, socioDesdeVista, numParams, type PuestoRef } from '../matriz/repo';
import type { Parametros, Socio } from '../matriz/calculo';
import { diaLima } from '../documentos/datos';
import { aCSV, reporteCobranza, reporteCronograma, reporteResumen } from '../matriz/reportes';
import {
  cambiosPorFecha, cobradoPorMes, cobranza, conciliarPlanoMatriz, conciliarTablaPlano, contar, ESTADOS, firmas, inicioMes,
  ocupacion, pct, porRubro, restarDias, serie, TIPOS_CAMBIO, variacion, ventas,
  type CambioTabla, type Foto, type IdEstado,
} from './calculo';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on = true) => { $(id).hidden = !on; };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const num = (n: number) => n.toLocaleString('es-PE');
const usd = (n: number) => '$ ' + Math.round(n).toLocaleString('es-PE');
const signo = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0');
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fCorta = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]}`;
const fMes = (ym: string) => `${MESES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;

/** Color por estado: sigue a la entidad, nunca al orden (validado: CVD y vision normal pasan). */
const COLOR: Record<IdEstado, string> = { vendidos: '#2563eb', disponibles: '#ea7a1f', bloqueados: '#0f9f7a', separados: '#d4a017' };

// Tablas de Johana de diciembre (solo para el modo demostracion, sin base de datos).
const TABLAS_DEMO: Foto[] = ([
  ['03', 673, 336, 0], ['04', 668, 341, 0], ['05', 669, 340, 0], ['07', 665, 344, 0], ['11', 654, 355, 0], ['14', 645, 364, 0],
  ['15', 643, 366, 0], ['16', 636, 373, 0], ['17', 547, 395, 67], ['19', 550, 392, 67], ['21', 539, 403, 67], ['22', 523, 419, 67],
] as const).map(([d, v, di, b]) => ({ fecha: `2026-12-${d}`, total: 1009, vendidos: v, disponibles: di, separados: 0, bloqueados: b }));

type Datos = { socios: Socio[]; puestos: PuestoRef[]; params: Parametros };
let carga: Datos;
let historial: Foto[] = [];          // fotos diarias del plano (ocupacion_diaria)
let tablas: (Foto & { archivo?: string })[] = [];   // una por tabla de Johana
let tablaPuestos: { codigo: string; estado: string }[] = []; // estado por puesto en la ultima tabla
let cambios: CambioTabla[] = [];
let liberaciones: { fecha: string; codigo: string; antes: string }[] | null = []; // null: falta la migracion 0004
let titularidadesMes = 0;
let rango: 'mes' | '30' | 'todo' = 'mes';
let fuente: 'tablas' | 'plano' = 'tablas';
let verTabla = false;
let hoy = diaLima(new Date().toISOString());

// ------------------------------------------------------------------ arranque
async function iniciar() {
  if (!supabase) {
    show('demo-banner');
    carga = await new DemoRepo().cargar();
    // inventario ficticio con el mismo reparto que la ultima tabla del informe (523 / 419 / 67)
    const rubros = ['ABARROTES', 'FRUTAS', 'VERDURAS', 'CARNE', 'POLLO', 'PATIO DE COMIDAS', 'SERVICIOS'];
    carga.puestos = Array.from({ length: 1009 }, (_, i) => ({
      codigo: `D-${i + 1}`, area: 9, precio: 66000, rubro: rubros[i % 7],
      estado: i % 15 === 0 && i < 1005 ? 'bloqueado' : (i * 37) % 100 < 56 ? 'vendido' : 'disponible',
    }));
    hoy = '2026-12-22';
    tablas = TABLAS_DEMO;
    historial = [{ fecha: '2026-12-21', ...contar(carga.puestos), vendidos: contar(carga.puestos).vendidos + 3, disponibles: contar(carga.puestos).disponibles - 3 }];
    tablaPuestos = carga.puestos.map((p, i) => ({ codigo: p.codigo, estado: i % 97 === 5 ? 'vendido' : p.estado }));
    cambios = [
      { fecha: '2026-12-22', codigo: 'D-12', tipo: 'liberado' }, { fecha: '2026-12-22', codigo: 'D-40', tipo: 'liberado' },
      { fecha: '2026-12-21', codigo: 'D-101', tipo: 'cambio_titular' }, { fecha: '2026-12-21', codigo: 'D-102', tipo: 'cambio_titular' },
      { fecha: '2026-12-17', codigo: 'D-300', tipo: 'bloqueado' }, { fecha: '2026-12-11', codigo: 'D-147', tipo: 'vendido' },
    ];
    liberaciones = [
      { fecha: '2026-12-22', codigo: 'D-12', antes: 'vendido' }, { fecha: '2026-12-22', codigo: 'D-40', antes: 'vendido' },
      { fecha: '2026-12-22', codigo: 'D-77', antes: 'separado' }, { fecha: '2026-12-18', codigo: 'D-210', antes: 'vendido' },
    ];
    return pintarTodo('Demostración');
  }
  const { data } = await supabase.auth.getSession();
  if (data.session) return entrar();
  show('login');
}

async function entrar() {
  const sb = supabase!;
  const uid = (await sb.auth.getUser()).data.user?.id;
  const { data: perfil } = await sb.from('perfiles').select('nombre,rol,ver_indicadores').eq('id', uid!).maybeSingle();
  if (!perfil?.ver_indicadores) return negar('Tu cuenta no tiene acceso al tablero de indicadores.');
  show('login', false); show('dash');
  // enlace a Tablas de mercado (202612230003); consulta aparte: si la migracion falta, no afecta
  show('link-puestos', perfil.rol === 'admin');
  sb.from('perfiles').select('subir_tablas').eq('id', uid!).maybeSingle().then(({ data: t }) => show('link-tablas', !!(t as any)?.subir_tablas));
  try {
    const [d, lib, h] = await Promise.all([
      sb.rpc('indicadores_datos'),
      sb.rpc('indicadores_liberaciones'),
      sb.from('ocupacion_diaria').select('fecha,total,vendidos,disponibles,separados,bloqueados,origen').order('fecha'),
    ]);
    if (d.error) throw new Error(d.error.code === '42501' ? 'Tu cuenta no tiene acceso al tablero de indicadores.' : d.error.message);
    if (h.error) throw new Error(h.error.message);
    const r = d.data as any;
    if (!r.params) throw new Error('Faltan los parámetros de la matriz.');
    carga = {
      params: numParams(r.params),
      puestos: (r.puestos || []).map((p: any) => ({ ...p, area: p.area == null ? null : Number(p.area), precio: p.precio == null ? null : Number(p.precio) })),
      socios: (r.socios || []).map((x: any) => ({ ...socioDesdeVista(x), pagos: (x.pagos || []).map(pagoDesdeFila) })),
    };
    historial = ((h.data || []) as Foto[]).filter(f => f.origen !== 'historico');
    if (!r.tablas) {
      const e = $('load-err');
      e.textContent = 'Falta aplicar en Supabase la migración 202612230002_ocupacion_tablas_johana.sql: todavía no se ven las tablas de Johana ni la conciliación con ellas.';
      e.hidden = false;
      fuente = 'plano';
    }
    tablas = r.tablas || [];
    tablaPuestos = r.tabla_puestos || [];
    cambios = r.cambios || [];
    titularidadesMes = Number(r.titularidades_mes) || 0;
    liberaciones = lib.error ? null : ((lib.data as any) || []);
    pintarTodo(perfil.nombre || 'Indicadores');
  } catch (e: any) {
    const msg = String(e?.message || e);
    const el = $('load-err');
    el.textContent = /indicadores_datos|ocupacion_diaria|ver_indicadores/.test(msg)
      ? 'Falta aplicar en Supabase el script del tablero (202612230001_indicadores_ocupacion.sql).'
      : 'No se pudieron cargar los indicadores: ' + msg;
    el.hidden = false;
  }
}

async function negar(msg: string) {
  await supabase!.auth.signOut();
  show('dash', false); show('login');
  const e = $('login-err'); e.textContent = msg; e.hidden = false;
}

function pintarTodo(nombre: string) {
  show('dash');
  $('who').textContent = nombre;
  pintarHoyPlano();
  pintarOcupacion();
  pintarCambios();
  pintarLiberaciones();
  pintarRubros();
  pintarConciliacion();
  pintarVentas();
  pintarFirmas();
  pintarCobranza();
  document.querySelectorAll('#fuente-graf button').forEach(x => x.classList.toggle('on', (x as HTMLElement).dataset.f === fuente));
  $('pie').textContent = `Datos al ${fCorta(hoy)} ${hoy.slice(0, 4)} · se recalculan al abrir la página.`;
}

// ------------------------------------------------------------------ ocupabilidad
const desdeRango = () => (rango === 'mes' ? inicioMes(hoy) : rango === '30' ? restarDias(hoy, 30) : null);
/** Serie del grafico segun la fuente elegida. Cada fuente va sola: no se mezclan en una misma linea. */
const serieActual = (): Foto[] => {
  const desde = desdeRango();
  return fuente === 'plano'
    ? serie(historial, contar(carga.puestos), hoy, desde)
    : [...tablas].sort((a, b) => a.fecha.localeCompare(b.fecha)).filter(f => !desde || f.fecha >= desde);
};

/** Tarjetas de arriba: estado de HOY en el plano (app). */
function pintarHoyPlano() {
  const c = contar(carga.puestos), o = ocupacion(c);
  $('oc-titular').innerHTML = `Hoy, según el plano de la app, el mercado está <b>${o}%</b> ocupado: ${num(c.vendidos)} de ${num(c.total)} puestos.`;
  const tile = (id: IdEstado, label: string) =>
    `<div class="stat ind-stat" style="--c:${COLOR[id]}"><span>${label}</span><b>${num(c[id])}</b><small>${pct(c[id], c.total)}% del total</small></div>`;
  $('oc-stats').innerHTML =
    `<div class="stat ind-stat hero"><span>% ocupado hoy (plano)</span><b>${o}%</b><small>${num(c.vendidos)} de ${num(c.total)} puestos</small></div>` +
    tile('vendidos', 'Ocupados (vendidos)') + tile('disponibles', 'Disponibles') + tile('separados', 'Separados') + tile('bloqueados', 'Bloqueados');
}

function pintarOcupacion() {
  const s = serieActual();
  const nombreFuente = fuente === 'tablas' ? 'Según las tablas de Johana' : 'Según el plano de la app';
  $('graf-fuente').innerHTML = fuente === 'tablas'
    ? `<b>Fuente:</b> tablas de mercado de Johana (carpeta "trabajo JOHANA mejorado"), un punto por cada tabla. Los puestos ELIMINADOS no cuentan en el total. ${tablas.length ? `Última tabla: ${fCorta(tablas[tablas.length - 1].fecha)}.` : ''}`
    : '<b>Fuente:</b> plano de la app. Se guarda una foto cada día que cambia el estado de algún puesto; el último punto es el estado de hoy.';
  if (!s.length) {
    $('graf-titular').textContent = `${nombreFuente}: no hay datos en este periodo.`;
    $('oc-leyenda').innerHTML = ''; $('oc-grafico').innerHTML = '<div class="empty">Sin datos en este periodo. Prueba con "Todo".</div>';
    $('oc-tabla').innerHTML = ''; return;
  }
  const v = variacion(s)!;
  const [o0, o1] = v.ocupacion;
  $('graf-titular').innerHTML = s.length < 2
    ? `${nombreFuente}, al ${fCorta(v.fin.fecha)} la ocupación es <b>${o1}%</b>.`
    : `${nombreFuente}, del ${fCorta(v.inicio.fecha)} al ${fCorta(v.fin.fecha)} la ocupación ${o1 < o0 ? 'bajó' : o1 > o0 ? 'subió' : 'se mantuvo'} ${o1 === o0 ? `en <b>${o1}%</b>` : `de <b>${o0}%</b> a <b>${o1}%</b>`}: ` +
      `${signo(v.delta.vendidos)} ocupados, ${signo(v.delta.disponibles)} disponibles${v.delta.bloqueados ? `, ${signo(v.delta.bloqueados)} bloqueados` : ''}.`;

  const series = ESTADOS.filter(e => e.id !== 'separados' || s.some(f => f.separados > 0));
  $('oc-leyenda').innerHTML = series.map(e => `<span><i style="background:${COLOR[e.id]}"></i>${e.label}</span>`).join('');
  graficoLineas($('oc-grafico'), s, series.map(e => e.id));
  $('oc-tabla').innerHTML = `<table><thead><tr><th>Fecha</th>${ESTADOS.map(e => `<th class="num">${e.label}</th>`).join('')}<th class="num">Total</th><th class="num">% ocupado</th>${fuente === 'tablas' ? '<th>Archivo</th>' : ''}</tr></thead><tbody>` +
    [...s].reverse().map(f => `<tr><td>${fCorta(f.fecha)} ${f.fecha.slice(0, 4)}${fuente === 'plano' && f.fecha === hoy ? ' <span class="faint">(hoy)</span>' : ''}</td>${ESTADOS.map(e => `<td class="num">${num(f[e.id])}</td>`).join('')}<td class="num">${num(f.total)}</td><td class="num"><b>${ocupacion(f)}%</b></td>${fuente === 'tablas' ? `<td class="faint">${esc((f as any).archivo || '')}</td>` : ''}</tr>`).join('') +
    '</tbody></table>';
  show('oc-tabla', verTabla);
  $('btn-tabla').textContent = verTabla ? 'Ocultar tabla' : 'Ver tabla';
  $('btn-tabla').setAttribute('aria-pressed', String(verTabla));
}

// Color de cada tipo de cambio (mismos colores del grafico: vendido azul, liberado naranja, bloqueado verde).
const COLOR_CAMBIO: Partial<Record<string, string>> = { vendido: '#2563eb', liberado: '#ea7a1f', bloqueado: '#0f9f7a', desbloqueado: '#0f9f7a', separado: '#d4a017' };
const FRASE_CAMBIO: Record<string, [string, string]> = {
  vendido: ['puesto vendido', 'puestos vendidos'], liberado: ['puesto liberado', 'puestos liberados'],
  cambio_titular: ['cambio de titular', 'cambios de titular'], bloqueado: ['puesto bloqueado', 'puestos bloqueados'],
  desbloqueado: ['puesto desbloqueado', 'puestos desbloqueados'], separado: ['puesto separado', 'puestos separados'],
  eliminado: ['puesto eliminado', 'puestos eliminados'], restaurado: ['puesto restaurado', 'puestos restaurados'],
};

/** Un renglon por tabla: que cambio respecto de la anterior, en palabras, y los puestos al desplegar. */
function pintarCambios() {
  const filas = cambiosPorFecha(cambios, desdeRango());
  $('cambios-nota').textContent = rango === 'todo' ? 'todas las tablas' : rango === 'mes' ? 'este mes' : 'últimos 30 días';
  if (!filas.length) { $('oc-cambios').innerHTML = `<div class="empty">${tablas.length ? 'Sin cambios en este periodo.' : 'Todavía no se cargaron las tablas de Johana.'}</div>`; return; }
  $('oc-cambios').innerHTML = filas.map(f => {
    const tipos = TIPOS_CAMBIO.filter(t => f.por_tipo[t.id]?.length);
    const chips = tipos.map(t => { const k = f.por_tipo[t.id]!.length; return `<span class="chip-cambio"><i style="background:${COLOR_CAMBIO[t.id] ?? '#8a948f'}"></i><b>${num(k)}</b> ${FRASE_CAMBIO[t.id][k === 1 ? 0 : 1]}</span>`; }).join('');
    const det = tipos.map(t => `<div class="cd-tipo"><span>${t.label}</span>${codigos(f.por_tipo[t.id]!)}</div>`).join('');
    return `<div class="cambio-dia"><div class="cd-fecha">Tabla del <b>${fCorta(f.fecha)}</b></div><div class="cd-chips">${chips}</div>
      <details><summary>Ver puestos</summary>${det}</details></div>`;
  }).join('');
}

/** Puestos liberados en el plano (auditoria): un renglon por dia, en el periodo elegido. */
function pintarLiberaciones() {
  const el = $('oc-liberados');
  $('lib-nota').textContent = rango === 'todo' ? 'todo el historial' : rango === 'mes' ? 'este mes' : 'últimos 30 días';
  if (liberaciones === null) { el.innerHTML = '<div class="empty">Falta aplicar en Supabase la migración 202612230004_indicadores_liberaciones.sql.</div>'; return; }
  const desde = desdeRango();
  const dias = new Map<string, { vendido: string[]; separado: string[] }>();
  for (const l of liberaciones) {
    if (desde && l.fecha < desde) continue;
    const d = dias.get(l.fecha) ?? { vendido: [], separado: [] };
    (l.antes === 'vendido' ? d.vendido : d.separado).push(l.codigo);
    dias.set(l.fecha, d);
  }
  if (!dias.size) { el.innerHTML = '<div class="empty">No se liberó ningún puesto en este periodo.</div>'; return; }
  const totV = [...dias.values()].reduce((a, d) => a + d.vendido.length, 0);
  const totS = [...dias.values()].reduce((a, d) => a + d.separado.length, 0);
  const chip = (n: number, color: string, uno: string, varios: string) => n ? `<span class="chip-cambio"><i style="background:${color}"></i><b>${num(n)}</b> ${n === 1 ? uno : varios}</span>` : '';
  el.innerHTML = `<div class="lib-total">${chip(totV, '#ea7a1f', 'puesto vendido liberado', 'puestos vendidos liberados')}${chip(totS, '#d4a017', 'separación liberada', 'separaciones liberadas')}<span class="faint">en total</span></div>` +
    [...dias].sort(([a], [b]) => b.localeCompare(a)).map(([f, d]) => `<div class="cambio-dia"><div class="cd-fecha"><b>${fCorta(f)}</b></div>
      <div class="cd-chips">${chip(d.vendido.length, '#ea7a1f', 'puesto vendido liberado', 'puestos vendidos liberados')}${chip(d.separado.length, '#d4a017', 'separación liberada', 'separaciones liberadas')}</div>
      <details><summary>Ver puestos</summary>${d.vendido.length ? `<div class="cd-tipo"><span>Estaban vendidos</span>${codigos(d.vendido)}</div>` : ''}${d.separado.length ? `<div class="cd-tipo"><span>Estaban separados</span>${codigos(d.separado)}</div>` : ''}</details></div>`).join('');
}

/** Grafico de lineas en SVG: eje de tiempo real, etiquetas al final de cada linea y tooltip con cruz. */
function graficoLineas(el: HTMLElement, s: Foto[], ids: IdEstado[]) {
  const W = Math.max(320, el.clientWidth || 900), H = 320;
  const m = { t: 14, r: W < 560 ? 92 : 132, b: 30, l: 44 };
  const t0 = Date.parse(s[0].fecha), t1 = Date.parse(s[s.length - 1].fecha);
  const x = (f: string) => (t1 === t0 ? m.l + (W - m.l - m.r) / 2 : m.l + ((Date.parse(f) - t0) / (t1 - t0)) * (W - m.l - m.r));
  const maxV = Math.max(10, ...s.flatMap(f => ids.map(id => f[id])));
  const paso = [50, 100, 200, 250, 500].find(p => maxV / p <= 6) ?? 1000;
  const yMax = Math.ceil(maxV / paso) * paso;
  const y = (n: number) => m.t + (1 - n / yMax) * (H - m.t - m.b);
  const marcas = Array.from({ length: yMax / paso + 1 }, (_, i) => i * paso);

  // etiquetas del eje x sin encimarse
  const xs: string[] = []; let ultX = -1e9;
  for (const f of s) { const px = x(f.fecha); if (px - ultX >= 46) { xs.push(f.fecha); ultX = px; } }

  // etiquetas finales separadas al menos 16px
  const fin = s[s.length - 1];
  const etq = ids.map(id => ({ id, y: y(fin[id]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < etq.length; i++) if (etq[i].y - etq[i - 1].y < 16) etq[i].y = etq[i - 1].y + 16;
  // que no bajen hasta las fechas del eje: se empujan hacia arriba desde la ultima
  const piso = H - m.b - 4;
  for (let i = etq.length - 1; i >= 0; i--) {
    const lim = i === etq.length - 1 ? piso : etq[i + 1].y - 16;
    if (etq[i].y > lim) etq[i].y = lim;
  }
  const etiqueta = (id: IdEstado) => ESTADOS.find(e => e.id === id)!.label;

  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-hidden="true">
    ${marcas.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${m.l - 8}" y="${y(v) + 4}" class="eje" text-anchor="end">${num(v)}</text>`).join('')}
    ${xs.map(f => `<text x="${x(f)}" y="${H - 8}" class="eje" text-anchor="middle">${fCorta(f)}</text>`).join('')}
    ${ids.map(id => `<polyline fill="none" stroke="${COLOR[id]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${s.map(f => `${x(f.fecha)},${y(f[id])}`).join(' ')}"/>`).join('')}
    ${ids.map(id => s.map(f => `<circle cx="${x(f.fecha)}" cy="${y(f[id])}" r="4" fill="${COLOR[id]}" stroke="#fff" stroke-width="2"/>`).join('')).join('')}
    ${etq.map(e => `<text x="${x(fin.fecha) + 10}" y="${e.y + 4}" class="fin">${etiqueta(e.id)}: <tspan font-weight="800">${num(fin[e.id])}</tspan></text>`).join('')}
    <line id="cruz" y1="${m.t}" y2="${H - m.b}" class="cruz" visibility="hidden"/>
    <rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent" class="zona"/>
  </svg>`;

  const svg = el.querySelector('svg')!, cruz = svg.querySelector<SVGLineElement>('#cruz')!, tip = $('tip');
  const mover = (ev: PointerEvent) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    const f = s.reduce((a, b) => (Math.abs(x(b.fecha) - px) < Math.abs(x(a.fecha) - px) ? b : a));
    cruz.setAttribute('x1', String(x(f.fecha))); cruz.setAttribute('x2', String(x(f.fecha))); cruz.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${fCorta(f.fecha)} ${f.fecha.slice(0, 4)} · ${fuente === 'tablas' ? 'tabla de Johana' : 'plano'}</b>` +
      ids.map(id => `<div><i style="background:${COLOR[id]}"></i>${etiqueta(id)}<span>${num(f[id])}</span></div>`).join('') +
      `<div class="sep">% ocupado<span>${ocupacion(f)}%</span></div>`;
    tip.hidden = false;
    const tx = r.left + (x(f.fecha) / W) * r.width;
    const izq = tx + 14 + tip.offsetWidth > window.innerWidth - 8;
    tip.style.left = `${(izq ? tx - 14 - tip.offsetWidth : tx + 14) + window.scrollX}px`;
    tip.style.top = `${ev.clientY + window.scrollY - tip.offsetHeight / 2}px`;
  };
  const salir = () => { cruz.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  svg.querySelector('.zona')!.addEventListener('pointermove', mover as EventListener);
  svg.querySelector('.zona')!.addEventListener('pointerleave', salir);
}

function pintarRubros() {
  const filas = porRubro(carga.puestos);
  const orden: IdEstado[] = ['vendidos', 'separados', 'bloqueados', 'disponibles'];
  const usados = orden.filter(id => filas.some(f => f[id] > 0));
  $('rubro-leyenda').innerHTML = usados.map(id => `<span><i style="background:${COLOR[id]}"></i>${ESTADOS.find(e => e.id === id)!.label}</span>`).join('');
  $('rubro-nota').textContent = `${filas.length} rubros · ordenados por cantidad de puestos`;
  $('oc-rubros').innerHTML = filas.map(f => `<div class="rubro">
      <span class="r-nom" title="${esc(f.rubro)}">${esc(f.rubro)}</span>
      <span class="r-barra">${usados.filter(id => f[id] > 0).map(id => `<i style="flex:${f[id]};background:${COLOR[id]}" data-tip="${esc(f.rubro)}|${ESTADOS.find(e => e.id === id)!.label}|${f[id]}|${f.total}"></i>`).join('')}</span>
      <span class="r-pct"><b>${f.ocupacion}%</b> <small>${num(f.vendidos)}/${num(f.total)}</small></span>
    </div>`).join('');
}

// ------------------------------------------------------------------ conciliacion
const ESTADO_TXT: Record<string, string> = { vendido: 'vendido', disponible: 'disponible', separado: 'separado', bloqueado: 'bloqueado', eliminado: 'eliminado' };
const codigos = (l: string[]) => `<div class="codigos">${l.map(c => `<span>${esc(c)}</span>`).join('')}</div>`;

/** Cada revision: que se compara, el resultado (verde si coincide) y que hacer, con los puestos al desplegar. */
function revision(titulo: string, explica: string, resultado: string, ok: boolean, accion: string, cuerpo = '') {
  return `<div class="cc-fila ${ok ? 'ok' : 'revisar'}">
    <div class="cc-que"><h4>${titulo}</h4><p>${explica}</p></div>
    <div class="cc-res"><span class="cc-pill">${ok ? '✓ Coincide' : 'Revisar'}</span>${resultado}</div>
    <div class="cc-accion">${ok ? '<span class="faint">Nada que hacer.</span>' : accion}</div>
    ${cuerpo && !ok ? `<details class="cc-det"><summary>Ver puestos</summary>${cuerpo}</details>` : ''}
  </div>`;
}

function pintarConciliacion() {
  const ultima = tablas.length ? tablas[tablas.length - 1].fecha : null;
  const tp = ultima ? conciliarTablaPlano(tablaPuestos, carga.puestos) : null;
  const pm = conciliarPlanoMatriz(carga.puestos, carga.socios);
  const vendidos = contar(carga.puestos).vendidos;
  const conFicha = Math.max(0, vendidos - pm.vendidos_sin_asignar.length);
  const pctFicha = vendidos ? Math.round((conFicha / vendidos) * 100) : 100;

  const porPar = new Map<string, string[]>();
  for (const d of tp?.diferencias ?? []) {
    const k = `En la tabla: ${ESTADO_TXT[d.tabla] ?? d.tabla} · en el plano: ${ESTADO_TXT[d.plano] ?? d.plano}`;
    porPar.set(k, [...(porPar.get(k) ?? []), d.codigo]);
  }
  $('cc-detalle').innerHTML =
    (tp ? revision(`Tabla de Johana (${fCorta(ultima!)}) y plano`,
      'Estado de cada puesto en la última tabla de Johana comparado con el plano de la app.',
      `<b>${num(tp.diferencias.length)}</b> ${tp.diferencias.length === 1 ? 'puesto distinto' : 'puestos distintos'}`, !tp.diferencias.length,
      'Si la tabla es más nueva, actualizar el plano. Si el plano es más nuevo, subir la tabla del día.',
      [...porPar].map(([k, l]) => `<div class="cd-tipo"><span>${esc(k)}</span>${codigos(l)}</div>`).join(''))
      : revision('Tabla de Johana y plano', 'Se verá cuando se carguen las tablas de Johana.', '—', true, '')) +
    revision('Vendidos del plano con ficha en la matriz',
      'Cuántos puestos vendidos en el plano ya están asignados a un socio o comprador en la matriz.',
      `<b>${num(conFicha)}</b> de ${num(vendidos)} <small>(${pctFicha}%)</small><span class="cc-barra"><i style="width:${pctFicha}%"></i></span>`, !pm.vendidos_sin_asignar.length,
      `Faltan <b>${num(pm.vendidos_sin_asignar.length)}</b> fichas por registrar en la matriz.`, codigos(pm.vendidos_sin_asignar)) +
    revision('Locales de la matriz que el plano no marca vendidos',
      'Locales asignados en una ficha cuyo puesto en el plano figura disponible, bloqueado o separado.',
      `<b>${num(pm.asignados_no_vendidos.length)}</b> de ${num(pm.locales_matriz)} locales`, !pm.asignados_no_vendidos.length,
      'Marcar el puesto como vendido en el plano o corregir el local en la ficha.',
      `<div class="codigos">${pm.asignados_no_vendidos.map(x => `<span>${esc(x.codigo)} <small>${esc(ESTADO_TXT[x.estado] ?? x.estado)}</small></span>`).join('')}</div>`) +
    revision('Puestos asignados a dos fichas',
      'Un puesto debería estar en una sola ficha de la matriz.',
      `<b>${num(pm.asignados_dos_veces.length)}</b> ${pm.asignados_dos_veces.length === 1 ? 'puesto' : 'puestos'}`, !pm.asignados_dos_veces.length,
      'Dejar el puesto en una sola ficha.', codigos(pm.asignados_dos_veces)) +
    '<p class="fuente"><b>Fuentes:</b> plano de la app, última tabla de mercado de Johana y locales asignados en la matriz de socios. Los puestos se comparan por número (A-291 y V-291 son el mismo puesto).</p>';
}

// ------------------------------------------------------------------ ventas, firmas, cobranza
const stat = (valor: string, label: string, detalle = '', clase = '') =>
  `<div class="stat ind-stat ${clase}"><span>${label}</span><b>${valor}</b>${detalle ? `<small>${detalle}</small>` : ''}</div>`;

function pintarVentas() {
  const v = ventas(carga.socios, carga.puestos, carga.params);
  const socios = v.personas.A + v.personas.B + v.personas.C;
  $('ve-stats').innerHTML =
    stat(num(socios), 'Socios', `A ${v.personas.A} · B ${v.personas.B} · C ${v.personas.C}${v.personas.SIN_TIPO ? ` · sin tipo ${v.personas.SIN_TIPO}` : ''}`) +
    stat(num(v.personas.COMPRADOR), 'Compradores') +
    stat(num(v.locales_asignados), 'Locales asignados', 'en la matriz') +
    stat(usd(v.valor_pactado), 'Valor pactado', 'precio final de socios y compradores') +
    stat(usd(v.valor_lista_disponible), 'Por vender (precio de lista)', `${num(contar(carga.puestos).disponibles)} puestos disponibles`) +
    stat(titularidadesMes < 0 ? '—' : num(titularidadesMes), 'Cambios de titular', 'en este mes') +
    stat(num(v.con_datos_faltantes), 'Con datos faltantes', 'no pueden imprimir algún documento', v.con_datos_faltantes ? 'alerta' : '');
  // Resumen por categoria: el mismo calculo del reporte "Resumen por categoria" de la matriz
  const rep = reporteResumen(carga.socios, carga.params, `${hoy}T12:00:00-05:00`).slice(1).filter(f => f.length > 10);
  const n = (x: unknown) => Number(x) || 0;
  $('ve-categorias').innerHTML = !rep.length ? '<div class="empty">Todavía no hay socios en la matriz.</div>' :
    `<table><thead><tr><th>Categoría</th><th class="num">Personas</th><th class="num">Locales</th><th class="num">Vendido</th><th class="num">Cobrado</th><th class="num">Saldo por cobrar</th><th class="num">Cuotas atrasadas</th><th class="num">En cuotas / contado</th><th class="num">Contrato firmado</th><th class="num">Con pendientes</th></tr></thead><tbody>` +
    rep.map(f => `<tr class="${f[0] === 'TOTAL' ? 'total' : ''}"><td>${esc(f[0])}</td><td class="num">${num(n(f[1]))}</td><td class="num">${num(n(f[2]))}</td>
      <td class="num">${usd(n(f[5]))}</td><td class="num">${usd(n(f[13]))}</td><td class="num">${usd(n(f[14]))}</td><td class="num">${n(f[15]) ? usd(n(f[15])) : '<span class="faint">—</span>'}</td>
      <td class="num">${num(n(f[16]))} / ${num(n(f[17]))}</td><td class="num">${num(n(f[18]))}</td><td class="num">${num(n(f[19]))}</td></tr>`).join('') + '</tbody></table>';
}

function pintarFirmas() {
  const f = firmas(carga.socios, `${hoy}T12:00:00-05:00`);
  $('fi-titular').innerHTML = `<b>${f.avance}%</b> ya firmó su contrato: ${num(f.contratos_firmados)} de ${num(f.total)} socios y compradores.`;
  $('fi-stats').innerHTML =
    stat(num(f.contratos_firmados), 'Contratos firmados', `${f.avance}% del total`) +
    stat(num(carga.socios.filter(s => s.firmas.anexo_firmado).length), 'Anexo I firmado', `de ${num(f.total)} personas`) +
    stat(num(f.total - f.contratos_firmados), 'Por firmar') +
    stat(num(f.citas_7_dias), 'Citas próximos 7 días', 'sin contrato firmado aún') +
    stat(num(f.citas_pasadas), 'Citas pasadas sin firma', 'reprogramar o marcar firmado', f.citas_pasadas ? 'alerta' : '');
  const max = Math.max(1, ...f.por_etapa.map(e => e.n));
  $('fi-etapas').innerHTML = f.por_etapa.map(e => `<div class="etapa-fila">
      <span class="e-nom">${esc(e.label)}</span>
      <span class="e-barra"><i style="width:${(100 * e.n) / max}%"></i></span>
      <span class="e-n"><b>${num(e.n)}</b> <small>${pct(e.n, f.total)}%</small></span>
    </div>`).join('');
}

function pintarCobranza() {
  const c = cobranza(carga.socios, carga.params, `${hoy}T12:00:00-05:00`);
  $('co-titular').innerHTML = `Se cobró <b>${usd(c.cobrado)}</b> de ${usd(c.total_a_cobrar)} (incluye intereses de las cuotas).`;
  $<HTMLElement>('co-barra').style.width = `${Math.min(100, c.avance)}%`;
  $('co-pct').textContent = `${c.avance}% cobrado`;
  $('co-stats').innerHTML =
    stat(usd(c.cobrado_mes), 'Cobrado este mes', 'pagos registrados') +
    stat(usd(c.saldo), 'Saldo por cobrar') +
    stat(usd(c.cuotas_atrasadas.monto), 'Cuotas atrasadas', `${num(c.cuotas_atrasadas.cuotas)} cuotas · ${num(c.cuotas_atrasadas.personas)} personas`, c.cuotas_atrasadas.personas ? 'alerta' : '') +
    stat(usd(c.segundo_vencido.monto), '2.º pago vencido', `${num(c.segundo_vencido.personas)} personas`, c.segundo_vencido.personas ? 'alerta' : '') +
    stat(usd(c.firma_pendiente.monto), 'Pago a la firma pendiente', `${num(c.firma_pendiente.personas)} con contrato firmado`, c.firma_pendiente.personas ? 'alerta' : '');
  graficoBarras($('co-meses'), cobradoPorMes(carga.socios, 6, `${hoy}T12:00:00-05:00`));

  // Situacion de cobro de cada persona (misma regla del reporte "Cobranza" de la matriz)
  const filas = reporteCobranza(carga.socios, carga.params, `${hoy}T12:00:00-05:00`).slice(1).filter(f => f.length > 20);
  const orden = ['Cuotas atrasadas', '2.º pago vencido', 'Falta el pago a la firma', 'Falta el pago final', '2.º pago vence en 30 días o menos', 'Sin fecha de firma', 'Al día', 'Pagado completo'];
  const alertas = new Set(orden.slice(0, 4));
  const cuenta = orden.map(s => ({ s, n: filas.filter(f => f[f.length - 1] === s).length })).filter(x => x.n);
  const max = Math.max(1, ...cuenta.map(x => x.n));
  $('co-situacion').innerHTML = !cuenta.length ? '<div class="empty">Todavía no hay socios en la matriz.</div>' : cuenta.map(x => `<div class="etapa-fila">
      <span class="e-nom">${esc(x.s)}</span>
      <span class="e-barra"><i style="width:${(100 * x.n) / max}%;${alertas.has(x.s) ? 'background:#c2410c' : ''}"></i></span>
      <span class="e-n"><b>${num(x.n)}</b> <small>${pct(x.n, filas.length)}%</small></span>
    </div>`).join('');

  // Cuotas que se esperan cobrar: los proximos 6 meses que tienen cuotas (cronograma de todos)
  const ym = hoy.slice(0, 7);
  const cron = reporteCronograma(carga.socios, carga.params).slice(1).filter(f => typeof f[0] === 'string' && /^\d{2}\/\d{4}$/.test(f[0] as string))
    .map(f => ({ mes: `${(f[0] as string).slice(3)}-${(f[0] as string).slice(0, 2)}`, personas: Number(f[1]) || 0, monto: Number(f[2]) || 0 }))
    .filter(x => x.mes >= ym).slice(0, 6);
  $('co-esperado').innerHTML = !cron.length ? '<div class="empty">No hay cuotas programadas (faltan número de cuotas o fecha de inicio en las fichas).</div>' :
    `<table><thead><tr><th>Mes</th><th class="num">Personas que pagan</th><th class="num">Cuotas esperadas</th></tr></thead><tbody>` +
    cron.map(x => `<tr><td>${fMes(x.mes)}</td><td class="num">${num(x.personas)}</td><td class="num">${usd(x.monto)}</td></tr>`).join('') +
    `<tr class="total"><td>Total</td><td></td><td class="num">${usd(cron.reduce((a, x) => a + x.monto, 0))}</td></tr></tbody></table>`;
}

function graficoBarras(el: HTMLElement, datos: { mes: string; monto: number; pagos: number }[]) {
  const max = Math.max(...datos.map(d => d.monto));
  if (!max) { el.innerHTML = '<div class="empty">Aún no hay pagos registrados en estos meses.</div>'; return; }
  el.innerHTML = datos.map(d => `<div class="barra" data-tip="${fMes(d.mes)}|${usd(d.monto)}|${d.pagos}">
      <span class="b-val">${d.monto ? usd(d.monto) : ''}</span>
      <span class="b-col">${d.monto ? `<i style="height:${(100 * d.monto) / max}%"></i>` : ''}</span>
      <span class="b-mes">${fMes(d.mes)}</span>
    </div>`).join('');
}

// ------------------------------------------------------------------ eventos
$('rango').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-r]');
  if (!b) return;
  rango = b.dataset.r as typeof rango;
  document.querySelectorAll('#rango button').forEach(x => x.classList.toggle('on', x === b));
  pintarOcupacion(); pintarCambios(); pintarLiberaciones();
});
$('fuente-graf').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-f]');
  if (!b) return;
  fuente = b.dataset.f as typeof fuente;
  document.querySelectorAll('#fuente-graf button').forEach(x => x.classList.toggle('on', x === b));
  pintarOcupacion();
});
$('btn-tabla').addEventListener('click', () => { verTabla = !verTabla; pintarOcupacion(); });
$('btn-csv').addEventListener('click', () => {
  const filas = [['Fecha', ...ESTADOS.map(e => e.label), 'Total', '% ocupado'],
    ...serieActual().map(f => [f.fecha, ...ESTADOS.map(e => f[e.id]), f.total, ocupacion(f)])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + aCSV(filas)], { type: 'text/csv;charset=utf-8' }));
  a.download = `ocupabilidad_${fuente === 'tablas' ? 'tablas_johana' : 'plano'}_${hoy}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// tooltip de barras (rubros y meses)
document.addEventListener('pointerover', e => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
  const tip = $('tip');
  if (!t) { if (!(e.target as HTMLElement).closest('#oc-grafico')) tip.hidden = true; return; }
  const p = t.dataset.tip!.split('|');
  tip.innerHTML = t.closest('#oc-rubros')
    ? `<b>${esc(p[0])}</b><div>${esc(p[1])}<span>${num(+p[2])} de ${num(+p[3])} (${pct(+p[2], +p[3])}%)</span></div>`
    : `<b>${esc(p[0])}</b><div>Cobrado<span>${esc(p[1])}</span></div><div>Pagos<span>${esc(p[2])}</span></div>`;
  tip.hidden = false;
  const r = t.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2) + window.scrollX}px`;
  tip.style.top = `${r.top + window.scrollY - tip.offsetHeight - 8}px`;
});

let rz: number | undefined;
window.addEventListener('resize', () => { clearTimeout(rz); rz = window.setTimeout(() => { if (carga) pintarOcupacion(); }, 150); });

document.querySelectorAll('[data-logout]').forEach(b => b.addEventListener('click', async () => {
  if (supabase) await supabase.auth.signOut();
  location.reload();
}));

$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('login-form').querySelector<HTMLButtonElement>('button[type=submit]')!;
  btn.disabled = true; show('login-err', false);
  const { error } = await supabase!.auth.signInWithPassword({
    email: $<HTMLInputElement>('email').value.trim(), password: $<HTMLInputElement>('password').value,
  });
  btn.disabled = false;
  if (error) { const el = $('login-err'); el.textContent = 'No se pudo iniciar sesión. Revisa correo y contraseña.'; el.hidden = false; return; }
  await entrar();
});

iniciar();
