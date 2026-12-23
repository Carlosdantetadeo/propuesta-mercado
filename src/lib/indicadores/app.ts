// Tablero /admin/indicadores. NO es parte de Gestion (ni matriz ni asesores): solo cuentas con
// perfiles.ver_indicadores. Los datos llegan sin informacion personal por la funcion
// indicadores_datos() (202612230001). Los calculos estan en ./calculo (funciones puras).
import { supabase } from '../supabase';
import { DemoRepo, pagoDesdeFila, socioDesdeVista, numParams, type PuestoRef } from '../matriz/repo';
import type { Parametros, Socio } from '../matriz/calculo';
import { diaLima } from '../documentos/datos';
import { aCSV } from '../matriz/reportes';
import {
  cobradoPorMes, cobranza, contar, ESTADOS, firmas, inicioMes, ocupacion, pct, porRubro, restarDias, serie,
  variacion, ventas, type Foto, type IdEstado,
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

// Historial del informe de diciembre (solo para el modo demostracion, sin base de datos).
const HIST_DEMO: Foto[] = ([
  ['03', 673, 336, 0], ['04', 668, 341, 0], ['05', 669, 340, 0], ['07', 665, 344, 0], ['11', 654, 355, 0], ['14', 645, 364, 0],
  ['15', 643, 366, 0], ['16', 636, 373, 0], ['17', 547, 395, 67], ['19', 550, 392, 67], ['21', 539, 403, 67], ['22', 523, 419, 67],
] as const).map(([d, v, di, b]) => ({ fecha: `2026-12-${d}`, total: 1009, vendidos: v, disponibles: di, separados: 0, bloqueados: b, origen: 'historico' }));

type Datos = { socios: Socio[]; puestos: PuestoRef[]; params: Parametros };
let carga: Datos;
let historial: Foto[] = [];
let titularidadesMes = 0;
let rango: 'mes' | '30' | 'todo' = 'mes';
let verTabla = false;
let hoy = diaLima(new Date().toISOString());

// ------------------------------------------------------------------ arranque
async function iniciar() {
  if (!supabase) {
    show('demo-banner');
    carga = await new DemoRepo().cargar();
    historial = HIST_DEMO;
    // inventario ficticio con el mismo reparto que el ultimo dia del informe (523 / 419 / 67)
    const rubros = ['ABARROTES', 'FRUTAS', 'VERDURAS', 'CARNE', 'POLLO', 'PATIO DE COMIDAS', 'SERVICIOS'];
    carga.puestos = Array.from({ length: 1009 }, (_, i) => ({
      codigo: `D-${i + 1}`, area: 9, precio: 66000, rubro: rubros[i % 7],
      estado: i % 15 === 0 && i < 1005 ? 'bloqueado' : (i * 37) % 100 < 56 ? 'vendido' : 'disponible',
    }));
    const c = contar(carga.puestos);
    hoy = '2026-12-22';
    historial = HIST_DEMO.map(f => (f.fecha === hoy ? { ...f, ...c } : f));
    return pintarTodo('Demostración');
  }
  const { data } = await supabase.auth.getSession();
  if (data.session) return entrar();
  show('login');
}

async function entrar() {
  const sb = supabase!;
  const uid = (await sb.auth.getUser()).data.user?.id;
  const { data: perfil } = await sb.from('perfiles').select('nombre,ver_indicadores').eq('id', uid!).maybeSingle();
  if (!perfil?.ver_indicadores) return negar('Tu cuenta no tiene acceso al tablero de indicadores.');
  show('login', false); show('dash');
  try {
    const [d, h] = await Promise.all([
      sb.rpc('indicadores_datos'),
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
    historial = (h.data || []) as Foto[];
    titularidadesMes = Number(r.titularidades_mes) || 0;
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
  pintarOcupacion();
  pintarRubros();
  pintarVentas();
  pintarFirmas();
  pintarCobranza();
  $('pie').textContent = `Datos al ${fCorta(hoy)} ${hoy.slice(0, 4)} · se recalculan al abrir la página.`;
}

// ------------------------------------------------------------------ ocupabilidad
const desdeRango = () => (rango === 'mes' ? inicioMes(hoy) : rango === '30' ? restarDias(hoy, 30) : null);
const serieActual = () => serie(historial, contar(carga.puestos), hoy, desdeRango());

function pintarOcupacion() {
  const s = serieActual();
  const v = variacion(s)!;
  const unSoloDia = s.length < 2;
  const [o0, o1] = v.ocupacion;
  const periodo = rango === 'mes' ? 'En lo que va del mes' : rango === '30' ? 'En los últimos 30 días' : 'Desde el primer registro';
  $('oc-titular').innerHTML = unSoloDia
    ? `Hoy el mercado está <b>${o1}%</b> ocupado: ${num(v.fin.vendidos)} de ${num(v.fin.total)} puestos.`
    : `${periodo} la ocupación ${o1 < o0 ? 'bajó' : o1 > o0 ? 'subió' : 'se mantuvo'} ${o1 === o0 ? `en <b>${o1}%</b>` : `de <b>${o0}%</b> a <b>${o1}%</b>`} (${fCorta(v.inicio.fecha)} → ${fCorta(v.fin.fecha)}).`;

  const tile = (id: IdEstado, label: string, clase: string) => {
    const d = v.delta[id];
    return `<div class="stat ind-stat" style="--c:${COLOR[id]}"><span>${label}</span>
      <b>${unSoloDia || v.inicio[id] === v.fin[id] ? num(v.fin[id]) : `${num(v.inicio[id])} → ${num(v.fin[id])}`}</b>
      <small class="${clase}">${unSoloDia ? `${pct(v.fin[id], v.fin.total)}% del total` : d === 0 ? 'sin cambio' : `${signo(d)} puestos`}</small></div>`;
  };
  const tendencia = (d: number, bueno: number) => (d === 0 ? '' : Math.sign(d) === bueno ? 'sube-bien' : 'sube-mal');
  $('oc-stats').innerHTML =
    `<div class="stat ind-stat hero"><span>% ocupado</span><b>${o1}%</b><small>${num(v.fin.vendidos)} de ${num(v.fin.total)} puestos</small></div>` +
    tile('vendidos', 'Ocupados (vendidos)', tendencia(v.delta.vendidos, 1)) +
    tile('disponibles', 'Disponibles', tendencia(v.delta.disponibles, -1)) +
    tile('separados', 'Separados', '') +
    tile('bloqueados', 'Bloqueados', '');

  const series = ESTADOS.filter(e => e.id !== 'separados' || s.some(f => f.separados > 0));
  $('oc-leyenda').innerHTML = series.map(e => `<span><i style="background:${COLOR[e.id]}"></i>${e.label}</span>`).join('');
  graficoLineas($('oc-grafico'), s, series.map(e => e.id));
  $('oc-tabla').innerHTML = `<table><thead><tr><th>Fecha</th>${ESTADOS.map(e => `<th class="num">${e.label}</th>`).join('')}<th class="num">Total</th><th class="num">% ocupado</th></tr></thead><tbody>` +
    [...s].reverse().map(f => `<tr><td>${fCorta(f.fecha)} ${f.fecha.slice(0, 4)}${f.fecha === hoy ? ' <span class="faint">(hoy)</span>' : ''}</td>${ESTADOS.map(e => `<td class="num">${num(f[e.id])}</td>`).join('')}<td class="num">${num(f.total)}</td><td class="num"><b>${ocupacion(f)}%</b></td></tr>`).join('') +
    '</tbody></table>';
  show('oc-tabla', verTabla);
  $('btn-tabla').textContent = verTabla ? 'Ocultar tabla' : 'Ver tabla';
  $('btn-tabla').setAttribute('aria-pressed', String(verTabla));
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
    tip.innerHTML = `<b>${fCorta(f.fecha)} ${f.fecha.slice(0, 4)}${f.origen === 'historico' ? ' · informe' : ''}</b>` +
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
}

function pintarFirmas() {
  const f = firmas(carga.socios, `${hoy}T12:00:00-05:00`);
  $('fi-titular').innerHTML = `<b>${f.avance}%</b> ya firmó su contrato: ${num(f.contratos_firmados)} de ${num(f.total)} socios y compradores.`;
  $('fi-stats').innerHTML =
    stat(num(f.contratos_firmados), 'Contratos firmados', `${f.avance}% del total`) +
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
  pintarOcupacion();
});
$('btn-tabla').addEventListener('click', () => { verTabla = !verTabla; pintarOcupacion(); });
$('btn-csv').addEventListener('click', () => {
  const filas = [['Fecha', ...ESTADOS.map(e => e.label), 'Total', '% ocupado'],
    ...serieActual().map(f => [f.fecha, ...ESTADOS.map(e => f[e.id]), f.total, ocupacion(f)])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + aCSV(filas)], { type: 'text/csv;charset=utf-8' }));
  a.download = `ocupabilidad_${hoy}.csv`; a.click();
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
