// Constancia de accionista (CONSTANCIA.odt) en bloque: elegir socios A/B/C uno por uno,
// todos o por seleccion, y sacar una hoja A4 por socio en una sola impresion.
// El texto es el del documento oficial; solo cambian N°, nombre, DNI y fecha.
import type { DocsRepo, FilaConstancia, FilaSocio } from './repo';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const TIPOS = ['A', 'B', 'C'];
/** Fecha con que salen las constancias (pedido 2026-12-21); se puede cambiar en la ventana. */
const FECHA_CONSTANCIA = '2026-12-22';

type Trato = { al: string; ident: string };
const SENORA: Trato = { al: 'a la señora', ident: 'identificada' };
const SENOR: Trato = { al: 'al señor', ident: 'identificado' };
const SIN_GENERO: Trato = { al: 'al señor(a)', ident: 'identificado(a)' };

function trato(estadoCivil: string | null): Trato {
  if (/A$/.test(estadoCivil || '')) return SENORA;
  if (/O$/.test(estadoCivil || '')) return SENOR;
  return SIN_GENERO;
}

/** Del segundo titular no se guarda el sexo: si es el conyuge, se asume el opuesto del primero. */
function trato2(s: FilaConstancia): Trato {
  const t = trato(s.estado_civil);
  return !s.segundo_conyuge || t === SIN_GENERO ? SIN_GENERO : t === SENORA ? SENOR : SENORA;
}

/** "a la señora X identificada con DNI N° 1 y al señor Y identificado con DNI N° 2" */
function personas(s: FilaConstancia) {
  const una = (t: Trato, nombre: string, dni: string | null) => `${t.al} <b>${esc(nombre)}</b> ${t.ident} con <b>DNI N° ${esc(dni)}</b>`;
  return una(trato(s.estado_civil), s.nombre, s.dni) + (s.nombre2 ? ` y ${una(trato2(s), s.nombre2, s.dni2)}` : '');
}

function fechaTexto(iso: string, diaEnBlanco: boolean) {
  const [y, m, d] = iso.split('-').map(Number);
  const dia = diaEnBlanco ? 'a los ……… días' : d === 1 ? 'al 1 día' : `a los ${d} días`;
  return `Suscrito en Independencia, ${dia} del mes de ${MESES[m - 1]} del año ${y}.`;
}

function hoja(s: FilaConstancia, fecha: string, diaEnBlanco: boolean, logo: string) {
  const dos = !!s.nombre2;
  return `<section class="hoja">
  <div class="cab"><span class="num">${s.n_orden}</span><img src="${logo}" alt="" /></div>
  <p class="tit">CONSTANCIA</p>
  <p class="j">Conste por el presente documento que en la fecha, el suscrito <b>VICTOR AUGUSTO DAVILA REQUE</b>, identificado con Documento Nacional de Identidad N° 16494140, en mi condición de Gerente General y en representación de la empresa <b>SOCIEDAD PROPIETARIOS MERCADOS MAYORISTAS LIMA NORTE S.A.</b>, con RUC N° 20615241700, con domicilio en APV Las Casuarinas Tercera Etapa, Manzana E, Lote 11 en el distrito de Carabayllo, dejo constancia que venimos efectuando los trámites y gestiones con la finalidad de integrar ${personas(s)}, como ${dos ? 'accionistas' : 'accionista'} de la empresa, condición que se hará efectiva a más tardar antes de concluir el trimestre del año 2027.</p>
  <p class="j">Procediendo a suscribir ambas partes en señal de conformidad.</p>
  <p class="j">${fechaTexto(fecha, diaEnBlanco)}</p>
  <div class="firmas${dos ? ' tres' : ''}">
    <div><span class="linea"></span>VICTOR AUGUSTO DAVILA REQUE<br>Gerente General<br>SOCIEDAD PROPIETARIOS MERCADOS<br>MAYORISTAS LIMA NORTE S.A.</div>
    <div><span class="linea"></span>${esc(s.nombre)}<br>DNI: ${esc(s.dni)}</div>${dos ? `
    <div><span class="linea"></span>${esc(s.nombre2)}<br>DNI: ${esc(s.dni2)}</div>` : ''}
  </div>
</section>`;
}

const ESTILO = `
  @page{size:A4;margin:0}
  html,body{margin:0;background:#e9ece6}
  .hoja{box-sizing:border-box;width:210mm;height:297mm;margin:22px auto;padding:25mm 30mm;background:#fff;box-shadow:0 2px 14px #0b140f26;
    font:11pt/1.5 Arial,Arimo,Helvetica,sans-serif;color:#000;overflow:hidden}
  .cab{position:relative;text-align:center;height:27mm}
  .cab img{height:26mm}
  .num{position:absolute;left:0;top:2mm;font:36pt/1 Calibri,Carlito,sans-serif}
  .tit{text-align:center;font-weight:bold;text-decoration:underline;margin:7mm 0 8mm}
  .j{text-align:justify;margin:0 0 1.5em}
  .firmas{display:grid;grid-template-columns:1fr 1fr;gap:12mm;margin-top:28mm;font-size:9pt;line-height:1.25}
  .linea{display:block;border-top:1px solid #000;width:62mm;margin-bottom:3px}
  .firmas.tres{grid-template-columns:repeat(3,1fr);gap:7mm}.firmas.tres .linea{width:100%}
  @media screen{body{zoom:var(--ajuste,1)}}
  @media print{html,body{background:#fff}.hoja{margin:0;box-shadow:none;break-after:page}.hoja:last-child{break-after:auto}}`;

const FUENTES = 'https://fonts.googleapis.com/css2?family=Arimo:wght@400;700&family=Carlito&display=block';

/** Documento HTML completo: una hoja A4 por socio. */
export function documentoConstancias(datos: FilaConstancia[], fecha: string, diaEnBlanco: boolean, logo: string) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Constancias</title>
    <link rel="stylesheet" href="${FUENTES}"><style>${ESTILO}</style></head><body>${datos.map(s => hoja(s, fecha, diaEnBlanco, logo)).join('')}</body></html>`;
}

export function iniciarConstancias(opts: {
  repo: () => DocsRepo;
  fechaHoy: () => string;
  abrirVista: (titulo: string) => HTMLIFrameElement;
  listaVista: () => void;
}) {
  const elegidos = new Set<string>();
  let tipo = '';
  let todas: FilaSocio[] = [];

  const socios = () => todas.filter(f => TIPOS.includes(f.tipo_socio || ''));
  const visibles = () => {
    const q = $<HTMLInputElement>('ca-q').value.trim().toUpperCase();
    return socios().filter(f => (!tipo || f.tipo_socio === tipo) &&
      (!q || f.nombre.toUpperCase().includes(q) || String(f.n_orden) === q || f.locales.some(l => l.toUpperCase() === q)));
  };

  function pintar() {
    const v = visibles();
    $('ca-lista').innerHTML = v.map(f => `<li><label>
      <input type="checkbox" data-id="${f.id}" ${elegidos.has(f.id) ? 'checked' : ''} />
      <span class="n">${f.n_orden}</span><span class="t">${esc(f.tipo_socio)}</span>
      <span class="nom">${esc(f.nombre)}<small>DNI ${esc(f.dni || '—')}</small></span></label></li>`).join('')
      || '<li class="vacio">Sin resultados</li>';
    const todosVis = v.length > 0 && v.every(f => elegidos.has(f.id));
    $<HTMLInputElement>('ca-todos').checked = todosVis;
    $('ca-cuenta').textContent = `${elegidos.size} de ${socios().length} socios elegidos`;
    const b = $<HTMLButtonElement>('ca-imprimir');
    b.disabled = !elegidos.size;
    b.textContent = elegidos.size ? `Ver e imprimir ${elegidos.size} constancia${elegidos.size > 1 ? 's' : ''}` : 'Ver e imprimir';
  }

  async function abrir() {
    $<HTMLInputElement>('ca-fecha').value = $<HTMLInputElement>('ca-fecha').value || FECHA_CONSTANCIA;
    $('ca-err').hidden = true;
    $('constancias').hidden = false;
    $('ca-lista').innerHTML = '<li class="vacio">Cargando socios…</li>';
    try { todas = await opts.repo().buscar(''); }
    catch (e) { const err = $('ca-err'); err.textContent = e instanceof Error ? e.message : String(e); err.hidden = false; }
    pintar();
  }

  async function imprimir() {
    const btn = $<HTMLButtonElement>('ca-imprimir');
    const fecha = $<HTMLInputElement>('ca-fecha').value || FECHA_CONSTANCIA;
    const enBlanco = $<HTMLInputElement>('ca-dia-blanco').checked;
    const err = $('ca-err'); err.hidden = true;
    btn.disabled = true; btn.textContent = 'Preparando…';
    try {
      const datos = await opts.repo().constancias([...elegidos], fecha);
      const sinDni = datos.filter(d => !d.dni).map(d => `N° ${d.n_orden} ${d.nombre}`);
      if (sinDni.length) throw new Error(`Falta el DNI en la matriz de: ${sinDni.slice(0, 5).join('; ')}${sinDni.length > 5 ? '…' : ''}`);
      $('constancias').hidden = true;
      const frame = opts.abrirVista(`Constancias <small>${datos.length} pág.</small>`);
      const d = frame.contentDocument!;
      const logo = `${location.origin}/brand/logo-constancia.png`;
      d.open();
      d.write(documentoConstancias(datos, fecha, enBlanco, logo));
      d.close();
      await Promise.all([...d.images].map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))));
      await d.fonts?.ready;
      const ajustar = () => d.documentElement.style.setProperty('--ajuste', String(Math.min(1, (frame.clientWidth || 800) / (210 * 96 / 25.4 + 24))));
      ajustar(); frame.contentWindow?.addEventListener('resize', ajustar);
      opts.listaVista();
    } catch (e) {
      err.textContent = e instanceof Error ? e.message : String(e); err.hidden = false;
    } finally { pintar(); }
  }

  $('btn-constancias').addEventListener('click', abrir);
  $('ca-cerrar').addEventListener('click', () => { $('constancias').hidden = true; });
  $('ca-q').addEventListener('input', pintar);
  $('ca-tipos').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tipo]');
    if (!b) return;
    tipo = b.dataset.tipo!;
    $('ca-tipos').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    pintar();
  });
  $('ca-todos').addEventListener('change', e => {
    const on = (e.target as HTMLInputElement).checked;
    for (const f of visibles()) if (on) elegidos.add(f.id); else elegidos.delete(f.id);
    pintar();
  });
  $('ca-ninguno').addEventListener('click', () => { elegidos.clear(); pintar(); });
  $('ca-lista').addEventListener('change', e => {
    const i = e.target as HTMLInputElement;
    if (!i.dataset.id) return;
    if (i.checked) elegidos.add(i.dataset.id); else elegidos.delete(i.dataset.id);
    pintar();
  });
  $('ca-imprimir').addEventListener('click', imprimir);
}
