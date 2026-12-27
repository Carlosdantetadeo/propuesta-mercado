// Interfaz de /agente/uso. Lee agente_consultas con la sesión de quien entra; la base solo entrega filas
// a la cuenta de indicadores. Nada se escribe desde aquí.
import { supabase } from '../supabase';
import { diaLima } from '../documentos/datos';
import { comoCasos, NOMBRES, paraRevisar, resumir, type Consulta } from './uso';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fecha = (iso: string) => new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const usd = (n: number) => `US$ ${n < 1 ? n.toFixed(4) : n.toFixed(2)}`;
let filas: Consulta[] = [];

function entendio(c: Consulta) {
  if (c.resultado === 'error') return '<span class="uso-mal">Falló</span>';
  if (c.resultado === 'texto') return '<span class="uso-mal">Sin indicador</span>';
  const p = Object.entries(c.params ?? {}).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k}: ${v}`).join(', ');
  return `${esc(NOMBRES[c.herramienta ?? ''] ?? c.herramienta)}${p ? ` <small>(${esc(p)})</small>` : ''}`;
}

function pintar(dias: number) {
  const desde = Date.now() - dias * 86_400_000;
  const cs = filas.filter(c => new Date(c.creado).getTime() >= desde);
  const r = resumir(cs);
  const cifra = (label: string, valor: string, nota = '', alerta = false) =>
    `<div class="ag-cifra${alerta ? ' alerta' : ''}"><span>${label}</span><b>${valor}</b>${nota ? `<small>${nota}</small>` : ''}</div>`;
  $('uso-cifras').innerHTML = [
    cifra('Preguntas', String(r.total), `${r.porVoz} por voz`),
    cifra('Con indicador', r.pctIndicador === null ? '—' : `${r.pctIndicador} %`, 'entendió qué dato pedir'),
    cifra('👍 / 👎', `${r.pulgarArriba} / ${r.pulgarAbajo}`, '', r.pulgarAbajo > 0),
    cifra('Tiempo típico', r.medianaMs === null ? '—' : `${(r.medianaMs / 1000).toFixed(1)} s`, 'mediana'),
    cifra('Costo de IA', usd(r.costo), cs.some(c => c.modo === 'ia') ? 'aproximado' : 'modo sin IA: gratis'),
  ].join('');
  const max = Math.max(1, ...r.porIndicador.map(x => x.n));
  $('uso-barras').innerHTML = r.porIndicador.length
    ? r.porIndicador.map(x => `<div class="uso-barra" title="${esc(x.nombre)}: ${x.n}"><span>${esc(x.nombre)}</span><i style="width:${(x.n / max) * 100}%"></i><b>${x.n}</b></div>`).join('')
    : '<p class="uso-nota">Sin preguntas en este periodo.</p>';
  $('uso-revisar').innerHTML = r.revisar.length
    ? r.revisar.map(c => `<tr><td>${fecha(c.creado)}</td><td>${c.por_voz ? '🎤 ' : ''}${esc(c.pregunta)}</td><td>${entendio(c)}</td><td>${c.valoracion === -1 ? '👎 ' : ''}${esc(c.comentario ?? '')}</td></tr>`).join('')
    : '<tr><td colspan="4">Nada para revisar. 🎉</td></tr>';
  $('uso-todas').innerHTML = cs.length
    ? cs.map(c => `<tr${paraRevisar(c) ? ' class="uso-fila-mal"' : ''}><td>${fecha(c.creado)}</td><td>${c.por_voz ? '🎤 ' : ''}${esc(c.pregunta)}</td><td>${entendio(c)}</td><td>${c.valoracion === 1 ? '👍' : c.valoracion === -1 ? '👎' : ''}</td><td>${c.ms === null ? '' : `${(c.ms / 1000).toFixed(1)} s`}</td></tr>`).join('')
    : '<tr><td colspan="5">Sin preguntas en este periodo.</td></tr>';
  const porModelo = new Map<string, { n: number; costo: number }>();
  for (const c of cs) {
    const k = c.modo === 'ia' ? (c.modelo ?? 'Claude') : 'Sin IA';
    const x = porModelo.get(k) ?? { n: 0, costo: 0 }; x.n++; x.costo += Number(c.costo_usd) || 0; porModelo.set(k, x);
  }
  $('uso-por-modelo').innerHTML = porModelo.size
    ? 'En este periodo: ' + [...porModelo].map(([k, x]) => `<b>${esc(k)}</b> ${x.n} preguntas · ${usd(x.costo)}`).join(' — ')
    : '';
  ($('uso-descargar') as HTMLButtonElement).disabled = !r.revisar.length;
  ($('uso-descargar') as HTMLButtonElement).onclick = () => {
    const hoy = diaLima(new Date().toISOString());
    const blob = new Blob([JSON.stringify(comoCasos(r.revisar, hoy), null, 1)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `casos-desde-registro-${hoy}.json` });
    a.click(); URL.revokeObjectURL(a.href);
  };
}

async function iniciar() {
  const msg = $('uso-msg');
  if (!supabase) { msg.textContent = 'Sin conexión a la base (modo demostración): no hay registro que mostrar.'; return; }
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) { msg.innerHTML = 'Inicia sesión en <a href="/agente">el agente</a> y vuelve a esta página.'; return; }
  const { data: ok } = await supabase.rpc('ver_registro_agente');
  if (ok !== true) { msg.textContent = 'Tu cuenta no tiene acceso al registro del agente.'; return; }
  const { data, error } = await supabase.from('agente_consultas')
    .select('id,creado,pregunta,por_voz,resultado,herramienta,params,modo,modelo,ms,costo_usd,valoracion,comentario')
    .order('creado', { ascending: false }).limit(2000);
  if (error) { msg.textContent = 'No se pudo leer el registro. ¿Ya se aplicó la migración del registro en Supabase?'; return; }
  filas = (data ?? []) as Consulta[];
  msg.hidden = true; $('uso-app').hidden = false;
  document.querySelectorAll<HTMLButtonElement>('.uso-filtros button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.uso-filtros button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    pintar(Number(b.dataset.dias));
  }));
  pintar(30);
  void selectorModelo();
}

async function selectorModelo() {
  const sel = $('uso-modelo-sel') as HTMLSelectElement, btn = $('uso-modelo-guardar') as HTMLButtonElement, msg = $('uso-modelo-msg');
  const { data, error } = await supabase!.rpc('agente_modelo');
  if (error) { msg.textContent = 'Falta aplicar la migración del selector de modelo en Supabase.'; sel.disabled = btn.disabled = true; return; }
  sel.value = (data as string | null) ?? 'claude-haiku-5-5';
  btn.onclick = async () => {
    btn.disabled = true; msg.textContent = 'Guardando…';
    const r = await supabase!.rpc('agente_elegir_modelo', { p_modelo: sel.value });
    btn.disabled = false;
    msg.textContent = r.error ? `No se pudo guardar: ${r.error.message}` : 'Guardado ✔';
  };
}
iniciar();
