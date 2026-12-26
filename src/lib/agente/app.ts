// Interfaz del agente de voz (/agente). El navegador solo habla con /api/agent enviando la sesion de
// Supabase: las claves de Groq, Google y Claude nunca llegan aqui. La memoria de la conversacion es
// corta (6 turnos), vive en sessionStorage, vence a los 30 minutos y se borra al salir.
// Sin Supabase configurado (desarrollo): modo demostracion con datos ficticios, calculado en el navegador.
import { supabase } from '../supabase';
import { DemoRepo } from '../matriz/repo';
import { diaLima } from '../documentos/datos';
import { ejecutar, type Respuesta } from './herramientas';
import { elegirSinIA, type Turno } from './modelo';
import { dibujar } from './grafico';
import type { Salida } from './servidor';
import type { DatosIndicadores } from '../indicadores/datos';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const show = (id: string, on = true) => { $(id).hidden = !on; };

const MEMORIA = 'agente-memoria';
const VENCE_MS = 30 * 60_000;
const MAX_GRABACION_MS = 30_000;
let demo: DatosIndicadores | null = null;
let vozActiva = localStorage.getItem('agente-voz') !== 'no';
let ocupado = false;

// ------------------------------------------------------------------ memoria corta
function leerMemoria(): Turno[] {
  try {
    const m = JSON.parse(sessionStorage.getItem(MEMORIA) || 'null');
    return m && Date.now() - m.t < VENCE_MS ? m.turnos : [];
  } catch { return []; }
}
function guardarMemoria(nuevos: Turno[]) {
  const turnos = [...leerMemoria(), ...nuevos].slice(-6);
  sessionStorage.setItem(MEMORIA, JSON.stringify({ t: Date.now(), turnos }));
}

// ------------------------------------------------------------------ arranque
async function iniciar() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope: '/agente' }).catch(() => {});
  if (!supabase) {
    demo = await datosDemo();
    show('demo-banner'); show('app'); vozActiva = false; pintarVoz(); $('btn-voz').hidden = true;
    return;
  }
  const { data } = await supabase.auth.getSession();
  if (data.session) return entrar();
  show('login');
}

async function entrar() {
  const { data, error } = await supabase!.rpc('ver_indicadores');
  if (error || data !== true) {
    await supabase!.auth.signOut();
    show('app', false); show('login');
    const e = $('login-err'); e.textContent = 'Tu cuenta no tiene acceso al agente de indicadores.'; e.hidden = false;
    return;
  }
  show('login', false); show('app'); pintarVoz();
  // Indicadores y "Uso del agente" solo para el tablero completo; el gerente (usar_agente) solo ve el agente
  supabase!.rpc('ver_registro_agente').then(({ data: completo }) => { show('btn-ind', completo === true); show('btn-uso', completo === true); });
}

$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('login-form').querySelector<HTMLButtonElement>('button[type=submit]')!;
  btn.disabled = true; show('login-err', false);
  const { error } = await supabase!.auth.signInWithPassword({ email: $<HTMLInputElement>('email').value.trim(), password: $<HTMLInputElement>('password').value });
  btn.disabled = false;
  if (error) { const el = $('login-err'); el.textContent = 'No se pudo iniciar sesión. Revisa correo y contraseña.'; el.hidden = false; return; }
  await entrar();
});

$('btn-salir').addEventListener('click', async () => {
  sessionStorage.removeItem(MEMORIA);
  if (supabase) await supabase.auth.signOut();
  location.reload();
});

// ------------------------------------------------------------------ conversacion
const chat = () => $('chat');
function burbuja(html: string, clase: string) {
  show('bienvenida', false);
  const d = document.createElement('div');
  d.className = `ag-msg ${clase}`;
  d.innerHTML = html;
  chat().appendChild(d);
  d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return d;
}

const fHora = (iso: string) => new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function pieDatos(datosAl: Record<string, string>) {
  const f = Object.values(datosAl).filter(Boolean).sort().pop();
  return f ? `Datos de la hoja de Drive al ${fHora(f)}` : 'Sin carga registrada desde la hoja de Drive';
}

function htmlRespuesta(r: Respuesta, s: Pick<Salida, 'entendi' | 'datosAl' | 'aviso' | 'modo'>) {
  const cifras = r.cifras.length ? `<div class="ag-cifras">${r.cifras.map(c => `<div class="ag-cifra${c.alerta ? ' alerta' : ''}"><span>${esc(c.label)}</span><b>${esc(c.valor)}</b>${c.nota ? `<small>${esc(c.nota)}</small>` : ''}</div>`).join('')}</div>` : '';
  return `${s.entendi ? `<p class="ag-entendi">Entendí: <i>${esc(s.entendi)}</i></p>` : ''}
    <h3>${esc(r.titulo)}</h3>
    <p class="ag-texto">${esc(r.texto)}</p>
    ${cifras}
    ${r.grafico ? dibujar(r.grafico) : ''}
    <p class="ag-pie">${esc(r.periodo)} · ${esc(r.filtros)} · ${esc(pieDatos(s.datosAl))}${s.modo === 'sin_ia' ? ' · modo sin IA' : ''}</p>
    ${s.aviso ? `<p class="ag-aviso-voz">${esc(s.aviso)}</p>` : ''}`;
}

async function preguntar(entrada: { pregunta?: string; audio?: { datos: string; tipo: string } }) {
  if (ocupado) return;
  if (!navigator.onLine && !demo) { show('offline'); return; }
  ocupado = true; botones();
  if (entrada.pregunta) burbuja(esc(entrada.pregunta), 'usuario');
  const espera = burbuja('<span class="ag-puntos" aria-label="Pensando"><i></i><i></i><i></i></span>', 'agente');
  try {
    const s = demo ? responderDemo(entrada.pregunta ?? '') : await llamarServidor(entrada);
    if (s.respuesta) espera.innerHTML = htmlRespuesta(s.respuesta, s);
    else espera.innerHTML = `${s.entendi ? `<p class="ag-entendi">Entendí: <i>${esc(s.entendi)}</i></p>` : ''}<p class="ag-texto">${esc(s.mensaje ?? '')}</p>${s.aviso ? `<p class="ag-aviso-voz">${esc(s.aviso)}</p>` : ''}`;
    if (s.consulta) agregarValoracion(espera, s.consulta);
    if (entrada.audio && s.entendi) espera.insertAdjacentHTML('beforebegin', `<div class="ag-msg usuario">🎤 ${esc(s.entendi)}</div>`);
    guardarMemoria([{ rol: 'usuario', texto: entrada.pregunta ?? s.entendi ?? '' }, { rol: 'agente', texto: s.respuesta?.texto ?? s.mensaje ?? '' }]);
    if (s.audio) reproducir(s.audio);
  } catch (e: any) {
    espera.classList.add('error');
    espera.innerHTML = `<p class="ag-texto">${esc(e?.message || 'No se pudo responder. Vuelve a intentar.')}</p>`;
  } finally {
    ocupado = false; botones();
  }
}

/** 👍 / 👎 bajo cada respuesta registrada. Con 👎 se puede decir qué se esperaba (opcional). */
function agregarValoracion(burbujaAgente: HTMLElement, consulta: number) {
  const caja = document.createElement('div');
  caja.className = 'ag-valorar';
  caja.innerHTML = `<span>¿Te sirvió?</span><button type="button" data-v="1" aria-label="Sí, me sirvió">👍</button><button type="button" data-v="-1" aria-label="No, no entendió">👎</button>`;
  burbujaAgente.appendChild(caja);
  caja.addEventListener('click', async ev => {
    const b = (ev.target as HTMLElement).closest('button');
    if (!b) return;
    const valoracion = Number(b.dataset.v) as 1 | -1;
    let comentario: string | undefined;
    if (valoracion === -1 && !caja.querySelector('input')) {
      caja.innerHTML = `<span>¿Qué esperabas? (opcional)</span><input type="text" maxlength="300" aria-label="Qué esperabas"><button type="button" data-v="-1" class="ag-enviar">Enviar</button>`;
      (caja.querySelector('input') as HTMLInputElement).focus();
      return;
    }
    comentario = (caja.querySelector('input') as HTMLInputElement | null)?.value.trim() || undefined;
    caja.innerHTML = '<span>Guardando…</span>';
    try {
      const { data } = await supabase!.auth.getSession();
      const r = await fetch('/api/agent-valorar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify({ consulta, valoracion, comentario }),
      });
      caja.innerHTML = r.ok ? `<span>${valoracion === 1 ? '👍 Gracias' : '👎 Gracias, lo revisaremos'}</span>` : '<span>No se pudo guardar.</span>';
    } catch { caja.innerHTML = '<span>Sin conexión: no se guardó.</span>'; }
  });
}

async function llamarServidor(entrada: { pregunta?: string; audio?: { datos: string; tipo: string } }): Promise<Salida> {
  const { data } = await supabase!.auth.getSession();
  if (!data.session) { location.reload(); throw new Error('Tu sesión venció.'); }
  let r: Response;
  try {
    r = await fetch('/api/agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ ...entrada, historial: leerMemoria(), voz: vozActiva }),
    });
  } catch { throw new Error('Sin conexión con el servidor. Revisa tu internet.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'No se pudo responder. Vuelve a intentar.');
  return j as Salida;
}

function botones() {
  $<HTMLButtonElement>('btn-enviar').disabled = ocupado;
  $<HTMLButtonElement>('btn-mic').disabled = ocupado || !!demo;
}

$('barra').addEventListener('submit', e => {
  e.preventDefault();
  const i = $<HTMLInputElement>('pregunta');
  const t = i.value.trim();
  if (!t) return;
  desbloquearAudio();
  i.value = '';
  preguntar({ pregunta: t });
});
document.querySelectorAll<HTMLButtonElement>('.ag-sug').forEach(b => b.addEventListener('click', () => { desbloquearAudio(); preguntar({ pregunta: b.textContent!.trim() }); }));

// ------------------------------------------------------------------ voz: reproducir
// Un solo reproductor: Safari solo deja reproducir audio que se "desbloqueo" con un toque del usuario.
const reproductor = new Audio();
let desbloqueado = false;
function silencio() {
  const b = new DataView(new ArrayBuffer(46));
  const s = (o: number, t: string) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); b.setUint32(4, 38, true); s(8, 'WAVE'); s(12, 'fmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, 2, true);
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
}
function desbloquearAudio() {
  if (desbloqueado || !vozActiva) return;
  desbloqueado = true;
  reproductor.src = silencio();
  reproductor.play().then(() => reproductor.pause()).catch(() => { desbloqueado = false; });
}
function reproducir(b64: string) {
  if (!vozActiva) return;
  reproductor.src = `data:audio/mpeg;base64,${b64}`;
  reproductor.play().then(() => show('btn-parar')).catch(() => {});
}
reproductor.addEventListener('ended', () => show('btn-parar', false));
reproductor.addEventListener('pause', () => show('btn-parar', false));
$('btn-parar').addEventListener('click', () => { reproductor.pause(); reproductor.currentTime = 0; });

function pintarVoz() {
  const b = $('btn-voz');
  b.textContent = vozActiva ? '🔊 Voz' : '🔇 Sin voz';
  b.setAttribute('aria-pressed', String(vozActiva));
}
$('btn-voz').addEventListener('click', () => {
  vozActiva = !vozActiva;
  localStorage.setItem('agente-voz', vozActiva ? 'si' : 'no');
  if (!vozActiva) reproductor.pause();
  pintarVoz();
});

// ------------------------------------------------------------------ voz: grabar (mantener pulsado o tocar)
let grabador: MediaRecorder | null = null;
let trozos: Blob[] = [];
let corte: ReturnType<typeof setTimeout> | undefined;
let inicioToque = 0;
const estado = (t: string) => { $('estado-mic').textContent = t; };

function tipoAudio() {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']) if (MediaRecorder.isTypeSupported?.(t)) return t;
  return '';
}

async function empezar() {
  if (grabador || ocupado) return;
  desbloquearAudio();
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { estado('Este navegador no permite grabar. Escribe la pregunta.'); return; }
  let flujo: MediaStream;
  try { flujo = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { estado('Sin permiso de micrófono. Puedes escribir la pregunta.'); return; }
  const tipo = tipoAudio();
  grabador = new MediaRecorder(flujo, tipo ? { mimeType: tipo } : undefined);
  trozos = [];
  grabador.ondataavailable = e => { if (e.data.size) trozos.push(e.data); };
  grabador.onstop = async () => {
    flujo.getTracks().forEach(t => t.stop());
    const mime = grabador?.mimeType || tipo || 'audio/webm';
    grabador = null;
    $('btn-mic').classList.remove('grabando');
    const blob = new Blob(trozos, { type: mime });
    if (blob.size < 2000) { estado('No escuché nada. Mantén pulsado mientras hablas.'); return; }
    estado('');
    const datos = await new Promise<string>(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] ?? ''); fr.readAsDataURL(blob); });
    preguntar({ audio: { datos, tipo: mime } });
  };
  grabador.start();
  $('btn-mic').classList.add('grabando');
  estado('Escuchando… suelta para enviar (máximo 30 segundos).');
  corte = setTimeout(parar, MAX_GRABACION_MS);
}
function parar() {
  clearTimeout(corte);
  if (grabador?.state === 'recording') grabador.stop();
}

const mic = $('btn-mic');
mic.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (grabador) { parar(); return; }          // segundo toque: termina (modo tocar para empezar y parar)
  inicioToque = Date.now();
  empezar();
});
mic.addEventListener('pointerup', () => {
  if (grabador && Date.now() - inicioToque > 400) parar();   // mantener pulsado: soltar envia
  else if (grabador) estado('Grabando… toca otra vez para enviar.');
});
mic.addEventListener('contextmenu', e => e.preventDefault());

// ------------------------------------------------------------------ conexion
const red = () => show('offline', !navigator.onLine && !demo);
addEventListener('online', red); addEventListener('offline', red); red();

// ------------------------------------------------------------------ demostracion (sin base de datos)
async function datosDemo(): Promise<DatosIndicadores> {
  const carga = await new DemoRepo().cargar();
  const rubros = ['ABARROTES', 'FRUTAS', 'VERDURAS', 'CARNE', 'POLLO', 'PATIO DE COMIDAS', 'SERVICIOS'];
  carga.puestos = Array.from({ length: 1009 }, (_, i) => ({
    codigo: `D-${i + 1}`, area: 9, precio: 66000, rubro: rubros[i % 7],
    estado: i % 15 === 0 && i < 1005 ? 'bloqueado' : (i * 37) % 100 < 56 ? 'vendido' : 'disponible',
  }));
  const tablas = ([['01', 673, 336, 0], ['07', 665, 344, 0], ['14', 645, 364, 0], ['17', 547, 395, 67], ['22', 523, 419, 67]] as const)
    .map(([d, v, di, b]) => ({ fecha: `2026-12-${d}`, total: 1009, vendidos: v, disponibles: di, separados: 0, bloqueados: b }));
  return {
    carga, historial: [], tablas, tablaPuestos: [], cambios: [], titularidadesMes: 0, faltaTablas: false,
    liberaciones: [{ fecha: '2026-12-22', codigo: 'D-12', antes: 'vendido' }, { fecha: '2026-12-18', codigo: 'D-210', antes: 'vendido' }],
  };
}
function responderDemo(pregunta: string): Salida {
  const hoy = diaLima(new Date().toISOString());
  const e = elegirSinIA(pregunta, hoy);
  const datosAl = { SOCIOS: new Date().toISOString() };
  return e.tipo === 'herramienta'
    ? { respuesta: ejecutar(e.nombre, e.params, { ...demo!, hoy }), datosAl, modo: 'sin_ia' }
    : { mensaje: e.texto, datosAl, modo: 'sin_ia' };
}

iniciar();
