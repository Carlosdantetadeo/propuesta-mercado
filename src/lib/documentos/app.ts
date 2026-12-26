// Panel /gestion/documentos: buscar socio -> marcar documentos -> ver e imprimir (cada uno por separado).
import { supabase } from '../supabase';
import { irAlAgenteSiEsSoloAgente } from '../gestion/solo-agente';
import { codigoOrden, etiquetaTipo, type Parametros, type Socio } from '../matriz/calculo';
import { DOCUMENTOS, datosPlantilla, faltantes, type Director, type TipoDoc } from './datos';
import { descargar, errorPlantilla, llenarPlantilla, vistaPrevia } from './generar';
import { iniciarConstancias } from './constancias';
import { DemoDocsRepo, SupabaseDocsRepo, type DocsRepo, type FilaSocio } from './repo';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on = true) => { $(id).hidden = !on; };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const hoy = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

let repo: DocsRepo;
let filas: FilaSocio[] = [];
let actual: { fila: FilaSocio; socio: Socio; params: Parametros } | null = null;
const elegidos = new Set<TipoDoc>();
let directores: Awaited<ReturnType<DocsRepo['directores']>> = [];
const CLAVE_DIRECTOR = 'docs-director';

/** Director elegido, listo para la plantilla (null si falta o le falta el DNI/cargo). */
function directorElegido(): Director | null {
  const d = directores.find(x => x.id === $<HTMLSelectElement>('director').value);
  return d && d.cargo && d.dni ? { id: d.id, nombre: d.nombre, dni: d.dni, cargo: d.cargo } : null;
}

// ------------------------------------------------------------------ arranque
async function iniciar() {
  if (!supabase) { repo = new DemoDocsRepo(); show('demo-banner'); return entrar(); }
  repo = new SupabaseDocsRepo(supabase);
  const { data } = await supabase.auth.getSession();
  if (data.session) return entrar();
  show('login');
}

async function entrar() {
  const p = await repo.perfil();
  if (!p) {
    if (await irAlAgenteSiEsSoloAgente(supabase)) return;
    if (supabase) await supabase.auth.signOut();
    show('dash', false); show('login');
    const e = $('login-err'); e.textContent = 'Tu usuario no tiene acceso al panel de documentos.'; e.hidden = false;
    return;
  }
  show('login', false); show('dash');
  $('who').textContent = `${p.nombre} · ${p.rol === 'admin' ? 'Superadmin' : 'Comercial'}`;
  document.querySelectorAll<HTMLElement>('[data-solo-admin]').forEach(a => { a.hidden = p.rol !== 'admin'; });
  show('btn-plantillas', p.editor);
  show('btn-word', p.rol === 'admin');
  $<HTMLInputElement>('fecha-firma').value = hoy();
  await cargarDirectores();
  await buscar('');
  // viene desde Firmas: /gestion/documentos?socio=<id>
  const pedido = new URLSearchParams(location.search).get('socio');
  if (pedido && filas.some(f => f.id === pedido)) await elegir(pedido);
}

async function cargarDirectores() {
  try { directores = await repo.directores(); } catch (e) { directores = []; }
  const recordado = localStorage.getItem(CLAVE_DIRECTOR) || '';
  $('director').innerHTML = '<option value="">— Elige (socios N° 2 a 8) —</option>' + directores.map(d =>
    `<option value="${d.id}" ${d.cargo && d.dni ? '' : 'disabled'}>N° ${d.n_orden} · ${esc(d.nombre)}${
      !d.dni ? ' (falta DNI en la matriz)' : !d.cargo ? ' (falta estado civil en la matriz)' : ` · ${d.cargo}`}</option>`).join('');
  if (directores.some(d => d.id === recordado && d.cargo && d.dni)) $<HTMLSelectElement>('director').value = recordado;
}

// ------------------------------------------------------------------ lista
let tBuscar: number | undefined;
async function buscar(q: string) {
  try {
    filas = await repo.buscar(q);
    show('load-err', false);
  } catch (e) {
    const el = $('load-err'); el.textContent = 'No se pudo cargar la lista: ' + errMsg(e); el.hidden = false; filas = [];
  }
  pintarLista();
}

function pintarLista() {
  $('count').textContent = `${filas.length} socio${filas.length === 1 ? '' : 's'}`;
  $('lista').innerHTML = filas.map(f => `
    <li data-id="${f.id}" class="${actual?.fila.id === f.id ? 'on' : ''}">
      <span class="n">${codigoOrden(f)}</span>
      <div style="min-width:0"><b>${esc(f.nombre)}</b>
        <small>DNI ${esc(f.dni || '—')} · ${esc(f.locales.join(', ') || 'sin locales')}</small></div>
      ${f.contrato_firmado ? '<span class="ok">Firmado</span>' : f.anexo_firmado ? '<span class="ok" style="background:#fff4ec;color:#a4521b">Anexo ✓</span>' : ''}
    </li>`).join('') || '<li style="cursor:default;color:var(--faint);font-size:12.5px">Sin resultados</li>';
}

async function elegir(id: string) {
  const fila = filas.find(f => f.id === id);
  if (!fila) return;
  show('vacio', false); show('sel'); show('sel-err', false);
  $('sel-nombre').textContent = fila.nombre;
  $('sel-sub').textContent = 'Cargando datos…';
  $('docs-cards').innerHTML = '';
  try {
    const d = await repo.datos(id);
    actual = { fila, ...d };
  } catch (e) {
    actual = null;
    const el = $('sel-err'); el.textContent = errMsg(e); el.hidden = false; return;
  }
  pintarLista();
  pintarSocio();
}

function pintarSocio() {
  if (!actual) return;
  const { socio: s, fila: f } = actual;
  $('sel-sub').textContent = [`N° ${codigoOrden(s)}`, etiquetaTipo(s.tipo_socio), `DNI ${f.dni || '—'}`,
    s.estado_civil, s.conyuge_nombre ? `Cónyuge${s.conyuge_cotitular ? ' y titular' : ''}: ${s.conyuge_nombre}` : '', s.cocomprador_nombre ? `Segundo titular: ${s.cocomprador_nombre}` : '', s.forma_pago === 'CONTADO' ? 'Al contado' : ''].filter(Boolean).join(' · ');
  $('sel-locales').innerHTML = s.locales.map(l => `<span class="chip">${esc(l.codigo)}</span>`).join('') || '<span class="chip">Sin locales</span>';
  for (const d of [...elegidos]) if (faltantes(d, s, actual.params).length) elegidos.delete(d);
  $('docs-cards').innerHTML = DOCUMENTOS.map(d => {
    const falta = faltantes(d.id, s, actual!.params);
    return `<label class="doc-card ${falta.length ? 'bloq' : ''}">
      <input type="checkbox" data-doc="${d.id}" ${elegidos.has(d.id) ? 'checked' : ''} ${falta.length ? 'disabled' : ''} />
      <div><b>${d.nombre}</b><span>${d.detalle}</span>
        <div class="estado-doc">${falta.length ? 'Falta en la matriz: ' + esc(falta.join(', ')) : 'Listo para emitir'}</div></div>
    </label>`;
  }).join('');
  actualizarBotones();
}

function actualizarBotones() {
  const n = elegidos.size, dir = directorElegido();
  $<HTMLButtonElement>('btn-generar').disabled = !n || !dir;
  $<HTMLButtonElement>('btn-word').disabled = !n || !dir;
  $('docs-msg').textContent = !n ? 'Marca uno o más documentos'
    : !dir ? 'Elige el director que firma'
    : `${n} documento${n > 1 ? 's' : ''} seleccionado${n > 1 ? 's' : ''} · firma ${dir.cargo.toLowerCase()} ${dir.nombre}`;
}

// ------------------------------------------------------------------ generar
async function generar(docs: TipoDoc[]) {
  const a = actual!;
  const fecha = $<HTMLInputElement>('fecha-firma').value || hoy();
  const dir = directorElegido();
  if (!dir) throw new Error('Elige el director que firma (socios N° 2 a 8).');
  const datos = datosPlantilla(a.socio, a.params, fecha, dir);
  const out: { doc: (typeof DOCUMENTOS)[number]; blob: Blob }[] = [];
  for (const id of docs) {
    const doc = DOCUMENTOS.find(d => d.id === id)!;
    try {
      out.push({ doc, blob: llenarPlantilla(await repo.plantilla(doc.archivo), datos) });
    } catch (e) {
      throw new Error(`${doc.nombre}: ${errorPlantilla(e)}`);
    }
  }
  return out;
}

const nombreArchivo = (doc: string, s: Socio) => `${doc} - ${codigoOrden(s)} ${s.nombre}.docx`.replace(/[\\/:*?"<>|]/g, '');

async function conEstado(btn: HTMLButtonElement, txt: string, fn: () => Promise<void>) {
  const prev = btn.textContent; btn.disabled = true; btn.textContent = txt; show('sel-err', false);
  try { await fn(); } catch (e) { const el = $('sel-err'); el.textContent = errMsg(e); el.hidden = false; }
  finally { btn.textContent = prev; actualizarBotones(); }
}

async function verImprimir() {
  const a = actual!, docs = DOCUMENTOS.map(d => d.id).filter(d => elegidos.has(d));
  const generados = await generar(docs);
  await repo.registrar(a.socio.id, docs, 'pdf', $<HTMLInputElement>('fecha-firma').value || hoy(), directorElegido()!.id);
  show('preview'); show('prev-load');
  $('prev-load').textContent = 'Preparando documentos…';
  $<HTMLButtonElement>('prev-print').disabled = true;
  document.body.style.overflow = 'hidden';
  const cont = $('prev-frames'); cont.innerHTML = '';
  $('prev-tabs').innerHTML = generados.map((g, i) => `<button data-tab="${i}" class="${i ? '' : 'on'}">${g.doc.nombre}</button>`).join('');
  // se dibujan visibles (la paginacion necesita medir) y luego se ocultan las pestanas no activas
  const frames = generados.map((g) => {
    const f = document.createElement('iframe');
    f.title = g.doc.nombre;
    cont.appendChild(f); return f;
  });
  const tabs = [...$('prev-tabs').querySelectorAll('button')];
  for (let i = 0; i < generados.length; i++) {
    $('prev-load').textContent = `Armando las hojas de ${generados[i].doc.nombre}…`;
    const n = await vistaPrevia(generados[i].blob, frames[i]);
    tabs[i].innerHTML = `${generados[i].doc.nombre} <small>${n} pág.</small>`;
  }
  frames.forEach((f, i) => { f.hidden = i > 0; });
  show('prev-load', false);
  $<HTMLButtonElement>('prev-print').disabled = false;
}

function frameVisible() { return [...$('prev-frames').querySelectorAll('iframe')].find(f => !f.hidden); }

function cerrarPreview() {
  show('preview', false); $('prev-frames').innerHTML = ''; document.body.style.overflow = '';
}

async function descargarWord() {
  const a = actual!, docs = DOCUMENTOS.map(d => d.id).filter(d => elegidos.has(d));
  const generados = await generar(docs);
  await repo.registrar(a.socio.id, docs, 'word', $<HTMLInputElement>('fecha-firma').value || hoy(), directorElegido()!.id);
  for (const g of generados) descargar(g.blob, nombreArchivo(g.doc.nombre, a.socio));
}

// ------------------------------------------------------------------ plantillas (editor)
async function abrirPlantillas() {
  show('plantillas'); show('plant-err', false);
  $('plant-list').innerHTML = '<p class="empty">Cargando…</p>';
  let hay: { archivo: string; actualizado: string | null }[] = [];
  try { hay = await repo.plantillas(); } catch (e) { const el = $('plant-err'); el.textContent = errMsg(e); el.hidden = false; }
  $('plant-list').innerHTML = DOCUMENTOS.map(d => {
    const p = hay.find(h => h.archivo === d.archivo);
    return `<div class="plant-row">
      <div><b>${d.nombre}</b><small>${d.archivo} · ${p ? (p.actualizado ? 'actualizada ' + new Date(p.actualizado).toLocaleString('es-PE') : 'disponible') : '<span style="color:#b42318">falta subirla</span>'}</small></div>
      <label class="btn sm">${p ? 'Reemplazar' : 'Subir'}<input type="file" accept=".docx" data-archivo="${d.archivo}" hidden /></label>
    </div>`;
  }).join('');
}

async function subirPlantilla(input: HTMLInputElement) {
  const f = input.files?.[0];
  if (!f) return;
  show('plant-err', false);
  try {
    // se valida antes de subir: debe llenarse sin errores con el socio elegido (o uno de prueba)
    const buf = await f.arrayBuffer();
    if (actual) llenarPlantilla(buf, datosPlantilla(actual.socio, actual.params, hoy(), directorElegido()));
    await repo.subirPlantilla(input.dataset.archivo!, f);
    await abrirPlantillas();
  } catch (e) {
    const el = $('plant-err'); el.textContent = errorPlantilla(e); el.hidden = false;
  }
}

// ------------------------------------------------------------------ eventos
$('q').addEventListener('input', e => {
  clearTimeout(tBuscar);
  const v = (e.target as HTMLInputElement).value;
  tBuscar = window.setTimeout(() => buscar(v), 250);
});
$('lista').addEventListener('click', e => {
  const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-id]');
  if (li) elegir(li.dataset.id!);
});
$('docs-cards').addEventListener('change', e => {
  const i = e.target as HTMLInputElement;
  const d = i.dataset.doc as TipoDoc;
  if (i.checked) elegidos.add(d); else elegidos.delete(d);
  actualizarBotones();
});
$('director').addEventListener('change', () => {
  localStorage.setItem(CLAVE_DIRECTOR, $<HTMLSelectElement>('director').value);
  actualizarBotones();
});
$('btn-generar').addEventListener('click', e => conEstado(e.currentTarget as HTMLButtonElement, 'Generando…', verImprimir));
$('btn-word').addEventListener('click', e => conEstado(e.currentTarget as HTMLButtonElement, 'Generando…', descargarWord));
$('prev-tabs').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tab]');
  if (!b) return;
  $('prev-tabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  $('prev-frames').querySelectorAll('iframe').forEach((f, i) => { f.hidden = String(i) !== b.dataset.tab; });
});
$('prev-print').addEventListener('click', () => { const f = frameVisible(); f?.contentWindow?.focus(); f?.contentWindow?.print(); });
$('prev-close').addEventListener('click', cerrarPreview);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('preview').hidden) cerrarPreview(); });
$('btn-plantillas').addEventListener('click', abrirPlantillas);
$('plant-close').addEventListener('click', () => show('plantillas', false));
$('plant-list').addEventListener('change', e => subirPlantilla(e.target as HTMLInputElement));
$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  show('login-err', false);
  const { error } = await supabase!.auth.signInWithPassword({ email: $<HTMLInputElement>('email').value.trim(), password: $<HTMLInputElement>('password').value });
  if (error) { const el = $('login-err'); el.textContent = 'Correo o contraseña incorrectos.'; el.hidden = false; return; }
  entrar();
});
document.querySelectorAll('[data-logout]').forEach(b => b.addEventListener('click', async () => {
  if (supabase) await supabase.auth.signOut();
  location.reload();
}));

// constancias de accionista en bloque: usan la misma vista previa / impresion
iniciarConstancias({
  repo: () => repo,
  fechaHoy: hoy,
  abrirVista: (titulo) => {
    show('preview'); show('prev-load');
    $('prev-load').textContent = 'Preparando constancias…';
    $<HTMLButtonElement>('prev-print').disabled = true;
    document.body.style.overflow = 'hidden';
    $('prev-tabs').innerHTML = `<button data-tab="0" class="on">${titulo}</button>`;
    const cont = $('prev-frames'); cont.innerHTML = '';
    const f = document.createElement('iframe');
    f.title = 'Constancias';
    cont.appendChild(f);
    return f;
  },
  listaVista: () => { show('prev-load', false); $<HTMLButtonElement>('prev-print').disabled = false; },
});

iniciar();
