// Comportamiento de la barra lateral (src/components/shell/AppShell.astro): permisos por cuenta, opción
// activa, contraer/expandir recordado, submenú flotante, teclado y panel deslizable en móvil.
import { supabase } from '../supabase';
import { OPCIONES, activa, esAdministrador, inicio, type Opcion, type Perfil } from './menu';

const CLAVE = 'shell-colapsado';
const html = document.documentElement;
const shell = document.getElementById('shell') as HTMLElement;
const abrir = document.getElementById('shell-abrir') as HTMLButtonElement;
const fondo = document.getElementById('shell-fondo') as HTMLElement;
const colapsar = document.getElementById('shell-colapsar') as HTMLButtonElement;
const gate = document.getElementById(shell.dataset.gate || 'dash');
const movil = matchMedia('(max-width: 900px)');

let perfil: Perfil | null = null;

// ------------------------------------------------------------------ permisos y opción activa
const PERMISOS: Record<string, (p: Perfil) => boolean> = {
  ...Object.fromEntries((Object.values(OPCIONES) as Opcion[]).map(o => [o.id, o.puede])),
  'agente-grupo': p => OPCIONES.agente.puede(p) || OPCIONES.uso.puede(p),
};

function aplicarPerfil(p: Perfil) {
  shell.querySelectorAll<HTMLElement>('[data-perm]').forEach(li => { li.hidden = !PERMISOS[li.dataset.perm!]?.(p); });
  shell.querySelectorAll<HTMLElement>('.shell-seccion').forEach(s => { s.hidden = !s.querySelector('[data-perm]:not([hidden])'); });
  const casa = inicio(p);
  (document.getElementById('shell-inicio') as HTMLAnchorElement).href = casa;
  (document.getElementById('shell-logo') as HTMLAnchorElement).href = casa;
}

function marcarActiva() {
  const id = activa(location.pathname);
  if (!id) return;
  const el = shell.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (!el) return;
  el.classList.add('on'); el.setAttribute('aria-current', 'page');
  el.closest('.shell-grupo')?.querySelector('.shell-item')?.classList.add('on');   // el módulo padre también se marca
}

// ------------------------------------------------------------------ mostrar solo con sesión y contenido visible
function actualizar() {
  const permitido = !!perfil && (shell.dataset.solo !== 'admin' || esAdministrador(perfil));
  const visible = permitido && (!gate || !gate.hidden);
  shell.hidden = !visible;
  abrir.hidden = !visible;
  html.classList.toggle('shell-on', visible);
  if (!visible) cerrarMovil(false);
}
if (gate) new MutationObserver(actualizar).observe(gate, { attributes: true, attributeFilter: ['hidden'] });

async function cargarPerfil() {
  if (!supabase) { perfil = { rol: 'admin', acceso_gestion: 'superadmin', ver_indicadores: true, subir_tablas: true }; }   // demostración
  else {
    const uid = (await supabase.auth.getSession()).data.session?.user.id;
    if (!uid) perfil = null;
    else {
      const { data } = await supabase.from('perfiles').select('rol,acceso_gestion,ver_indicadores,subir_tablas,usar_agente').eq('id', uid).maybeSingle();
      perfil = (data as Perfil | null) ?? null;
    }
  }
  if (perfil) aplicarPerfil(perfil);
  actualizar();
}
supabase?.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'USER_UPDATED') void cargarPerfil(); });

// ------------------------------------------------------------------ contraer / expandir (escritorio)
function pintarColapso() {
  const mini = html.classList.contains('shell-mini');
  colapsar.setAttribute('aria-label', mini ? 'Expandir menú' : 'Contraer menú');
  colapsar.setAttribute('aria-expanded', String(!mini));
}
colapsar.addEventListener('click', () => {
  const mini = html.classList.toggle('shell-mini');
  try { localStorage.setItem(CLAVE, mini ? '1' : '0'); } catch { /* sin almacenamiento: no se recuerda */ }
  cerrarFlyouts();
  pintarColapso();
});

// ------------------------------------------------------------------ submenús flotantes
const grupos = [...shell.querySelectorAll<HTMLElement>('.shell-grupo')];
const botonDe = (g: HTMLElement) => g.querySelector<HTMLButtonElement>('button.shell-item')!;
const flyDe = (g: HTMLElement) => g.querySelector<HTMLElement>('.shell-flyout')!;
const subitems = (g: HTMLElement) => [...flyDe(g).querySelectorAll<HTMLElement>('li:not([hidden]) .shell-subitem')];

function abrirFly(g: HTMLElement, enfocar = false) {
  cerrarFlyouts(g);
  flyDe(g).hidden = false; botonDe(g).setAttribute('aria-expanded', 'true');
  if (enfocar) subitems(g)[0]?.focus();
}
function cerrarFly(g: HTMLElement, volver = false) {
  flyDe(g).hidden = true; botonDe(g).setAttribute('aria-expanded', 'false');
  if (volver) botonDe(g).focus();
}
function cerrarFlyouts(salvo?: HTMLElement) { grupos.forEach(g => { if (g !== salvo) cerrarFly(g); }); }

for (const g of grupos) {
  let t: number | undefined;
  botonDe(g).addEventListener('click', () => (flyDe(g).hidden ? abrirFly(g) : cerrarFly(g)));
  // con mouse en escritorio se abre al pasar; en móvil va dentro del panel y se abre con un toque
  g.addEventListener('mouseenter', () => { if (movil.matches) return; clearTimeout(t); abrirFly(g); });
  g.addEventListener('mouseleave', () => { if (movil.matches) return; t = window.setTimeout(() => cerrarFly(g), 180); });
  g.addEventListener('keydown', e => {
    const enFly = (e.target as HTMLElement).classList.contains('shell-subitem');
    if (e.key === 'Escape' && !flyDe(g).hidden) { e.preventDefault(); e.stopPropagation(); cerrarFly(g, true); }
    else if (e.key === 'ArrowRight' && !enFly) { e.preventDefault(); abrirFly(g, true); }
    else if (e.key === 'ArrowLeft' && enFly) { e.preventDefault(); cerrarFly(g, true); }
  });
  g.addEventListener('focusout', e => { if (!g.contains(e.relatedTarget as Node)) cerrarFly(g); });
}
document.addEventListener('click', e => { if (!shell.contains(e.target as Node)) cerrarFlyouts(); });

// ------------------------------------------------------------------ teclado: flechas entre opciones
shell.addEventListener('keydown', e => {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const items = [...shell.querySelectorAll<HTMLElement>('.shell-item, .shell-subitem')].filter(el => el.offsetParent !== null);
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
  items[j].focus();
});

// ------------------------------------------------------------------ móvil: panel deslizable
function abrirMovil() {
  html.classList.add('shell-abierto'); fondo.hidden = false; abrir.setAttribute('aria-expanded', 'true');
  shell.querySelector<HTMLElement>('.shell-item.on, .shell-item')?.focus();
}
function cerrarMovil(volver = true) {
  if (!html.classList.contains('shell-abierto')) return;
  html.classList.remove('shell-abierto'); fondo.hidden = true; abrir.setAttribute('aria-expanded', 'false');
  if (volver) abrir.focus();
}
abrir.addEventListener('click', abrirMovil);
fondo.addEventListener('click', () => cerrarMovil());
document.addEventListener('keydown', e => { if (e.key === 'Escape') { cerrarFlyouts(); cerrarMovil(); } });
shell.addEventListener('click', e => { if ((e.target as HTMLElement).closest('a')) cerrarMovil(false); });
movil.addEventListener('change', () => { cerrarMovil(false); cerrarFlyouts(); });

marcarActiva();
pintarColapso();
void cargarPerfil();
