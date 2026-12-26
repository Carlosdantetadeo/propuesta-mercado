// Panel /gestion/firmas: bandeja por etapa, agenda de citas y ficha de firma con escaneos.
import { supabase } from '../supabase';
import { irAlAgenteSiEsSoloAgente } from '../gestion/solo-agente';
import { codigoOrden, ETAPAS, etapa, etiquetaTipo, type Etapa } from '../matriz/calculo';
import {
  ConflictoFirma, DOC_ESCANEO, DemoFirmasRepo, SupabaseFirmasRepo, validarArchivo,
  type CambiosFirma, type DocEscaneo, type FilaFirma, type FirmasRepo, type Perfil,
} from './repo';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on = true) => { $(id).hidden = !on; };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const tz = 'America/Lima';
const fmtCita = (iso: string) => new Date(iso).toLocaleString('es-PE', { timeZone: tz, weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtHora = (iso: string) => new Date(iso).toLocaleTimeString('es-PE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
const fmtFecha = (iso: string) => new Date(iso).toLocaleString('es-PE', { timeZone: tz, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const diaLima = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: tz }); // YYYY-MM-DD
/** "2026-12-23T15:00" (hora de Lima, del input datetime-local) -> ISO con -05:00. Peru no usa horario de verano. */
const limaAISO = (v: string) => `${v}:00-05:00`;
const isoALima = (iso: string) => new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 16);

function toast(t: string) {
  const el = $('toast'); el.textContent = t; el.hidden = false;
  clearTimeout((toast as any).t); (toast as any).t = setTimeout(() => { el.hidden = true; }, 2600);
}

let repo: FirmasRepo;
let perfil: Perfil;
let filas: FilaFirma[] = [];
let filtroEtapa: Etapa | '' = '';
let vista: 'bandeja' | 'agenda' = 'bandeja';
let abierto: string | null = null;

// ------------------------------------------------------------------ arranque
async function iniciar() {
  if (!supabase) { repo = new DemoFirmasRepo(); show('demo-banner'); return entrar(); }
  repo = new SupabaseFirmasRepo(supabase);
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
    const e = $('login-err'); e.textContent = 'Tu usuario no tiene acceso al módulo de firmas.'; e.hidden = false;
    return;
  }
  perfil = p;
  show('login', false); show('dash');
  $('who').textContent = `${p.nombre} · ${p.rol === 'admin' ? 'Superadmin' : 'Comercial'}`;
  document.querySelectorAll<HTMLElement>('[data-solo-admin]').forEach(a => { a.hidden = p.rol !== 'admin'; });
  await recargar();
}

async function recargar() {
  try { filas = (await repo.bandeja()).sort((a, b) => (+(a.tipo_socio === 'COMPRADOR') - +(b.tipo_socio === 'COMPRADOR')) || a.n_orden - b.n_orden); show('load-err', false); }
  catch (e) { const el = $('load-err'); el.textContent = 'No se pudo cargar: ' + errMsg(e); el.hidden = false; }
  pintar();
  if (abierto) pintarFicha();
}

// ------------------------------------------------------------------ bandeja
const SIGUIENTE: Record<Etapa, string> = {
  sin_enviar: 'Enviar Anexo I', anexo_enviado: 'Recibir Anexo I firmado', anexo_firmado: 'Programar cita',
  cita: 'Firmar contrato', contrato_firmado: 'Completo',
};
const COLOR: Record<Etapa, string> = { sin_enviar: 'e0', anexo_enviado: 'e1', anexo_firmado: 'e2', cita: 'e3', contrato_firmado: 'e4' };

function visibles() {
  const q = $<HTMLInputElement>('q').value.trim().toUpperCase();
  return filas.filter(f => (!filtroEtapa || etapa(f) === filtroEtapa)
    && (!q || f.nombre.includes(q) || codigoOrden(f) === q || f.locales.some(l => l.includes(q))));
}

function pintar() {
  const cuenta = Object.fromEntries(ETAPAS.map(e => [e.id, 0])) as Record<Etapa, number>;
  filas.forEach(f => cuenta[etapa(f)]++);
  $('stats').innerHTML = `<button class="stat ${filtroEtapa ? '' : 'on'}" data-e=""><b>${filas.length}</b><span>Todos</span></button>` +
    ETAPAS.map(e => `<button class="stat ${COLOR[e.id]} ${filtroEtapa === e.id ? 'on' : ''}" data-e="${e.id}"><b>${cuenta[e.id]}</b><span>${e.label}</span></button>`).join('');
  const v = visibles();
  $('count').textContent = `${v.length} de ${filas.length}`;
  show('v-bandeja', vista === 'bandeja'); show('v-agenda', vista === 'agenda');
  if (vista === 'agenda') return pintarAgenda(v);
  const ahora = Date.now();
  $('rows').innerHTML = v.map(f => {
    const e = etapa(f);
    const vig = f.escaneos.filter(x => !x.anulado).length;
    const pasada = f.cita_contrato && !f.contrato_firmado && new Date(f.cita_contrato).getTime() < ahora;
    return `<tr class="clic" data-id="${f.id}">
      <td class="num n">${codigoOrden(f)}</td>
      <td class="socio"><b>${esc(f.nombre)}</b><small>${esc(f.locales.join(', ') || 'Sin locales')}</small></td>
      <td class="et"><span class="etapa ${COLOR[e]}">${ETAPAS.find(x => x.id === e)!.label}</span></td>
      <td class="cita">${f.cita_contrato ? `<span class="${pasada ? 'vencida' : ''}">${fmtCita(f.cita_contrato)}${pasada ? ' · pasó' : ''}</span>` : '<span class="faint">—</span>'}</td>
      <td class="esc">${vig ? `${vig} archivo${vig > 1 ? 's' : ''}` : '<span class="faint">—</span>'}</td>
      <td class="ult">${f.actualizado_en ? `<small>${esc(f.actualizado_por || '—')}<br>${fmtFecha(f.actualizado_en)}</small>` : '<span class="faint">—</span>'}</td>
      <td class="sig">${e === 'contrato_firmado' ? '<span class="al ok">✓ Completo</span>' : `<span class="btn sm">${SIGUIENTE[e]} →</span>`}</td>
    </tr>`;
  }).join('');
  show('empty', !v.length);
}

function pintarAgenda(v: FilaFirma[]) {
  const ahora = new Date(), hoy = diaLima(ahora), manana = diaLima(new Date(ahora.getTime() + 864e5));
  const conCita = v.filter(f => f.cita_contrato).sort((a, b) => a.cita_contrato!.localeCompare(b.cita_contrato!));
  const pasadas = conCita.filter(f => !f.contrato_firmado && new Date(f.cita_contrato!) < ahora && diaLima(new Date(f.cita_contrato!)) < hoy);
  const proximas = conCita.filter(f => diaLima(new Date(f.cita_contrato!)) >= hoy);
  const grupos = new Map<string, FilaFirma[]>();
  proximas.forEach(f => { const d = diaLima(new Date(f.cita_contrato!)); grupos.set(d, [...(grupos.get(d) || []), f]); });
  const titulo = (d: string) => d === hoy ? 'Hoy' : d === manana ? 'Mañana'
    : cap(new Date(`${d}T12:00:00-05:00`).toLocaleDateString('es-PE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }));
  const item = (f: FilaFirma, conDia = false) => `<li class="clic" data-id="${f.id}">
      <span class="hora">${conDia ? fmtCita(f.cita_contrato!) : fmtHora(f.cita_contrato!)}</span>
      <div><b>${esc(f.nombre)}</b><small>N° ${codigoOrden(f)} · ${esc(f.locales.join(', '))}${f.cita_nota ? ' · ' + esc(f.cita_nota) : ''}</small></div>
      ${f.contrato_firmado ? '<span class="al ok">✓ Firmó</span>' : `<span class="etapa ${COLOR[etapa(f)]}">${f.anexo_firmado ? 'Anexo I firmado' : 'Falta Anexo I'}</span>`}
    </li>`;
  $('v-agenda').innerHTML =
    (pasadas.length ? `<section class="agenda-dia alerta"><h3>Citas pasadas sin contrato firmado (${pasadas.length})</h3><ul>${pasadas.map(f => item(f, true)).join('')}</ul></section>` : '') +
    ([...grupos].map(([d, fs]) => `<section class="agenda-dia"><h3>${titulo(d)} <small>${fs.length} cita${fs.length > 1 ? 's' : ''}</small></h3><ul>${fs.map(f => item(f)).join('')}</ul></section>`).join('')
      || '<div class="empty">No hay citas próximas.</div>');
}

// ------------------------------------------------------------------ ficha
const filaAbierta = () => filas.find(f => f.id === abierto)!;

function abrir(id: string) {
  abierto = id;
  show('f-err', false);
  pintarFicha();
  show('ficha');
}

function cerrar() { abierto = null; show('ficha', false); }

function pintarFicha() {
  const f = filaAbierta();
  if (!f) return cerrar();
  const admin = perfil.rol === 'admin';
  $('f-titulo').textContent = f.nombre;
  $('f-sub').textContent = [`N° ${codigoOrden(f)}`, f.tipo_socio ? etiquetaTipo(f.tipo_socio) : '', f.telefono ? `Tel. ${f.telefono}` : '', f.locales.join(', ')].filter(Boolean).join(' · ');
  $<HTMLAnchorElement>('f-docs').href = `/gestion/documentos?socio=${f.id}`;
  const vig = (d: DocEscaneo) => f.escaneos.filter(e => e.documento === d && !e.anulado);
  const deshacer = (campo: string) => admin ? `<button class="link" data-quitar="${campo}">Desmarcar</button>` : '';
  const opcional = (doc: DocEscaneo) => `<label class="btn sm">Subir escaneo (opcional)…<input type="file" data-subir="${doc}" accept="application/pdf,image/jpeg,image/png" hidden /></label>`;
  const paso = (ok: boolean, activo: boolean, titulo: string, cuerpo: string) =>
    `<li class="${ok ? 'ok' : activo ? 'activo' : ''}"><i>${ok ? '✓' : ''}</i><div><b>${titulo}</b>${cuerpo}</div></li>`;
  const e = etapa(f);
  const citaVal = f.cita_contrato ? isoALima(f.cita_contrato) : '';
  const pasos = [
    paso(f.anexo_enviado, e === 'sin_enviar', 'Anexo I enviado al socio',
      f.anexo_enviado ? `<p>Enviado. ${deshacer('anexo_enviado')}</p>`
        : `<p>Imprime el Anexo I en <a href="/gestion/documentos?socio=${f.id}">Documentos</a> y entrégaselo al socio para que lo revise y firme.</p><button class="btn sm primary" data-marcar="anexo_enviado">Marcar como enviado</button>`),
    paso(f.anexo_firmado, e === 'anexo_enviado', 'Anexo I firmado',
      f.anexo_firmado ? `<p>${vig('anexo-i').length ? `Escaneo: ${esc(vig('anexo-i')[0].nombre_archivo)}` : 'Firmado (sin escaneo).'} ${deshacer('anexo_firmado')}</p>${vig('anexo-i').length ? '' : opcional('anexo-i')}`
        : `<p>Cuando el socio devuelva el Anexo I firmado, márcalo. Subir el escaneo es opcional.</p><button class="btn sm primary" data-marcar="anexo_firmado">Marcar como firmado</button> ${opcional('anexo-i')}`),
    paso(f.programado || !!f.cita_contrato, e === 'anexo_firmado', 'Cita para firmar el contrato',
      `<div class="cita-form">
        <label class="f">Fecha y hora (Lima)<input type="datetime-local" id="cita" value="${citaVal}" ${f.contrato_firmado ? 'disabled' : ''} /></label>
        <label class="f">Nota<input id="cita-nota" maxlength="200" value="${esc(f.cita_nota || '')}" placeholder="Lugar, con quién, qué traer…" ${f.contrato_firmado ? 'disabled' : ''} /></label>
        ${f.contrato_firmado ? '' : `<button class="btn sm ${f.cita_contrato ? '' : 'primary'}" id="btn-cita">${f.cita_contrato ? 'Reprogramar' : 'Programar cita'}</button>`}
      </div>${f.programado && admin && !f.contrato_firmado ? `<p>${deshacer('programado')} <span class="faint">(quita la marca de cita)</span></p>` : ''}`),
    paso(f.contrato_firmado, e === 'cita', 'Contrato firmado',
      f.contrato_firmado ? `<p>${vig('contrato').length ? `Escaneo: ${esc(vig('contrato')[0].nombre_archivo)}` : 'Firmado (sin escaneo).'} ${deshacer('contrato_firmado')}</p>${vig('contrato').length ? '' : opcional('contrato')}`
        : `<p>Después de la firma, márcalo. Subir el escaneo es opcional.</p><button class="btn sm primary" data-marcar="contrato_firmado">Marcar como firmado</button> ${opcional('contrato')}`),
  ];
  $('pasos').innerHTML = pasos.join('');
  $<HTMLTextAreaElement>('letras').value = f.letras_pendientes || '';
  $('escaneos').innerHTML = f.escaneos.map(x => `<li class="${x.anulado ? 'anulado' : ''}">
      <div><b>${DOC_ESCANEO[x.documento]}</b><small>${esc(x.nombre_archivo)} · ${(x.tamano / 1024 / 1024).toFixed(1)} MB · ${esc(x.subido_por || '—')} · ${fmtFecha(x.subido_en)}</small>
        ${x.anulado ? `<small class="motivo">Anulado: ${esc(x.anulado_motivo)}</small>` : ''}</div>
      <div class="acc"><button class="btn sm" data-ver="${x.id}">Ver</button>${admin && !x.anulado ? `<button class="btn sm" data-anular="${x.id}">Anular</button>` : ''}</div>
      <form class="anular-form" data-form="${x.id}" hidden><input maxlength="200" placeholder="Motivo (ej.: se subió el de otro socio)" required minlength="5" /><button class="btn sm">Anular escaneo</button></form>
    </li>`).join('') || '<li class="faint" style="display:block">Aún no hay escaneos.</li>';
}

async function guardar(cambios: CambiosFirma, ok: string) {
  const f = filaAbierta();
  show('f-err', false);
  try {
    await repo.actualizar(f.id, cambios, f.actualizado_en);
    toast(ok);
  } catch (e) {
    const el = $('f-err'); el.textContent = errMsg(e); el.hidden = false;
    if (!(e instanceof ConflictoFirma)) return;
  }
  await recargar();
}

async function subir(input: HTMLInputElement, doc: DocEscaneo) {
  const archivo = input.files?.[0];
  input.value = '';
  if (!archivo) return;
  const malo = validarArchivo(archivo);
  if (malo) { const el = $('f-err'); el.textContent = malo; el.hidden = false; return; }
  const lbl = input.closest('label')!;
  lbl.classList.add('cargando');
  try {
    await repo.subirEscaneo(abierto!, doc, archivo);
    toast(`${DOC_ESCANEO[doc]}: archivo guardado`);
    await recargar();
  } catch (e) {
    const el = $('f-err'); el.textContent = errMsg(e); el.hidden = false;
  } finally { lbl.classList.remove('cargando'); }
}

// ------------------------------------------------------------------ eventos
$('stats').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-e]');
  if (!b) return;
  filtroEtapa = b.dataset.e as Etapa | '';
  pintar();
});
$('vista').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-v]');
  if (!b) return;
  vista = b.dataset.v as typeof vista;
  $('vista').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  pintar();
});
$('q').addEventListener('input', pintar);
for (const id of ['rows', 'v-agenda']) $(id).addEventListener('click', e => {
  const r = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
  if (r) abrir(r.dataset.id!);
});
$('ficha').addEventListener('click', async e => {
  const t = e.target as HTMLElement;
  if (t === $('ficha') || t.closest('[data-cerrar]')) return cerrar();
  const marcar = t.closest<HTMLElement>('[data-marcar]')?.dataset.marcar;
  if (marcar) return guardar({ [marcar]: true }, 'Paso marcado');
  const quitar = t.closest<HTMLElement>('[data-quitar]')?.dataset.quitar;
  if (quitar) {
    const c: CambiosFirma = { [quitar]: false };
    if (quitar === 'programado') c.cita_contrato = null;
    return guardar(c, 'Paso desmarcado');
  }
  if (t.id === 'btn-cita') {
    const v = $<HTMLInputElement>('cita').value;
    if (!v) { const el = $('f-err'); el.textContent = 'Elige la fecha y hora de la cita.'; el.hidden = false; return; }
    return guardar({ programado: true, cita_contrato: limaAISO(v), cita_nota: $<HTMLInputElement>('cita-nota').value }, 'Cita guardada');
  }
  if (t.id === 'btn-letras') return guardar({ letras_pendientes: $<HTMLTextAreaElement>('letras').value }, 'Pendientes guardados');
  const ver = t.closest<HTMLElement>('[data-ver]')?.dataset.ver;
  if (ver) {
    const x = filaAbierta().escaneos.find(s => s.id === ver)!;
    const w = window.open('', '_blank');
    try { const url = await repo.verEscaneo(x); if (w) w.location.href = url; }
    catch (err) { w?.close(); const el = $('f-err'); el.textContent = errMsg(err); el.hidden = false; }
    return;
  }
  const anular = t.closest<HTMLElement>('[data-anular]')?.dataset.anular;
  if (anular) { const fm = document.querySelector<HTMLFormElement>(`[data-form="${anular}"]`)!; fm.hidden = !fm.hidden; fm.querySelector('input')!.focus(); }
});
$('ficha').addEventListener('change', e => {
  const i = e.target as HTMLInputElement;
  if (i.dataset.subir) subir(i, i.dataset.subir as DocEscaneo);
  if (i.id === 'otro-file') subir(i, $<HTMLSelectElement>('otro-doc').value as DocEscaneo);
});
$('ficha').addEventListener('submit', async e => {
  const fm = (e.target as HTMLElement).closest<HTMLFormElement>('[data-form]');
  if (!fm) return;
  e.preventDefault();
  try {
    await repo.anularEscaneo(fm.dataset.form!, fm.querySelector('input')!.value);
    toast('Escaneo anulado');
    await recargar();
  } catch (err) { const el = $('f-err'); el.textContent = errMsg(err); el.hidden = false; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && abierto) cerrar(); });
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

iniciar();
