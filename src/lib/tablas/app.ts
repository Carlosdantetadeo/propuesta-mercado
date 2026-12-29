// /admin/tablas: subir el Excel de la tabla de mercado, convertirlo a .md, compararlo con la tabla
// anterior y guardarlo en el historial del tablero. Todo con reglas fijas (./mercado, ./informe).
import { readSheet } from 'read-excel-file/browser';
import { supabase } from '../supabase';
import { irAlAgenteSiEsSoloAgente } from '../gestion/solo-agente';
import { aMarkdown, cambiosHistorial, celdasDeMd, comparar, contar, corteDeNombre, leerFilas, porLiberar, type Comparativo, type Fila, type Tabla } from './mercado';
import { informeHTML } from './informe';
import { carpetaGuardada, descargar, elegirCarpeta, guardarRespaldo, respaldoSoportado, rutaRespaldo } from './respaldo';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on = true) => { $(id).hidden = !on; };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const n = (x: number) => x.toLocaleString('es-PE');
const ddmm = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}`;
function toast(t: string) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout((toast as any).t); (toast as any).t = setTimeout(() => { el.hidden = true; }, 3500); }

let nueva: { tabla: Tabla; archivo: string } | null = null;
let baseArchivo: { tabla: Tabla; archivo: string; corte: string | null } | null = null;
let baseGuardada: { tabla: Tabla; fecha: string; archivo: string } | null = null;
let resultado: { comp: Comparativo; corteA: string; corteB: string } | null = null;

// ------------------------------------------------------------------ arranque
async function iniciar() {
  if (!supabase) { show('demo-banner'); show('dash'); $('who').textContent = 'Demostración'; pintarBase(); return; }
  const { data } = await supabase.auth.getSession();
  if (data.session) return entrar();
  show('login');
}

async function entrar() {
  const sb = supabase!;
  const uid = (await sb.auth.getUser()).data.user?.id;
  const { data: perfil, error } = await sb.from('perfiles').select('nombre,rol,subir_tablas,ver_indicadores').eq('id', uid!).maybeSingle();
  if (error && /subir_tablas/.test(error.message)) return negar('Falta aplicar en Supabase la migración 202612230003_subir_tabla_mercado.sql.');
  if (!perfil?.subir_tablas) return negar('Tu cuenta no tiene permiso para subir tablas de mercado.');
  show('login', false); show('dash');
  $('who').textContent = perfil.nombre || 'Tablas';
  show('link-ind', !!perfil.ver_indicadores);
  show('link-agente', !!perfil.ver_indicadores);
  show('link-uso', !!perfil.ver_indicadores);
  show('link-puestos', perfil.rol === 'admin');
  sb.from('perfiles').select('acceso_gestion').eq('id', uid!).maybeSingle().then(({ data: g }) => show('link-matriz', (g as any)?.acceso_gestion === 'superadmin'));
  const r = await sb.rpc('tabla_mercado_base');
  if (r.error) { const e = $('load-err'); e.textContent = 'No se pudo leer la última tabla guardada: ' + r.error.message; e.hidden = false; }
  else {
    const d = r.data as any;
    const filas = (d.filas || []).map((f: any) => ({ ...f, precio: f.precio == null ? null : Number(f.precio) })) as Fila[];
    if (d.ultima && filas.length) baseGuardada = { tabla: { filas, avisos: [] }, fecha: d.ultima.fecha, archivo: d.ultima.archivo };
  }
  pintarBase();
}

async function negar(msg: string) {
  if (await irAlAgenteSiEsSoloAgente(supabase)) return;
  await supabase!.auth.signOut();
  show('dash', false); show('login');
  const e = $('login-err'); e.textContent = msg; e.hidden = false;
}

function pintarBase() {
  const rd = document.querySelector<HTMLInputElement>('input[name=base][value=guardada]')!;
  if (baseGuardada) {
    $('base-guardada').innerHTML = `Última tabla guardada: <b>${ddmm(baseGuardada.fecha)}</b> <span class="faint">(${esc(baseGuardada.archivo)})</span>`;
  } else {
    $('base-guardada').innerHTML = 'Última tabla guardada <span class="faint">(todavía no hay: elige la tabla anterior como archivo)</span>';
    rd.disabled = true;
    document.querySelector<HTMLInputElement>('input[name=base][value=archivo]')!.checked = true;
    show('lbl-base');
  }
  listo();
}

// ------------------------------------------------------------------ leer archivos
async function leerArchivo(f: File): Promise<Tabla> {
  if (/\.md$/i.test(f.name)) return leerFilas(celdasDeMd(await f.text()));
  const filas = await readSheet(f);
  return leerFilas(filas as unknown[][]);
}

const usarBaseArchivo = () => document.querySelector<HTMLInputElement>('input[name=base]:checked')!.value === 'archivo';
function listo() {
  const base = usarBaseArchivo() ? baseArchivo : baseGuardada;
  ($('btn-comparar') as HTMLButtonElement).disabled = !(nueva && base && $<HTMLInputElement>('corte').value);
}
function resumenTabla(t: Tabla) {
  const c = contar(t);
  return `<b>${n(t.filas.length)}</b> puestos leídos: ${n(c.vendidos)} vendidos, ${n(c.disponibles)} disponibles, ${n(c.bloqueados)} bloqueados, ${n(c.eliminados)} eliminados.`;
}

$('f-nueva').addEventListener('change', async e => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
  show('avisos', false); resultado = null; show('acciones', false); $('informe').innerHTML = ''; $('res-info').textContent = ''; show('liberar-card', false);
  try {
    const t = await leerArchivo(f);
    if (t.filas.length < 900) throw new Error(`Solo se leyeron ${t.filas.length} puestos. ¿Es la tabla de mercado 1028?`);
    nueva = { tabla: t, archivo: f.name };
    $('nueva-info').innerHTML = `<b>${esc(f.name)}</b><br>${resumenTabla(t)}`;
    const corte = corteDeNombre(f.name);
    if (corte) { const [d, m] = corte.split('-'); $<HTMLInputElement>('corte').value = `${new Date().getFullYear()}-${m}-${d}`; }
    avisos(t.avisos);
  } catch (err: any) { nueva = null; $('nueva-info').textContent = ''; avisos(['No se pudo leer el archivo: ' + (err?.message || err)]); }
  listo();
});
$('f-base').addEventListener('change', async e => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
  try {
    const t = await leerArchivo(f);
    if (t.filas.length < 900) throw new Error(`Solo se leyeron ${t.filas.length} puestos.`);
    baseArchivo = { tabla: t, archivo: f.name, corte: corteDeNombre(f.name) };
    $('base-info').innerHTML = `<b>${esc(f.name)}</b><br>${resumenTabla(t)}`;
  } catch (err: any) { baseArchivo = null; $('base-info').textContent = ''; avisos(['No se pudo leer la tabla anterior: ' + (err?.message || err)]); }
  listo();
});
document.querySelectorAll('input[name=base]').forEach(r => r.addEventListener('change', () => { show('lbl-base', usarBaseArchivo()); listo(); }));
$('corte').addEventListener('change', listo);

function avisos(l: string[]) { const el = $('avisos'); el.innerHTML = l.map(esc).join('<br>'); el.hidden = !l.length; }

// ------------------------------------------------------------------ comparar y salidas
$('btn-comparar').addEventListener('click', () => {
  const base = usarBaseArchivo() ? baseArchivo! : baseGuardada!;
  const corteB = ddmm($<HTMLInputElement>('corte').value);
  const corteA = usarBaseArchivo() ? (baseArchivo!.corte ?? 'anterior') : ddmm(baseGuardada!.fecha);
  const comp = comparar(base.tabla, nueva!.tabla);
  resultado = { comp, corteA, corteB };
  $('informe').innerHTML = informeHTML(comp, corteA, corteB, new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima' }));
  show('acciones');
  const guardable = !baseGuardada || $<HTMLInputElement>('corte').value >= baseGuardada.fecha;
  ($('btn-guardar') as HTMLButtonElement).disabled = !supabase || !guardable;
  $('res-info').innerHTML = !supabase ? 'En la demostración no se guarda.'
    : guardable ? `Al guardar, el tablero mostrará el corte del <b>${corteB}</b> y estos cambios.`
    : `Ya hay guardado un corte más nuevo (${ddmm(baseGuardada!.fecha)}): este solo se compara.`;
  void pintarPorLiberar(base.tabla);
  $('informe').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

/** Lee el plano (estado actual de cada puesto) y lista los que la tabla nueva da disponibles pero el plano no. */
async function leerPlano(): Promise<{ codigo: string; estado: string }[]> {
  const todos: { codigo: string; estado: string }[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await supabase!.from('puestos').select('codigo,estado').order('codigo').range(off, off + 999);
    if (error) throw new Error(error.message);
    todos.push(...(data as any[]));
    if (!data || data.length < 1000) return todos;
  }
}
async function pintarPorLiberar(base: Tabla) {
  const card = $('liberar-card'), lista = $('liberar-lista');
  card.hidden = false;
  if (!supabase) { $('liberar-nota').textContent = ''; lista.innerHTML = '<div class="empty">En la demostración no hay plano para comparar.</div>'; return; }
  lista.innerHTML = '<div class="empty">Comparando con el plano…</div>';
  try {
    const l = porLiberar(nueva!.tabla, await leerPlano(), base);
    $('liberar-nota').textContent = `tabla del ${ddmm($<HTMLInputElement>('corte').value)} comparada con el plano de ahora`;
    lista.innerHTML = !l.length
      ? '<p class="ok-plano">✓ Nada por liberar: todos los puestos disponibles en la tabla ya están disponibles en el plano.</p>'
      : `<p class="info-liberar">La tabla los da como <b>disponibles</b>, pero en el plano siguen ocupados. Libéralos en el panel de <a href="/admin/puestos">Puestos</a> con "Liberar puesto". Esta lista no cambia nada por sí sola.</p>
        <div class="tablewrap"><table class="cmp verde"><thead><tr><th>Puesto</th><th>Rubro</th><th>En el plano</th><th>Titular anterior</th></tr></thead><tbody>` +
        l.map(x => `<tr><td>${esc(x.codigo)}${x.codigo_plano !== x.codigo ? ` <small class="faint">(plano: ${esc(x.codigo_plano)})</small>` : ''}</td><td>${esc(x.rubro)}</td><td>Ocupado</td><td>${esc(x.titular_anterior)}</td></tr>`).join('') +
        `</tbody></table></div><p class="tot-liberar"><b>Total: ${l.length} ${l.length === 1 ? 'puesto' : 'puestos'}</b> <button class="btn sm" id="copiar-liberar">Copiar códigos</button></p>`;
    $('copiar-liberar')?.addEventListener('click', async () => { await navigator.clipboard.writeText(l.map(x => x.codigo_plano).join(', ')); toast('Códigos copiados'); });
  } catch (err: any) {
    lista.innerHTML = `<div class="empty">No se pudo leer el plano: ${esc(err?.message || err)}</div>`;
  }
}

$('btn-md').addEventListener('click', () => {
  const fecha = $<HTMLInputElement>('corte').value;
  descargar(aMarkdown(nueva!.tabla, ddmm(fecha)), rutaRespaldo(fecha).archivo);
});

// ------------------------------------------------------------------ carpeta de respaldo (.md por mes)
async function pintarCarpeta() {
  const el = $('carpeta-info');
  if (!respaldoSoportado()) { el.textContent = 'Respaldo: este navegador no deja elegir carpeta; al guardar, el .md se descarga.'; show('btn-carpeta', false); return; }
  const h = await carpetaGuardada();
  el.innerHTML = h ? `Respaldo del .md en <b>${esc(h.name)}</b>/MES/` : 'Respaldo del .md: elige la carpeta "trabajo JOHANA mejorado".';
  $('btn-carpeta').textContent = h ? 'Cambiar carpeta' : 'Elegir carpeta';
}
$('btn-carpeta').addEventListener('click', async () => {
  try { await elegirCarpeta(); await pintarCarpeta(); toast('Carpeta de respaldo guardada'); }
  catch (err: any) { if (err?.name !== 'AbortError') avisos([err?.message || String(err)]); }
});
void pintarCarpeta();

/** Escribe el .md en la carpeta del mes. Va al inicio del clic (el navegador solo pide permiso dentro de un clic). */
async function respaldar(fecha: string): Promise<string> {
  try {
    const r = await guardarRespaldo(aMarkdown(nueva!.tabla, ddmm(fecha)), fecha);
    await pintarCarpeta();
    return 'ruta' in r ? `Respaldo: <b>${esc(r.ruta)}</b>.` : `Respaldo: se descargó <b>${esc(r.descargado)}</b>; muévelo a la carpeta del mes.`;
  } catch (err: any) {
    return err?.name === 'AbortError' ? '⚠️ No se eligió carpeta: el .md no se respaldó (usa "Descargar .md").'
      : `⚠️ No se pudo respaldar el .md: ${esc(err?.message || err)} (usa "Descargar .md").`;
  }
}

$('btn-pdf').addEventListener('click', () => {
  const t = document.title;
  document.title = `Cambios_Tabla_Mercado_${resultado!.corteA}_vs_${resultado!.corteB}`; // nombre sugerido del PDF
  window.print();
  document.title = t;
});

$('btn-guardar').addEventListener('click', async () => {
  const btn = $('btn-guardar') as HTMLButtonElement;
  btn.disabled = true;
  const respaldo = await respaldar($<HTMLInputElement>('corte').value);
  const { data, error } = await supabase!.rpc('tabla_mercado_guardar', {
    p_fecha: $<HTMLInputElement>('corte').value, p_archivo: nueva!.archivo,
    p_filas: nueva!.tabla.filas, p_cambios: cambiosHistorial(resultado!.comp),
  });
  if (error) { btn.disabled = false; avisos(['No se pudo guardar: ' + error.message]); $('res-info').innerHTML = respaldo; return; }
  const d = data as any;
  baseGuardada = { tabla: nueva!.tabla, fecha: d.fecha, archivo: d.archivo };
  pintarBase();
  $('res-info').innerHTML = `Guardado el corte del <b>${ddmm(d.fecha)}</b>: ${n(d.vendidos)} vendidos de ${n(d.total)}. Actualizando el plano…`;
  // el panel de Puestos (fuente del tablero y del agente) queda igual a la tabla; los eliminados salen del plano
  const sync = await supabase!.rpc('sincronizar_plano_tabla');
  if (sync.error) {
    $('res-info').innerHTML = `Guardado el corte del <b>${ddmm(d.fecha)}</b>, pero <b>no se pudo actualizar el plano</b>: ${esc(sync.error.message)}<br>${respaldo}`;
    toast('Tabla guardada; el plano no se actualizó');
    return;
  }
  const r = sync.data as any, pl = r.plano;
  const avisosPlano = [
    r.omitidos_separados.length ? `${r.omitidos_separados.length} separados en la app no se tocaron (${esc(r.omitidos_separados.join(', '))})` : '',
    r.omitidos_en_matriz.length ? `${r.omitidos_en_matriz.length} eliminados siguen asignados en la matriz y no se borraron (${esc(r.omitidos_en_matriz.join(', '))}): corrígelos en la matriz y vuelve a guardar` : '',
    r.no_estan_en_la_tabla.length ? `${r.no_estan_en_la_tabla.length} puestos del plano no están en la tabla (${esc(r.no_estan_en_la_tabla.join(', '))})` : '',
  ].filter(Boolean);
  $('res-info').innerHTML = `Guardado el corte del <b>${ddmm(d.fecha)}</b> y <b>plano actualizado</b>: ${n(r.actualizados)} puestos cambiaron de estado y ${n(r.eliminados)} eliminados salieron del plano. ` +
    `Plano ahora: <b>${n(pl.vendidos)} ocupados · ${n(pl.disponibles)} disponibles · ${n(pl.bloqueados)} bloqueados${pl.separados ? ` · ${n(pl.separados)} separados` : ''} = ${n(pl.total)}</b>.` +
    (avisosPlano.length ? `<br>⚠️ ${avisosPlano.join('<br>⚠️ ')}` : '') + `<br>${respaldo}`;
  toast('Tabla guardada y plano actualizado');
  show('liberar-card', false);   // ya no hay nada que liberar a mano: el plano quedó igual a la tabla
});

$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('login-form').querySelector<HTMLButtonElement>('button[type=submit]')!;
  btn.disabled = true; show('login-err', false);
  const { error } = await supabase!.auth.signInWithPassword({ email: $<HTMLInputElement>('email').value.trim(), password: $<HTMLInputElement>('password').value });
  btn.disabled = false;
  if (error) { const el = $('login-err'); el.textContent = 'No se pudo iniciar sesión. Revisa correo y contraseña.'; el.hidden = false; return; }
  await entrar();
});
document.querySelectorAll('[data-logout]').forEach(b => b.addEventListener('click', async () => { if (supabase) await supabase.auth.signOut(); location.reload(); }));

iniciar();
