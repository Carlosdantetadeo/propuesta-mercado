// /admin/tablas: subir el Excel de la tabla de mercado, convertirlo a .md, compararlo con la tabla
// anterior y guardarlo en el historial del tablero. Todo con reglas fijas (./mercado, ./informe).
import { readSheet } from 'read-excel-file/browser';
import { supabase } from '../supabase';
import { aMarkdown, cambiosHistorial, celdasDeMd, comparar, contar, corteDeNombre, leerFilas, type Comparativo, type Fila, type Tabla } from './mercado';
import { informeHTML } from './informe';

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
  show('link-puestos', perfil.rol === 'admin');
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
  show('avisos', false); resultado = null; show('acciones', false); $('informe').innerHTML = ''; $('res-info').textContent = '';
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
  $('informe').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

$('btn-md').addEventListener('click', () => {
  const corte = ddmm($<HTMLInputElement>('corte').value);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([aMarkdown(nueva!.tabla, corte)], { type: 'text/markdown;charset=utf-8' }));
  a.download = `TABLA_DE_MERCADO_1028_actualizado_${corte}.md`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('btn-pdf').addEventListener('click', () => {
  const t = document.title;
  document.title = `Cambios_Tabla_Mercado_${resultado!.corteA}_vs_${resultado!.corteB}`; // nombre sugerido del PDF
  window.print();
  document.title = t;
});

$('btn-guardar').addEventListener('click', async () => {
  const btn = $('btn-guardar') as HTMLButtonElement;
  btn.disabled = true;
  const { data, error } = await supabase!.rpc('tabla_mercado_guardar', {
    p_fecha: $<HTMLInputElement>('corte').value, p_archivo: nueva!.archivo,
    p_filas: nueva!.tabla.filas, p_cambios: cambiosHistorial(resultado!.comp),
  });
  if (error) { btn.disabled = false; avisos(['No se pudo guardar: ' + error.message]); return; }
  const d = data as any;
  baseGuardada = { tabla: nueva!.tabla, fecha: d.fecha, archivo: d.archivo };
  pintarBase();
  $('res-info').innerHTML = `Guardado el corte del <b>${ddmm(d.fecha)}</b>: ${n(d.vendidos)} vendidos de ${n(d.total)}. Ya se ve en el tablero.`;
  toast('Tabla guardada en el historial');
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
