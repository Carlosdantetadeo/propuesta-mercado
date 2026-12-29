// Interfaz de /gestion/matriz. La autorizacion real la hace la base (RLS + aal2);
// aqui solo se guia al usuario (login -> 2FA -> panel) y se deshabilita la edicion
// si no es el editor de la matriz.
import { supabase } from '../supabase';
import { irAlAgenteSiEsSoloAgente } from '../gestion/solo-agente';
import { volverA } from '../gestion/acceso';
import {
  alertas, codigoOrden, cronograma, dniValido, ESTADOS_CIVILES, ETAPAS, etapa, etiquetaTipo, firmasVacias, mismoGrupo, pctInicial, resumen, segundoTitular,
  type Firmas, type Parametros, type Socio,
} from './calculo';
import { aCSV, fechaPago3Meses, reporte, REPORTES, type IdReporte } from './reportes';
import { conceptos, estadoCuenta, etiquetaConcepto, MEDIOS, montoSugerido, type ConceptoPago, type Pago } from './pagos';
import { ConflictoError, DemoRepo, SupabaseRepo, type DatosSocio, type LocalInput, type MatrizRepo, type NuevoTitular, type PuestoRef, type CargaEstado } from './repo';

// ------------------------------------------------------------------ utilidades
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const usd = (n: number) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(n || 0);
const usd0 = (n: number) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n || 0);
const pct = (c: number | null) => (c == null ? '—' : `${(c * 100).toFixed(3)}%`);
const fecha = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
const show = (id: string, on = true) => { $(id).hidden = !on; };
function toast(t: string) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = t;
  document.body.appendChild(el); setTimeout(() => el.remove(), 3200);
}
function err(id: string, msg: string | null) { const e = $(id); e.textContent = msg || ''; e.hidden = !msg; }

// ------------------------------------------------------------------ estado
let repo: MatrizRepo;
let socios: Socio[] = [];
let params: Parametros;
let coefs = new Map<number, number>();
let puestos = new Map<string, PuestoRef>();
let editor = false;
let mfaFactorId = '';

// ================================================================== acceso
async function boot() {
  if (!supabase) { repo = new DemoRepo(); show('demo-banner'); return entrar(); }
  repo = new SupabaseRepo(supabase);
  const { data } = await supabase.auth.getSession();
  if (!data.session) return show('login');
  await despuesDeLogin();
}

async function despuesDeLogin() {
  const sb = supabase!;
  const uid = (await sb.auth.getUser()).data.user?.id;
  const { data: perfil } = await sb.from('perfiles').select('acceso_gestion,sin_2fa').eq('id', uid!).maybeSingle();
  // los comerciales no ven la matriz: van directo a Documentos
  if (perfil?.acceso_gestion === 'comercial') { location.href = '/gestion/documentos'; return; }
  if (perfil?.acceso_gestion !== 'superadmin') {
    if (await irAlAgenteSiEsSoloAgente(sb)) return;
    await sb.auth.signOut(); show('mfa', false); show('enroll', false); show('login');
    return err('login-err', 'Tu cuenta no tiene acceso a Gestión. Pídeselo al superadministrador.');
  }
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === 'aal2' || (perfil as { sin_2fa?: boolean }).sin_2fa) return entrarOVolver();   // sin_2fa: exenta (202612290002)
  const { data: factores } = await sb.auth.mfa.listFactors();
  const verificado = factores?.totp.find(f => f.status === 'verified');
  show('login', false);
  if (verificado) { mfaFactorId = verificado.id; show('mfa'); $<HTMLInputElement>('mfa-code').focus(); return; }
  // Primera vez: limpiar intentos de activacion a medias y mostrar el QR.
  for (const f of factores?.all || []) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'PROMASA matriz' });
  if (error || !data) { show('login'); return err('login-err', 'No se pudo iniciar la activación del 2FA: ' + (error?.message || '')); }
  mfaFactorId = data.id;
  $<HTMLImageElement>('enroll-qr').src = data.totp.qr_code;
  $('enroll-secret').textContent = data.totp.secret;
  show('enroll');
}

async function verificarCodigo(inputId: string, errId: string) {
  const code = $<HTMLInputElement>(inputId).value.replace(/\D/g, '');
  if (code.length !== 6) return err(errId, 'El código tiene 6 dígitos.');
  const { error } = await supabase!.auth.mfa.challengeAndVerify({ factorId: mfaFactorId, code });
  if (error) return err(errId, 'Código incorrecto o vencido. Espera el siguiente y vuelve a intentar.');
  show('mfa', false); show('enroll', false);
  await entrarOVolver();
}

/** Tras el 2FA: si venia de Documentos o Firmas, regresa alli. */
function entrarOVolver() {
  const v = volverA();
  if (v) { location.href = v; return; }
  return entrar();
}

async function entrar() {
  show('dash');
  try {
    const c = await repo.cargar();
    socios = c.socios.sort(porOrden); params = c.params; coefs = c.coefs; editor = c.editor;
    puestos = new Map(c.puestos.map(p => [p.codigo, p]));
    $('who').textContent = c.nombre + (editor ? ' · Editor' : ' · Solo lectura');
    $('who').className = editor ? 'badge-admin' : 'badge-ro';
    show('badge-2fa', repo.modo === 'supabase');
    show('btn-nuevo', editor); show('btn-eliminados', editor);
    $<HTMLDataListElement>('dl-puestos').innerHTML = c.puestos.map(p => `<option value="${esc(p.codigo)}">${esc(p.rubro || '')} · ${p.area ?? '?'} m²</option>`).join('');
    render();
  } catch (e: any) {
    const msg = String(e?.message || e);
    err('load-err', /matriz_socios|matriz_parametros|coeficientes_area|editor_matriz/.test(msg)
      ? 'Falta aplicar la migración de la matriz en Supabase (202612180001_matriz_socios.sql) o la importación inicial.'
      : 'No se pudo cargar la matriz: ' + msg);
  }
}

// ================================================================== tabla
const etapaIdx = (s: Socio) => ETAPAS.findIndex(e => e.id === etapa(s.firmas));

function filtrados() {
  const q = $<HTMLInputElement>('q').value.trim().toUpperCase();
  const tipo = document.querySelector('#tipo-seg button.on')?.getAttribute('data-t') || '';
  const et = $<HTMLSelectElement>('etapa').value;
  const soloPend = $<HTMLInputElement>('solo-pend').checked;
  return socios.filter(s => {
    if (tipo && s.tipo_socio !== tipo) return false;
    if (et && etapa(s.firmas) !== et) return false;
    if (soloPend && !alertas(s, params).length) return false;
    if (q) {
      const t2 = segundoTitular(s);
      const hay = `${codigoOrden(s)} ${s.nombre} ${s.dni || ''} ${t2?.nombre || ''} ${t2?.dni || ''} ${s.locales.map(l => l.codigo).join(' ')}`.toUpperCase();
      if (/^\d+(-C)?$/.test(q)) return codigoOrden(s) === q || (!q.endsWith('-C') && hay.split(' ').includes(q));
      if (!q.split(/\s+/).every(t => hay.includes(t))) return false;
    }
    return true;
  });
}

/** Primero socios (por N°), luego compradores (1-C, 2-C...). */
const porOrden = (a: Socio, b: Socio) => (+(a.tipo_socio === 'COMPRADOR') - +(b.tipo_socio === 'COMPRADOR')) || a.n_orden - b.n_orden;

function render() {
  const cnt = (f: (s: Socio) => boolean) => String(socios.filter(f).length);
  $('s-total').textContent = String(socios.length);
  $('s-a').textContent = cnt(s => s.tipo_socio === 'A');
  $('s-b').textContent = cnt(s => s.tipo_socio === 'B');
  $('s-c').textContent = cnt(s => s.tipo_socio === 'C');
  $('s-comp').textContent = cnt(s => s.tipo_socio === 'COMPRADOR');
  $('s-anexo').textContent = cnt(s => s.firmas.anexo_firmado);
  $('s-contrato').textContent = cnt(s => s.firmas.contrato_firmado);
  $('s-pend').textContent = cnt(s => alertas(s, params).length > 0);
  const lista = filtrados();
  $('count').textContent = `${lista.length} de ${socios.length}`;
  $('rows').innerHTML = lista.map(s => {
    const r = resumen(s, params), al = alertas(s, params), ei = etapaIdx(s), t2 = segundoTitular(s);
    return `<tr class="clic" data-id="${esc(s.id)}">
      <td class="num n">${codigoOrden(s)}</td>
      <td class="tipo-c">${s.tipo_socio ? `<span class="tipo ${s.tipo_socio}" title="${etiquetaTipo(s.tipo_socio)}">${s.tipo_socio === 'COMPRADOR' ? 'COMP' : s.tipo_socio}</span>` : '<span class="tipo x" title="Sin tipo">?</span>'}</td>
      <td class="socio"><b>${esc(s.nombre)}${t2 ? ` y ${esc(t2.nombre)}` : ''}</b><small>DNI ${esc(s.dni || '—')}${t2 ? ` y ${esc(t2.dni || '—')}` : ''} · ${esc(s.distrito || '')}</small></td>
      <td class="loc"><div class="chips">${s.locales.map(l => `<span class="chip">${esc(l.codigo)}</span>`).join('') || '<span style="color:var(--faint)">—</span>'}</div></td>
      <td class="num fin-c">${usd0(r.precio_final)}</td>
      <td class="num cuota">${s.forma_pago === 'CONTADO' ? 'Contado' : s.n_cuotas && r.cuota_mensual ? `${s.n_cuotas} × ${usd(r.cuota_mensual)}` : '—'}</td>
      <td class="st"><div class="steps">${[1, 2, 3, 4].map(i => `<i class="${ei >= i ? 'on' : ''}"></i>`).join('')}<span>${esc(ETAPAS[ei].label)}</span></div></td>
      <td class="alc">${al.length ? `<span class="al" title="${esc(al.join(' · '))}">⚠ ${al.length}</span>` : '<span class="al ok">✓ Completo</span>'}</td>
    </tr>`;
  }).join('');
  show('empty', !lista.length);
}

// ================================================================== ficha
let actual: Socio | null = null;
let locEdit: LocalInput[] = [];
/** La ficha viene de las hojas de Drive: sus datos se corrigen en la hoja, no aqui (docs/FASE3_PLAN.md). */
let deHoja = false;
const DE_HOJA = ['n_orden', 'tipo_socio', 'tipo_comprador', 'nombre', 'dni', 'copia_dni', 'fecha_nacimiento', 'dni_caducidad', 'dni_no_caduca',
  'telefono', 'direccion', 'distrito', 'ciudad', 'rubro', 'mercado_actual', 'estado_civil', 'descuento', 'pago_anticipado', 'contrato_10',
  'pago_3_meses', 'n_cuotas', 'inicio_cuotas', 'observaciones'];
/** La hoja de compradores no trae estos campos: siguen editables en la matriz. */
const NO_EN_HOJA_COMPRADORES = new Set(['tipo_socio', 'mercado_actual', 'observaciones']);
const editable = () => editor && !deHoja;
const form = () => $<HTMLFormElement>('ficha-form');
const campo = (name: string) => form().elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const CAMPOS_TEXTO = ['nombre', 'dni', 'telefono', 'direccion', 'distrito', 'ciudad', 'rubro', 'mercado_actual',
  'conyuge_nombre', 'conyuge_dni', 'cocomprador_nombre', 'cocomprador_dni', 'observaciones', 'tipo_socio', 'estado_civil',
  'tipo_comprador', 'forma_pago'] as const;
// fecha_pago_3_meses ya no se edita: se calcula al emitir (fecha de firma + 3 meses)
const CAMPOS_FECHA = ['fecha_nacimiento', 'dni_caducidad', 'inicio_cuotas', 'separacion_fecha'] as const;
const CAMPOS_NUM = ['aporte', 'descuento', 'pago_anticipado', 'contrato_10', 'pago_3_meses'] as const;
const CAMPOS_BOOL = ['copia_dni', 'dni_no_caduca', 'conyuge_cotitular'] as const;
const FIRMA_BOOL = ['anexo_enviado', 'anexo_firmado', 'programado', 'contrato_firmado'] as const;

function aLocalInput(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso); if (isNaN(+d)) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function nuevoSocio(): Socio {
  // los compradores llevan numeracion propia (1-C, 2-C...)
  const max = socios.filter(s => s.tipo_socio === 'COMPRADOR').reduce((m, s) => Math.max(m, s.n_orden), 0);
  return {
    id: '', n_orden: max + 1, tipo_socio: 'COMPRADOR', item: null, nombre: '', dni: null, copia_dni: false, fecha_nacimiento: null,
    dni_caducidad: null, dni_no_caduca: false, telefono: null, direccion: null, estado_civil: null,
    conyuge_nombre: null, conyuge_dni: null, conyuge_cotitular: false, cocomprador_nombre: null, cocomprador_dni: null, forma_pago: 'CUOTAS', ciudad: 'LIMA', distrito: null, rubro: null, mercado_actual: null,
    tipo_comprador: 'COMERCIANTE', fecha_registro: new Date().toISOString().slice(0, 10), aporte: 0, descuento: 0,
    pago_anticipado: 0, contrato_10: 0, pago_3_meses: 0, fecha_pago_3_meses: null, n_cuotas: 60, inicio_cuotas: null,
    separacion_monto: null, separacion_fecha: null, observaciones: null, version: 0, locales: [], firmas: firmasVacias(),
  };
}

function abrirFicha(s: Socio) {
  actual = structuredClone(s);
  locEdit = s.locales.map(l => ({ codigo: l.codigo, precio: l.precio, ubicacion: l.ubicacion }));
  $('f-titulo').textContent = s.id ? s.nombre : 'Nuevo comprador';
  $('f-sub').textContent = s.id ? `N° ${codigoOrden(s)} · ${etiquetaTipo(s.tipo_socio)} · ${s.tipo_comprador}${s.forma_pago === 'CONTADO' ? ' · al contado' : ''}` : 'Completa los datos y guarda.';
  campo('n_orden').value = String(s.n_orden);
  for (const k of CAMPOS_TEXTO) campo(k).value = (s as any)[k] ?? '';
  for (const k of CAMPOS_FECHA) campo(k).value = ((s as any)[k] || '').slice(0, 10);
  for (const k of CAMPOS_NUM) campo(k).value = (s as any)[k] ? String((s as any)[k]) : '';
  for (const k of CAMPOS_BOOL) (campo(k) as HTMLInputElement).checked = !!(s as any)[k];
  campo('n_cuotas').value = s.n_cuotas ? String(s.n_cuotas) : '';
  for (const k of FIRMA_BOOL) (campo(k) as HTMLInputElement).checked = s.firmas[k];
  campo('cita_contrato').value = aLocalInput(s.firmas.cita_contrato);
  campo('cita_nota').value = s.firmas.cita_nota || '';
  campo('letras_pendientes').value = s.firmas.letras_pendientes || '';
  for (const el of Array.from(form().querySelectorAll<HTMLInputElement>('.drawer-body input, .drawer-body select, .drawer-body textarea'))) el.disabled = !editor;
  // fichas existentes: los campos que manda la hoja no se editan aqui
  deHoja = !!s.id;
  for (const el of Array.from(form().querySelectorAll('label.de-hoja'))) el.classList.remove('de-hoja');
  if (deHoja) for (const k of DE_HOJA) {
    if (s.tipo_socio === 'COMPRADOR' && NO_EN_HOJA_COMPRADORES.has(k)) continue;
    const el = campo(k); el.disabled = true; el.closest('label')?.classList.add('de-hoja');
  }
  show('f-de-hoja', deHoja);
  show('f-guardar', editor); show('f-add-local', editable()); show('f-eliminar', editor && !!s.id); show('f-titular', editor && !!s.id);
  $('f-msg').textContent = editor ? '' : 'Solo lectura: únicamente el superadministrador puede modificar.';
  show('f-crono', false);
  renderLocales(); actualizarCalculos(); toggleConyuge(); mostrarAlertas();
  show('f-hist-sec', !!s.id);
  if (s.id) cargarHistorial(s.id);
  show('f-tit-sec', false);
  if (s.id) cargarTitulares(s.id);
  renderPagos(true);
  show('ficha');
}

function cerrarFicha() { show('ficha', false); actual = null; anulando = null; }

function toggleConyuge() {
  const v = campo('estado_civil').value;
  show('f-conyuge', v === 'CASADO' || v === 'CASADA' || v === 'CONVIVIENTE' || !!campo('conyuge_nombre').value);
  // porcentajes iniciales y forma de pago segun categoria
  const pct = pctInicial(campo('tipo_socio').value || null), contado = campo('forma_pago').value === 'CONTADO';
  $('lbl-contrato').textContent = `${pct}% a la firma del contrato ($)`;
  $('lbl-3meses').textContent = `${pct}% en máx. 3 meses ($)`;
  for (const k of ['n_cuotas', 'inicio_cuotas']) (campo(k).closest('label') as HTMLElement).hidden = contado;
  show('f-ver-crono', !contado);
  if (contado) show('f-crono', false);
}

function duenoDe(codigo: string) {
  return socios.find(o => o.id !== actual?.id && o.locales.some(l => l.codigo === codigo));
}

/** Compara el precio pactado con el de lista del puesto. */
function difLista(l: LocalInput, p: PuestoRef | undefined) {
  if (p?.precio == null || !(Number(l.precio) > 0)) return '';
  const d = Number(l.precio) - p.precio;
  if (Math.abs(d) < 0.005) return '<span class="lista-ok">= lista</span>';
  return `<span class="lista-dif">${d > 0 ? '+' : '−'}${usd0(Math.abs(d))} vs lista</span>`
    + (editable() ? ` <button type="button" class="lista-usar" data-lista="${locEdit.indexOf(l)}">usar lista</button>` : '');
}

function renderLocales() {
  $('f-locales').innerHTML = locEdit.map((l, i) => {
    const cod = l.codigo.trim().toUpperCase(), p = puestos.get(cod), dueno = cod ? duenoDe(cod) : undefined;
    const coef = p?.area != null ? coefs.get(p.area) ?? null : null;
    const aviso = !cod ? '' : !p ? 'No existe en el inventario' : dueno ? `Ya es del N° ${codigoOrden(dueno)}` : p.area == null ? 'Puesto sin área (m²) en el inventario' : coef == null ? `Sin coeficiente para ${p.area} m²` : '';
    return `<tr data-i="${i}">
      <td class="code"><input list="dl-puestos" data-k="codigo" value="${esc(l.codigo)}" placeholder="A-000" ${editable() ? '' : 'disabled'} /></td>
      ${aviso ? `<td class="warn" colspan="4">⚠ ${esc(aviso)}</td>` : `<td class="ro">${esc(p?.rubro || '—')}</td><td class="ro num">${p?.area ?? '—'}</td><td class="ro num">${pct(coef)}</td><td class="ro num">${p?.precio != null ? usd0(p.precio) : '—'}</td>`}
      <td><select data-k="ubicacion" ${editor ? '' : 'disabled'}>${['', 'ESQUINA', 'CENTRO'].map(u => `<option ${u === (l.ubicacion || '') ? 'selected' : ''} value="${u}">${u || '—'}</option>`).join('')}</select></td>
      <td><input type="number" min="0" step="0.01" data-k="precio" value="${l.precio || ''}" ${editable() ? '' : 'disabled'} /><div class="lista-nota">${difLista(l, p)}</div></td>
      <td>${editable() ? `<button type="button" class="x" data-quitar="${i}" title="Quitar local">×</button>` : ''}</td>
    </tr>`;
  }).join('') || `<tr><td colspan="8" style="color:var(--faint);padding:12px 8px">Sin locales asignados.</td></tr>`;
  $<HTMLButtonElement>('f-add-local').disabled = locEdit.length >= 6;
}

function leerCondiciones() {
  const num = (k: string) => Number(campo(k).value) || 0;
  return {
    locales: locEdit.map((l, i) => ({ orden: i + 1, codigo: l.codigo, area: null, coeficiente: null, rubro: null, ubicacion: l.ubicacion, precio: Number(l.precio) || 0 })),
    descuento: num('descuento'), pago_anticipado: num('pago_anticipado'), contrato_10: num('contrato_10'),
    pago_3_meses: num('pago_3_meses'), n_cuotas: Number(campo('n_cuotas').value) || null,
    forma_pago: (campo('forma_pago').value === 'CONTADO' ? 'CONTADO' : 'CUOTAS') as 'CONTADO' | 'CUOTAS',
    pct: pctInicial(campo('tipo_socio').value || null),
  };
}

function actualizarCalculos() {
  const c = leerCondiciones(), r = resumen(c, params);
  const cita = campo('cita_contrato').value;
  const f3 = fechaPago3Meses({ forma_pago: c.forma_pago, firmas: { cita_contrato: cita || null } });
  $('f-fecha3').innerHTML = c.forma_pago === 'CONTADO' ? 'Fecha pago 3 meses: <b>no aplica (al contado)</b>'
    : f3 ? `Fecha pago 3 meses ${c.pct}%: <b>${f3.split('-').reverse().join('/')}</b> <span class="hint">(cita de firma + 3 meses)</span>`
    : 'Fecha pago 3 meses: <b>sin cita de firma</b> <span class="hint">(se calcula con la cita + 3 meses)</span>';
  const fila = (label: string, v: number, cls = '') => `<div class="${cls}"><span>${label}</span><b>${usd(v)}</b></div>`;
  const base = [
    fila('Precio total (IGV inc.)', r.precio_total), fila('Descuento', -c.descuento),
    fila('Precio final', r.precio_final), fila('Pago anticipado', -c.pago_anticipado),
    fila('Monto pendiente', r.monto_pendiente)];
  if (c.forma_pago === 'CONTADO') {
    $('f-fin').innerHTML = [...base, fila(`Pago ${c.pct * 2}% a la firma del contrato`, -(c.contrato_10 + c.pago_3_meses)),
      `<div class="big"><span>Pago final (al contado, sin cuotas)</span><b>${usd(r.monto_financiar)}</b></div>`].join('');
    return;
  }
  $('f-fin').innerHTML = [...base, fila(`${c.pct}% contrato + ${c.pct}% en 3 meses`, -(c.contrato_10 + c.pago_3_meses)),
    fila('Monto a financiar', r.monto_financiar, r.monto_financiar < 0 ? 'neg' : ''), fila('Total en cuotas', r.total_cuotas),
    `<div class="big"><span>Cuota mensual ${c.n_cuotas ? `(${c.n_cuotas} cuotas · TEA ${(params.tea * 100).toFixed(2)}% + desgravamen + portes)` : ''}</span><b>${usd(r.cuota_mensual)}</b></div>`,
  ].join('');
  if (!$('f-crono').hidden) renderCronograma();
}

function renderCronograma() {
  const c = leerCondiciones(), r = resumen(c, params);
  const filas = cronograma(r.monto_financiar, c.n_cuotas, params, campo('inicio_cuotas').value || null);
  $('f-crono').innerHTML = filas.length ? `<table><thead><tr><th class="num">N°</th><th>Vence</th><th class="num">Saldo inicial</th><th class="num">Amortización</th><th class="num">Interés</th><th class="num">Desgrav.</th><th class="num">Portes</th><th class="num">Cuota</th><th class="num">Saldo final</th></tr></thead><tbody>${
    filas.map(f => `<tr><td class="num">${f.n}</td><td>${fecha(f.vencimiento)}</td><td class="num">${usd(f.saldo_inicial)}</td><td class="num">${usd(f.amortizacion)}</td><td class="num">${usd(f.interes)}</td><td class="num">${usd(f.desgravamen)}</td><td class="num">${usd(f.portes)}</td><td class="num"><b>${usd(f.cuota)}</b></td><td class="num">${usd(f.saldo_final)}</td></tr>`).join('')
  }</tbody></table>` : '<p class="empty" style="padding:20px">Sin monto a financiar o sin número de cuotas.</p>';
}

function mostrarAlertas() {
  if (!actual) return;
  const borrador: Socio = { ...actual, ...leerDatos(), locales: locEdit.map((l, i) => {
    const p = puestos.get(l.codigo.trim().toUpperCase());
    return { orden: i + 1, codigo: l.codigo, area: p?.area ?? null, coeficiente: p?.area != null ? coefs.get(p.area) ?? null : null, rubro: null, ubicacion: l.ubicacion, precio: Number(l.precio) || 0 };
  }) };
  const al = alertas(borrador, params);
  $('f-alertas').innerHTML = al.length ? `<b>Antes de generar documentos falta:</b><ul>${al.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : '';
  show('f-alertas', al.length > 0);
}

function leerDatos(): DatosSocio {
  const t = (k: string) => { const v = campo(k).value.trim(); return v ? v : null; };
  const up = (k: string) => t(k)?.toUpperCase() ?? null;
  return {
    n_orden: Number(campo('n_orden').value), tipo_socio: (t('tipo_socio') as any) || null, item: actual?.item ?? null,
    nombre: (up('nombre') || '').replace(/\s+/g, ' '), dni: up('dni')?.replace(/[^0-9A-Z]/g, '') || null,
    copia_dni: (campo('copia_dni') as HTMLInputElement).checked, fecha_nacimiento: t('fecha_nacimiento'),
    dni_caducidad: t('dni_caducidad'), dni_no_caduca: (campo('dni_no_caduca') as HTMLInputElement).checked,
    telefono: t('telefono')?.replace(/[^\d+]/g, '') || null,
    direccion: up('direccion'), estado_civil: t('estado_civil'), conyuge_nombre: up('conyuge_nombre'),
    conyuge_dni: up('conyuge_dni')?.replace(/[^0-9A-Z]/g, '') || null,
    conyuge_cotitular: (campo('conyuge_cotitular') as HTMLInputElement).checked && !!up('conyuge_nombre'),
    cocomprador_nombre: (up('cocomprador_nombre') || '').replace(/\s+/g, ' ') || null,
    cocomprador_dni: up('cocomprador_dni')?.replace(/[^0-9A-Z]/g, '') || null,
    forma_pago: t('forma_pago') === 'CONTADO' ? 'CONTADO' : 'CUOTAS', ciudad: up('ciudad'), distrito: up('distrito'),
    rubro: up('rubro'), mercado_actual: up('mercado_actual'), tipo_comprador: (t('tipo_comprador') as any) || 'COMERCIANTE',
    fecha_registro: actual?.fecha_registro ?? null, aporte: Number(campo('aporte').value) || 0,
    descuento: Number(campo('descuento').value) || 0, pago_anticipado: Number(campo('pago_anticipado').value) || 0,
    contrato_10: Number(campo('contrato_10').value) || 0, pago_3_meses: Number(campo('pago_3_meses').value) || 0,
    fecha_pago_3_meses: actual?.fecha_pago_3_meses ?? null, n_cuotas: Number(campo('n_cuotas').value) || null,
    inicio_cuotas: t('inicio_cuotas'), separacion_monto: actual?.separacion_monto ?? null,
    separacion_fecha: t('separacion_fecha'), observaciones: t('observaciones'),
  };
}

function leerFirmas(): Firmas {
  const cita = campo('cita_contrato').value;
  const f: any = {};
  for (const k of FIRMA_BOOL) f[k] = (campo(k) as HTMLInputElement).checked;
  const orig = actual?.firmas.cita_contrato ?? null;
  const nueva = cita ? new Date(cita).toISOString() : null;
  const mismaCita = !!orig && !!nueva && Math.abs(+new Date(orig) - +new Date(nueva)) < 60000;
  return { ...f, cita_contrato: mismaCita ? orig : nueva,
    cita_nota: campo('cita_nota').value.trim() || null, letras_pendientes: campo('letras_pendientes').value.trim() || null };
}

function validar(d: DatosSocio): string | null {
  if (!d.n_orden || d.n_orden < 1) return 'El N° de orden es obligatorio.';
  if (socios.some(s => s.n_orden === d.n_orden && mismoGrupo(s.tipo_socio, d.tipo_socio) && s.id !== actual?.id))
    return `Ya existe el N° de orden ${codigoOrden(d)}.`;
  if (d.cocomprador_dni && !/^\d{8}$/.test(d.cocomprador_dni) && !/^[A-Z0-9]{9,12}$/.test(d.cocomprador_dni)) return 'El DNI del segundo titular no es válido.';
  if (d.cocomprador_nombre && d.conyuge_nombre) return 'Solo puede haber un segundo firmante: cónyuge o segundo titular, no ambos. Si son esposos, pon al segundo en el cónyuge y marca "El cónyuge también es titular".';
  if (d.nombre.length < 3) return 'Escribe el nombre completo.';
  if (d.dni && !/^\d{8}$/.test(d.dni) && !/^[A-Z0-9]{9,12}$/.test(d.dni)) return 'El DNI debe tener 8 dígitos (o 9 a 12 caracteres si es carné de extranjería).';
  if (d.conyuge_dni && !/^\d{8}$/.test(d.conyuge_dni) && !/^[A-Z0-9]{9,12}$/.test(d.conyuge_dni)) return 'El DNI del cónyuge no es válido.';
  const cods = locEdit.map(l => l.codigo.trim().toUpperCase()).filter(Boolean);
  if (cods.length !== locEdit.length) return 'Hay un local sin código de puesto. Complétalo o quítalo.';
  if (new Set(cods).size !== cods.length) return 'Hay un puesto repetido en los locales.';
  for (const c of cods) {
    if (!puestos.has(c)) return `El puesto ${c} no existe en el inventario de la app.`;
    const d2 = duenoDe(c); if (d2) return `El puesto ${c} ya pertenece al N° ${codigoOrden(d2)} (${d2.nombre}). Quítaselo primero.`;
  }
  return null;
}

const mismoLocales = (a: Socio, b: LocalInput[]) => JSON.stringify(a.locales.map(l => [l.codigo, Number(l.precio), l.ubicacion || null]))
  === JSON.stringify(b.map(l => [l.codigo.trim().toUpperCase(), Number(l.precio) || 0, l.ubicacion || null]));

async function guardar() {
  if (!actual || !editor) return;
  const datos = leerDatos(), firmas = leerFirmas();
  const problema = validar(datos);
  if (problema) { $('f-msg').textContent = '⚠ ' + problema; return; }
  const btn = $<HTMLButtonElement>('f-guardar'); btn.disabled = true; $('f-msg').textContent = 'Guardando…';
  try {
    const cambiaron = !actual.id || (Object.keys(datos) as (keyof DatosSocio)[])
      .some(k => JSON.stringify(datos[k] ?? null) !== JSON.stringify((actual as any)[k] ?? null));
    let { id, version } = cambiaron
      ? await repo.guardarSocio(datos, actual.id || undefined, actual.id ? actual.version : undefined)
      : { id: actual.id, version: actual.version };
    if (!mismoLocales(actual, locEdit))
      version = await repo.asignarLocales(id, version, locEdit.map(l => ({ codigo: l.codigo.trim().toUpperCase(), precio: Number(l.precio) || 0, ubicacion: l.ubicacion || null })));
    const firmasCambiaron = (Object.keys(firmas) as (keyof Firmas)[]).some(k => (firmas[k] ?? null) !== (actual!.firmas[k] ?? null));
    if (firmasCambiaron) await repo.guardarFirmas(id, firmas);
    const fresco = await repo.recargarSocio(id, coefs, puestos);
    const i = socios.findIndex(s => s.id === id);
    if (i >= 0) socios[i] = fresco; else socios.push(fresco);
    socios.sort(porOrden);
    render(); cerrarFicha(); toast(`N° ${codigoOrden(fresco)} guardado`);
  } catch (e: any) {
    if (e instanceof ConflictoError && actual.id) {
      const fresco = await repo.recargarSocio(actual.id, coefs, puestos);
      const i = socios.findIndex(s => s.id === fresco.id); if (i >= 0) socios[i] = fresco;
      abrirFicha(fresco); render();
    }
    $('f-msg').textContent = '⚠ ' + (e?.message || e);
  } finally { btn.disabled = false; }
}

// ------------------------------------------------------------------ eliminar (doble confirmacion)
let elimPaso = 1;
function abrirEliminar() {
  if (!actual?.id || !editor) return;
  elimPaso = 1;
  $('elim-quien').textContent = `N° ${codigoOrden(actual)} · ${actual.nombre} · ${etiquetaTipo(actual.tipo_socio)}`
    + (actual.locales.length ? ` · locales ${actual.locales.map(l => l.codigo).join(', ')}` : '');
  $('elim-n').textContent = codigoOrden(actual);
  if (actual.firmas.contrato_firmado) $('elim-quien').textContent += ' · ⚠ YA FIRMÓ EL CONTRATO';
  $<HTMLTextAreaElement>('elim-motivo').value = ''; $<HTMLInputElement>('elim-confirma').value = '';
  show('elim-paso1'); show('elim-paso2', false); err('elim-err', null);
  $('elim-ok').textContent = 'Continuar';
  show('elim'); $('elim-motivo').focus();
}
async function confirmarEliminar() {
  if (!actual?.id) return;
  const motivo = $<HTMLTextAreaElement>('elim-motivo').value.trim();
  if (elimPaso === 1) {
    if (motivo.length < 5) return err('elim-err', 'Escribe el motivo (se guarda en el historial).');
    elimPaso = 2; err('elim-err', null);
    show('elim-paso1', false); show('elim-paso2'); $('elim-ok').textContent = 'Eliminar definitivamente';
    $('elim-confirma').focus(); return;
  }
  const conf = $<HTMLInputElement>('elim-confirma').value.trim();
  if (conf.toUpperCase() !== codigoOrden(actual)) return err('elim-err', 'El N° de orden no coincide.');
  const btn = $<HTMLButtonElement>('elim-ok'); btn.disabled = true;
  try {
    await repo.eliminarSocio(actual.id, actual.version, motivo, conf);
    const n = codigoOrden(actual);
    socios = socios.filter(s => s.id !== actual!.id);
    show('elim', false); cerrarFicha(); render(); toast(`N° ${n} eliminado (copia guardada en Eliminados)`);
  } catch (e: any) {
    err('elim-err', e?.message || String(e));
  } finally { btn.disabled = false; }
}
// ------------------------------------------------------------------ carga desde las hojas de Drive
const ESTADO_CARGA: Record<string, [string, string]> = {
  OK: ['ok', 'Sin problemas'], CON_REVISION: ['rev', 'Con fichas para revisar'], FALLIDA: ['mal', 'Falló'], CANCELADA: ['mal', 'No se cargó'], EN_CURSO: ['', 'En curso'],
};
const fichaCarga = (hoja: string, n: number | null) => (n == null ? '—' : hoja === 'COMPRADORES' ? `${n}-C` : `N° ${n}`);
function tablaProblemas(ps: CargaEstado['problemas']) {
  return `<ul class="carga-lista">${ps.map(p => `<li><b>${esc(fichaCarga(p.hoja, p.n_orden))}${p.fila ? ` · fila ${p.fila}` : ''}${p.columna ? ` · ${esc(p.columna.replace(/^socio(s|_firmas|_locales)\./, '').replace(/_/g, ' '))}` : ''}</b>
    <span>${esc(p.motivo)}${p.valor ? ` <i>(${esc(p.valor)})</i>` : ''}</span></li>`).join('')}</ul>`;
}
async function abrirCarga() {
  show('carga'); $('carga-body').innerHTML = 'Cargando…';
  try {
    const e = await repo.cargaEstado();
    const ultimas = ['SOCIOS', 'COMPRADORES'].map(h => e.ejecuciones.find(x => x.hoja === h && x.modo === 'REAL'));
    const res = ultimas.map((x, i) => {
      const nombre = i === 0 ? 'Socios A, B y C' : 'Compradores';
      if (!x) return `<div><b>${nombre}</b>Todavía no hay cargas.</div>`;
      const [cls, txt] = ESTADO_CARGA[x.estado] ?? ['', x.estado];
      return `<div><b>${nombre}</b><span class="${cls}">${txt}</span> · ${new Date(x.inicio).toLocaleString('es-PE')}${x.revertida_en ? ' · <span class="mal">revertida</span>' : ''}<br>
        ${x.leidas} filas · ${x.modificadas} actualizadas · ${x.sin_cambios} sin cambios · ${x.en_revision} para revisar${x.con_error ? ` · ${x.con_error} con error` : ''}</div>`;
    }).join('');
    const revisar = e.problemas.filter(p => p.gravedad === 'REVISION');
    const conflictos = revisar.filter(p => p.motivo.startsWith('Conflicto'));
    const noCargadas = revisar.filter(p => !p.motivo.startsWith('Conflicto'));
    const avisos = e.problemas.filter(p => p.gravedad !== 'REVISION');
    $('carga-body').innerHTML = `<div class="carga-res">${res}</div>`
      + (noCargadas.length ? `<h3 class="carga-h">Para corregir en la hoja (${noCargadas.length})</h3>${tablaProblemas(noCargadas)}` : '')
      + (conflictos.length ? `<h3 class="carga-h">Conflictos: cambiado en la aplicación y en la hoja (${conflictos.length})</h3><p class="sub" style="margin:0">La carga no los sobrescribió. Decide cuál vale y déjalo igual en la hoja.</p>${tablaProblemas(conflictos)}` : '')
      + (avisos.length ? `<details><summary class="carga-h" style="cursor:pointer">Avisos: se cargaron igual (${avisos.length})</summary>${tablaProblemas(avisos)}</details>` : '')
      + (!e.problemas.length && ultimas.some(Boolean) ? '<p>✅ La última carga no dejó nada pendiente.</p>' : '');
  } catch (err: any) { $('carga-body').innerHTML = `<p class="err">No se pudo cargar: ${esc(err?.message)}</p>`; }
}

async function abrirEliminados() {
  show('elims'); $('elims-list').innerHTML = '<li>Cargando…</li>';
  try {
    const l = await repo.eliminados();
    $('elims-list').innerHTML = l.map(e => {
      const c = e.copia || {}, loc = (c.locales || []).map((x: any) => x.codigo).join(', ');
      return `<li><time>${new Date(e.eliminado_en).toLocaleString('es-PE')}</time><b>N° ${esc(codigoOrden({ n_orden: e.n_orden, tipo_socio: (e.copia || {}).tipo_socio ?? null }))} · ${esc(e.nombre)}</b> · ${esc(etiquetaTipo(c.tipo_socio))}
        <span class="diff">Motivo: ${esc(e.motivo)}${porQuien(e.actor)}<br>DNI ${esc(c.dni || '—')} · locales: ${esc(loc || '—')}</span></li>`;
    }).join('') || '<li style="color:var(--faint)">No hay eliminados.</li>';
  } catch (e: any) { $('elims-list').innerHTML = `<li>No se pudo cargar: ${esc(e?.message)}</li>`; }
}

// ------------------------------------------------------------------ cambio de titularidad
// Entra otra persona como titular: se conservan N° de orden, locales, cuotas y pagos; las firmas se
// reinician y el titular anterior queda en socio_titularidades (202612220002_cambio_titularidad.sql).
const TIT_TEXTO = ['nombre', 'dni', 'telefono', 'direccion', 'distrito', 'ciudad', 'estado_civil', 'conyuge_nombre', 'conyuge_dni',
  'cocomprador_nombre', 'cocomprador_dni', 'fecha_nacimiento', 'dni_caducidad'] as const;
const TIT_BOOL = ['copia_dni', 'dni_no_caduca', 'conyuge_cotitular'] as const;
const titCampo = (k: string) => $<HTMLInputElement>('tit-' + k);
const casadoOConviviente = (v: string) => v === 'CASADO' || v === 'CASADA' || v === 'CONVIVIENTE';

function fichaSinGuardar() {
  if (!actual?.id) return false;
  const d = leerDatos();
  return (Object.keys(d) as (keyof DatosSocio)[]).some(k => JSON.stringify(d[k] ?? null) !== JSON.stringify((actual as any)[k] ?? null))
    || !mismoLocales(actual, locEdit);
}
function toggleTitConyuge() {
  show('tit-conyuge', casadoOConviviente(titCampo('estado_civil').value) || !!titCampo('conyuge_nombre').value.trim());
}
function abrirTitularidad() {
  if (!actual?.id || !editor) return;
  if (fichaSinGuardar()) { $('f-msg').textContent = '⚠ Guarda o cancela los cambios de la ficha antes del cambio de titularidad.'; return; }
  const seg = segundoTitular(actual);
  $('tit-quien').textContent = `N° ${codigoOrden(actual)} · titular actual: ${actual.nombre}${actual.dni ? ' (DNI ' + actual.dni + ')' : ''}`
    + (seg ? ` y ${seg.nombre}` : '') + (actual.locales.length ? ` · locales ${actual.locales.map(l => l.codigo).join(', ')}` : '');
  for (const k of TIT_TEXTO) titCampo(k).value = '';
  for (const k of TIT_BOOL) titCampo(k).checked = false;
  titCampo('fecha').value = hoyLocal(); titCampo('motivo').value = ''; titCampo('detalle').value = '';
  toggleTitConyuge(); err('tit-err', null);
  show('tit'); titCampo('nombre').focus();
}
function leerNuevoTitular(): NuevoTitular {
  const t = (k: string) => titCampo(k).value.trim() || null;
  const up = (k: string) => t(k)?.toUpperCase().replace(/\s+/g, ' ') ?? null;
  const doc = (k: string) => up(k)?.replace(/[^0-9A-Z]/g, '') || null;
  const conyuge = up('conyuge_nombre');
  return {
    nombre: up('nombre') || '', dni: doc('dni'), copia_dni: titCampo('copia_dni').checked,
    fecha_nacimiento: t('fecha_nacimiento'), dni_caducidad: t('dni_caducidad'), dni_no_caduca: titCampo('dni_no_caduca').checked,
    telefono: t('telefono')?.replace(/[^\d+]/g, '') || null, direccion: up('direccion'), distrito: up('distrito'), ciudad: up('ciudad'),
    estado_civil: t('estado_civil'), conyuge_nombre: conyuge, conyuge_dni: doc('conyuge_dni'),
    conyuge_cotitular: titCampo('conyuge_cotitular').checked && !!conyuge,
    cocomprador_nombre: up('cocomprador_nombre'), cocomprador_dni: doc('cocomprador_dni'),
  };
}
function validarTitular(n: NuevoTitular, motivo: string): string | null {
  if (!titCampo('fecha').value) return 'Indica la fecha del traspaso.';
  if (!titCampo('motivo').value) return 'Elige el motivo del cambio.';
  if (motivo.length < 5) return 'Escribe el detalle del motivo.';
  if (n.nombre.length < 3) return 'Escribe el nombre completo del nuevo titular.';
  if (!dniValido(n.dni)) return 'El DNI del nuevo titular debe tener 8 dígitos (o 9 a 12 caracteres si es carné de extranjería).';
  if (actual && n.nombre === actual.nombre && n.dni === actual.dni) return 'El nuevo titular es la misma persona que el actual.';
  if (n.conyuge_nombre && !dniValido(n.conyuge_dni)) return 'Falta el DNI válido del cónyuge.';
  if (n.cocomprador_nombre && !dniValido(n.cocomprador_dni)) return 'Falta el DNI válido del segundo titular.';
  if (n.conyuge_nombre && n.cocomprador_nombre) return 'Solo puede haber un segundo firmante: cónyuge o segundo titular, no ambos.';
  return null;
}
async function confirmarTitularidad() {
  if (!actual?.id) return;
  const sel = titCampo('motivo').value, det = titCampo('detalle').value.trim();
  const motivo = sel === 'OTRO' ? det : det ? `${sel}: ${det}` : sel;
  const nuevo = leerNuevoTitular();
  const problema = validarTitular(nuevo, motivo);
  if (problema) return err('tit-err', problema);
  const btn = $<HTMLButtonElement>('tit-ok'); btn.disabled = true;
  try {
    await repo.cambiarTitular(actual.id, actual.version, titCampo('fecha').value, motivo, nuevo);
    const fresco = await repo.recargarSocio(actual.id, coefs, puestos);
    const i = socios.findIndex(s => s.id === fresco.id); if (i >= 0) socios[i] = fresco;
    show('tit', false); render(); abrirFicha(fresco);
    toast(`N° ${codigoOrden(fresco)}: nuevo titular ${fresco.nombre}. Imprime y firma de nuevo el Anexo I y el contrato.`);
  } catch (e: any) {
    if (e instanceof ConflictoError) {
      const fresco = await repo.recargarSocio(actual.id, coefs, puestos);
      const i = socios.findIndex(s => s.id === fresco.id); if (i >= 0) socios[i] = fresco;
      show('tit', false); abrirFicha(fresco); render();
      $('f-msg').textContent = '⚠ ' + e.message;
      return;
    }
    err('tit-err', e?.message || String(e));
  } finally { btn.disabled = false; }
}
async function cargarTitulares(id: string) {
  try {
    const l = await repo.titularidades(id);
    if (actual?.id !== id) return;
    $('f-tit').innerHTML = l.map(t => {
      const a = t.anterior || {}, n = t.nuevo || {};
      const dos = (p: any) => [p.conyuge_cotitular && p.conyuge_nombre ? `${p.conyuge_nombre} (DNI ${p.conyuge_dni || '—'})` : null,
        p.cocomprador_nombre ? `${p.cocomprador_nombre} (DNI ${p.cocomprador_dni || '—'})` : null].filter(Boolean).join(', ');
      return `<li><time>Traspaso del ${esc(fecha(t.fecha))}</time><b>${esc(a.nombre)}</b> (DNI ${esc(a.dni || '—')})${dos(a) ? ' y ' + esc(dos(a)) : ''}
        → <b>${esc(n.nombre)}</b> (DNI ${esc(n.dni || '—')})
        <span class="diff">Motivo: ${esc(t.motivo)} · registrado el ${esc(new Date(t.creado_en).toLocaleString('es-PE'))}${porQuien(t.actor)}</span></li>`;
    }).join('');
    show('f-tit-sec', l.length > 0);
  } catch { show('f-tit-sec', false); }
}

// ------------------------------------------------------------------ historial
const ETIQUETAS: Record<string, string> = { socios: 'Datos del socio', socio_locales: 'Locales', socio_firmas: 'Proceso de firma',
  socio_pagos: 'Pagos', firma_escaneos: 'Escaneos de firma' };
const porQuien = (actor: string | null) => (actor ? ` · por <b class="actor">${esc(actor)}</b>` : '');
const IGNORAR = new Set(['version', 'actualizado_en', 'creado_en', 'id', 'socio_id']);
function legible(v: unknown) {
  if (v == null || v === '') return '—';
  if (v === true) return 'sí'; if (v === false) return 'no';
  const t = String(v);
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) return new Date(t).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return fecha(t);
  return t;
}
async function cargarHistorial(id: string) {
  $('f-hist').innerHTML = '<li>Cargando…</li>';
  try {
    const cambios = await repo.historial(id);
    $('f-hist').innerHTML = cambios.map(c => {
      const antes = c.antes || {}, despues = c.despues || {};
      const claves = [...new Set([...Object.keys(antes), ...Object.keys(despues)])]
        .filter(k => !IGNORAR.has(k) && JSON.stringify(antes[k] ?? null) !== JSON.stringify(despues[k] ?? null));
      const accion = c.accion === 'insert' ? 'creó' : c.accion === 'delete' ? 'eliminó' : 'cambió';
      const detalle = c.tabla === 'socio_locales' && c.accion !== 'update'
        ? `${esc((despues.puesto_codigo || antes.puesto_codigo) ?? '')} ${despues.precio != null ? '· ' + usd0(Number(despues.precio)) : ''}`
        : claves.slice(0, 8).map(k => `${esc(k.replace(/_/g, ' '))}: <del>${esc(legible(antes[k]))}</del> → <ins>${esc(legible(despues[k]))}</ins>`).join('<br>');
      return `<li><time>${new Date(c.creada_en).toLocaleString('es-PE')}</time><b>${esc(ETIQUETAS[c.tabla] || c.tabla)}</b> · ${accion}${porQuien(c.actor)}${detalle ? `<span class="diff">${detalle}</span>` : ''}</li>`;
    }).join('') || '<li style="color:var(--faint)">Sin cambios registrados desde la migración.</li>';
  } catch (e: any) { $('f-hist').innerHTML = `<li>No se pudo cargar el historial: ${esc(e?.message)}</li>`; }
}

// ================================================================== pagos
const hoyLocal = () => new Date().toLocaleDateString('en-CA'); // AAAA-MM-DD en hora de Peru
let anulando: string | null = null;

/** Socio guardado (los pagos se calculan sobre lo guardado, no sobre cambios sin guardar). */
const guardado = () => (actual?.id ? socios.find(x => x.id === actual!.id) ?? null : null);

function renderPagos(limpiarForm = false) {
  const s = guardado();
  show('f-pagos-sec', !!s);
  if (!s) return;
  const pagos = s.pagos ?? [];
  const e = estadoCuenta(s, pagos, params, hoyLocal());
  const pctI = pctInicial(s.tipo_socio);
  const chip = (cls: string, t: string) => `<span class="pg-chip ${cls}">${esc(t)}</span>`;
  const tramo = (nombre: string, t: { debe: number; pagado: number; completo: boolean }) => t.debe <= 0 ? ''
    : t.completo ? chip('ok', `✓ ${nombre} pagado`) : chip(t.pagado > 0 ? 'warn' : '', `${nombre}: falta ${usd(t.debe - t.pagado)}`);
  const c = e.cuotas;
  const cuotas = !c.n ? '' : chip(c.atrasadas ? 'bad' : c.pagadas === c.n ? 'ok' : '',
    `Cuotas: ${c.pagadas} de ${c.n} pagadas` + (c.atrasadas ? ` · ${c.atrasadas} atrasada(s) ${usd(c.monto_atrasado)}` : '')
    + (c.siguiente && c.siguiente.vencimiento ? ` · próxima N° ${c.siguiente.n} vence ${fecha(c.siguiente.vencimiento)}` : ''));
  $('pg-resumen').innerHTML = `
    <div class="k"><span>Total a pagar</span><b>${usd(e.total_a_pagar)}</b></div>
    <div class="k"><span>Pagado (incl. anticipado)</span><b>${usd(e.total_pagado)}</b></div>
    <div class="k saldo"><span>Saldo</span><b>${usd(e.saldo)}</b></div>
    <div class="tramos">${tramo(s.forma_pago === 'CONTADO' ? `Pago ${pctI * 2}% a la firma` : 'Pago a la firma', e.firma)}
      ${tramo('2.º pago', e.segundo)}${tramo('Pago final', e.final)}${cuotas}
      ${e.otros ? chip('', `Otros abonos: ${usd(e.otros)}`) : ''}</div>`;

  const filas = [...pagos].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado_en.localeCompare(a.creado_en));
  $('pg-rows').innerHTML = filas.map(x => {
    const medio = MEDIOS.find(m => m.id === x.medio)?.label ?? x.medio;
    const det = `${esc(medio)}${x.operacion ? ' · ' + esc(x.operacion) : ''}${x.nota ? `<br><small>${esc(x.nota)}</small>` : ''}`;
    if (x.anulado) return `<tr class="anulado"><td>${fecha(x.fecha)}</td><td>${esc(etiquetaConcepto(x.concepto, x.cuota_n))}</td>
      <td class="num">${usd(x.monto)}</td><td>${det}</td><td class="motivo">Anulado: ${esc(x.anulado_motivo)}</td></tr>`;
    const acc = !editor ? '' : anulando === x.id
      ? `<input id="pg-motivo" maxlength="300" placeholder="Motivo de la anulación" /> <button type="button" class="btn sm red" data-pg-ok="${x.id}">Anular</button>
         <button type="button" class="btn sm" data-pg-cancel>Cancelar</button>`
      : `<button type="button" class="btn sm" data-pg-anular="${x.id}">Anular…</button>`;
    return `<tr><td>${fecha(x.fecha)}</td><td>${esc(etiquetaConcepto(x.concepto, x.cuota_n))}</td><td class="num">${usd(x.monto)}</td>
      <td>${det}</td><td>${acc}</td></tr>`;
  }).join('') || `<tr><td colspan="5" class="vacio">Sin pagos registrados${s.pago_anticipado ? ` (el pago anticipado de ${usd(s.pago_anticipado)} ya se cuenta como recibido)` : ''}.</td></tr>`;
  if (anulando) ($('pg-motivo') as HTMLInputElement | null)?.focus();

  show('pg-nuevo', editor);
  if (!editor) return;
  const sel = $<HTMLSelectElement>('pg-concepto');
  const ops = conceptos(s, pctI);
  const previo = sel.value;
  sel.innerHTML = ops.map(o => `<option value="${o.id}">${esc(o.label)}</option>`).join('');
  $<HTMLSelectElement>('pg-medio').innerHTML = MEDIOS.map(m => `<option value="${m.id}">${m.label}</option>`).join('');
  for (const id of ['pg-fecha', 'pg-concepto', 'pg-cuota', 'pg-monto', 'pg-medio', 'pg-operacion', 'pg-nota', 'pg-registrar'])
    ($(id) as HTMLInputElement).disabled = false;
  if (limpiarForm) {
    // concepto sugerido: lo primero que falta
    sel.value = !e.firma.completo ? 'FIRMA' : !e.segundo.completo && e.segundo.debe > 0 ? 'SEGUNDO'
      : !e.final.completo && e.final.debe > 0 ? 'FINAL' : c.n ? 'CUOTA' : 'OTRO';
    $<HTMLInputElement>('pg-fecha').value = hoyLocal();
    for (const id of ['pg-operacion', 'pg-nota']) $<HTMLInputElement>(id).value = '';
    err('pg-err', null);
    sugerirMonto();
  } else if (ops.some(o => o.id === previo)) sel.value = previo;
}

function sugerirMonto() {
  const s = guardado(); if (!s) return;
  const c = $<HTMLSelectElement>('pg-concepto').value as ConceptoPago;
  const sug = montoSugerido(estadoCuenta(s, s.pagos ?? [], params, hoyLocal()), c);
  show('pg-cuota-l', c === 'CUOTA');
  $<HTMLInputElement>('pg-cuota').value = sug.cuota_n ? String(sug.cuota_n) : '';
  $<HTMLInputElement>('pg-monto').value = sug.monto ? sug.monto.toFixed(2) : '';
}

async function registrarPago() {
  const s = guardado(); if (!s) return;
  const concepto = $<HTMLSelectElement>('pg-concepto').value as ConceptoPago;
  const fechaP = $<HTMLInputElement>('pg-fecha').value;
  const monto = Math.round(Number($<HTMLInputElement>('pg-monto').value) * 100) / 100;
  const cuota = Number($<HTMLInputElement>('pg-cuota').value);
  const n = s.n_cuotas || 0;
  const problema = !fechaP ? 'Indica la fecha del pago.'
    : fechaP > hoyLocal() ? 'La fecha del pago no puede ser futura.'
    : !(monto > 0) ? 'Indica un monto mayor que cero.'
    : concepto === 'CUOTA' && !(Number.isInteger(cuota) && cuota >= 1 && cuota <= n) ? `Indica un N° de cuota entre 1 y ${n}.` : null;
  if (problema) return err('pg-err', problema);
  const e = estadoCuenta(s, s.pagos ?? [], params, hoyLocal());
  const sug = montoSugerido(e, concepto);
  // aviso (no bloquea): monto mayor que lo que falta en ese tramo
  if (concepto !== 'OTRO' && sug.monto > 0 && monto > sug.monto + 0.005 && $('pg-registrar').dataset.confirmar !== 'si') {
    $('pg-registrar').dataset.confirmar = 'si';
    $('pg-registrar').textContent = 'Registrar igual';
    return err('pg-err', `El monto es mayor que lo que falta en este concepto (${usd(sug.monto)}). Revisa y pulsa "Registrar igual" si es correcto.`);
  }
  $<HTMLButtonElement>('pg-registrar').disabled = true;
  try {
    const nuevo = await repo.registrarPago({ socio_id: s.id, fecha: fechaP, concepto, cuota_n: concepto === 'CUOTA' ? cuota : null, monto,
      medio: $<HTMLSelectElement>('pg-medio').value as Pago['medio'],
      operacion: $<HTMLInputElement>('pg-operacion').value.trim() || null, nota: $<HTMLInputElement>('pg-nota').value.trim() || null });
    (s.pagos ??= []).push(nuevo);
    toast(`Pago registrado: ${etiquetaConcepto(nuevo.concepto, nuevo.cuota_n)} ${usd(nuevo.monto)}`);
    renderPagos(true); render();
  } catch (x: any) { err('pg-err', x?.message || String(x)); }
  finally { resetBotonPago(); }
}
function resetBotonPago() {
  const b = $<HTMLButtonElement>('pg-registrar');
  b.disabled = false; delete b.dataset.confirmar; b.textContent = 'Registrar pago';
}

async function confirmarAnulacion(id: string) {
  const s = guardado(); if (!s) return;
  const motivo = ($('pg-motivo') as HTMLInputElement).value.trim();
  if (motivo.length < 5) return err('pg-err', 'Escribe el motivo de la anulación (mínimo 5 letras).');
  try {
    const p = await repo.anularPago(id, motivo);
    s.pagos = (s.pagos ?? []).map(x => (x.id === id ? p : x));
    anulando = null; err('pg-err', null);
    toast('Pago anulado'); renderPagos(true); render(); if (s.id) cargarHistorial(s.id);
  } catch (x: any) { err('pg-err', x?.message || String(x)); }
}

// ================================================================== parámetros
const PARAM_PCT = ['tea', 'desgravamen_mensual'] as const;
function abrirParametros() {
  const f = $<HTMLFormElement>('params-form');
  for (const el of Array.from(f.querySelectorAll<HTMLInputElement>('input[name]'))) {
    const v = (params as any)[el.name];
    el.value = (PARAM_PCT as readonly string[]).includes(el.name) ? String(+(v * 100).toFixed(4)) : v ?? '';
    el.disabled = !editor;
  }
  $('params-coefs').innerHTML = [...coefs.entries()].sort((a, b) => a[0] - b[0]).map(([area, c]) =>
    `<label class="f">Puesto de ${area} m² (%)<input data-area="${area}" type="number" step="0.001" min="0.001" max="0.499" value="${+(c * 100).toFixed(4)}" ${editor ? '' : 'disabled'} /></label>`).join('');
  show('params-save', editor); err('params-err', null);
  show('params');
}
async function guardarParametros() {
  const f = $<HTMLFormElement>('params-form');
  const p: any = { ...params };
  for (const el of Array.from(f.querySelectorAll<HTMLInputElement>('input[name]'))) {
    p[el.name] = (PARAM_PCT as readonly string[]).includes(el.name) ? Number(el.value) / 100
      : el.name === 'portes_mensual' ? Number(el.value) : (el.value.trim() || null);
  }
  for (const k of ['banco', 'titular_cuenta', 'cuenta_dolares', 'cci_dolares', 'cuenta_soles', 'cci_soles', 'vendedor_razon_social', 'vendedor_ruc', 'vendedor_domicilio', 'vendedor_partida', 'firmante1_nombre', 'firmante1_dni', 'firmante1_cargo'])
    if (!p[k]) return err('params-err', 'Completa todos los datos de cuentas, vendedor y firmante 1.');
  try {
    await repo.guardarParametros(p);
    for (const el of Array.from(f.querySelectorAll<HTMLInputElement>('input[data-area]'))) {
      const area = Number(el.dataset.area), c = Number(el.value) / 100;
      if (c !== coefs.get(area)) await repo.guardarCoeficiente(area, c);
    }
    const c = await repo.cargar();
    params = c.params; coefs = c.coefs; socios = c.socios;
    show('params', false); render(); toast('Parámetros guardados');
  } catch (e: any) { err('params-err', e?.message || String(e)); }
}

// ================================================================== reportes
function abrirReportes() {
  const lista = filtrados();
  const tipo = document.querySelector('#tipo-seg button.on')?.textContent || 'Todos';
  const otros = [$<HTMLSelectElement>('etapa').value && 'etapa', $<HTMLInputElement>('solo-pend').checked && 'solo con pendientes',
    $<HTMLInputElement>('q').value.trim() && 'búsqueda'].filter(Boolean);
  $('rep-filtro').textContent = `Se descargan las ${lista.length} personas que ves en la tabla (${tipo}${otros.length ? ' · ' + otros.join(', ') : ''}). `
    + 'Cambia el filtro antes para obtener otro grupo.';
  $('rep-lista').innerHTML = REPORTES.map(r => `<li><button type="button" data-rep="${r.id}"><span><b>${esc(r.nombre)}</b>
    <small>${esc(r.detalle)}</small></span><span class="dl">Descargar ↓</span></button></li>`).join('');
  show('reportes');
}

function descargarReporte(id: IdReporte) {
  const { archivo, filas } = reporte(id, filtrados(), params);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([aCSV(filas)], { type: 'text/csv;charset=utf-8' }));
  a.download = archivo;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Descargado: ${archivo}`);
}

// ================================================================== eventos
$<HTMLSelectElement>('etapa').innerHTML += ETAPAS.map(e => `<option value="${e.id}">${esc(e.label)}</option>`).join('');
campo('estado_civil').innerHTML += ESTADOS_CIVILES.map(e => `<option>${e}</option>`).join('');
titCampo('estado_civil').innerHTML += ESTADOS_CIVILES.map(e => `<option>${e}</option>`).join('');

$('login-form').addEventListener('submit', async e => {
  e.preventDefault(); err('login-err', null);
  const btn = $('login-form').querySelector<HTMLButtonElement>('button[type=submit]')!; btn.disabled = true;
  const { error } = await supabase!.auth.signInWithPassword({ email: $<HTMLInputElement>('email').value.trim(), password: $<HTMLInputElement>('password').value });
  btn.disabled = false;
  if (error) return err('login-err', 'No se pudo iniciar sesión. Revisa correo y contraseña.');
  await despuesDeLogin();
});
$('mfa-form').addEventListener('submit', e => { e.preventDefault(); verificarCodigo('mfa-code', 'mfa-err'); });
$('enroll-form').addEventListener('submit', e => { e.preventDefault(); verificarCodigo('enroll-code', 'enroll-err'); });
document.querySelectorAll('[data-logout]').forEach(b => b.addEventListener('click', async () => {
  if (supabase) await supabase.auth.signOut();
  location.reload();
}));

$('q').addEventListener('input', render);
$('etapa').addEventListener('change', render);
$('solo-pend').addEventListener('change', render);
$('tipo-seg').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return;
  document.querySelectorAll('#tipo-seg button').forEach(x => x.classList.remove('on')); b.classList.add('on'); render();
});
$('rows').addEventListener('click', e => {
  const id = (e.target as HTMLElement).closest('tr')?.getAttribute('data-id');
  const s = socios.find(x => x.id === id); if (s) abrirFicha(s);
});
$('btn-nuevo').addEventListener('click', () => abrirFicha(nuevoSocio()));
$('btn-export').addEventListener('click', abrirReportes);
$('rep-close').addEventListener('click', () => show('reportes', false));
$('pg-concepto').addEventListener('change', () => { resetBotonPago(); err('pg-err', null); sugerirMonto(); });
$('pg-registrar').addEventListener('click', registrarPago);
$('pg-nuevo').addEventListener('input', e => {
  if ((e.target as HTMLElement).id === 'pg-monto') resetBotonPago();
  err('pg-err', null); e.stopPropagation(); // no recalcula la ficha
});
// Enter dentro de pagos no debe enviar (guardar) la ficha
$('f-pagos-sec').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || (e.target as HTMLElement).tagName !== 'INPUT') return;
  e.preventDefault();
  if ((e.target as HTMLElement).id === 'pg-motivo') confirmarAnulacion(anulando!); else registrarPago();
});
$('pg-rows').addEventListener('input', e => e.stopPropagation());
$('pg-rows').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!b) return;
  if (b.dataset.pgAnular) { anulando = b.dataset.pgAnular; err('pg-err', null); renderPagos(); }
  else if (b.dataset.pgCancel !== undefined) { anulando = null; renderPagos(); }
  else if (b.dataset.pgOk) confirmarAnulacion(b.dataset.pgOk);
});
$('rep-lista').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-rep]');
  if (b) descargarReporte(b.dataset.rep as IdReporte);
});

form().addEventListener('submit', e => { e.preventDefault(); guardar(); });
form().querySelectorAll('[data-cerrar]').forEach(b => b.addEventListener('click', cerrarFicha));
$('ficha').addEventListener('click', e => { if (e.target === $('ficha')) cerrarFicha(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('reportes').hidden) show('reportes', false); else if (!$('elim').hidden) show('elim', false); else if (!$('tit').hidden) show('tit', false); else if (!$('elims').hidden) show('elims', false); else if (!$('carga').hidden) show('carga', false); else if (!$('params').hidden) show('params', false); else if (!$('ficha').hidden) cerrarFicha(); } });
form().addEventListener('input', e => {
  const t = e.target as HTMLInputElement;
  if (['estado_civil', 'tipo_socio', 'forma_pago', 'cocomprador_nombre'].includes(t.name)) toggleConyuge();
  actualizarCalculos(); mostrarAlertas();
});
form().addEventListener('change', e => { if (['estado_civil', 'tipo_socio', 'forma_pago'].includes((e.target as HTMLElement).getAttribute('name') || '')) { toggleConyuge(); actualizarCalculos(); } });
$('f-locales').addEventListener('input', e => {
  const t = e.target as HTMLInputElement, i = Number(t.closest('tr')?.getAttribute('data-i')), k = t.dataset.k as keyof LocalInput;
  if (!locEdit[i] || !k) return;
  (locEdit[i] as any)[k] = k === 'precio' ? Number(t.value) || 0 : t.value;
  if (k === 'precio') {
    const nota = t.closest('td')?.querySelector('.lista-nota');
    if (nota) nota.innerHTML = difLista(locEdit[i], puestos.get(locEdit[i].codigo.trim().toUpperCase()));
  }
});
$('f-locales').addEventListener('change', e => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.k === 'codigo') {
    const i = Number(t.closest('tr')?.getAttribute('data-i'));
    const antes = puestos.get(locEdit[i].codigo.trim().toUpperCase());
    locEdit[i].codigo = t.value.trim().toUpperCase().replace(/^([A-Z]+)\s*-?\s*(\d+)$/, '$1-$2');
    // precio pactado vacio (o igual a la lista del puesto anterior): se llena con la lista del nuevo puesto
    const nuevo = puestos.get(locEdit[i].codigo);
    if (nuevo?.precio != null && (!(Number(locEdit[i].precio) > 0) || (antes?.precio != null && Number(locEdit[i].precio) === antes.precio)))
      locEdit[i].precio = nuevo.precio;
    renderLocales(); actualizarCalculos(); mostrarAlertas();
  }
});
$('f-locales').addEventListener('click', e => {
  const li = (e.target as HTMLElement).getAttribute('data-lista');
  if (li != null) {
    const l = locEdit[Number(li)], p = l && puestos.get(l.codigo.trim().toUpperCase());
    if (p?.precio != null) { l.precio = p.precio; renderLocales(); actualizarCalculos(); mostrarAlertas(); }
    return;
  }
  const i = (e.target as HTMLElement).getAttribute('data-quitar');
  if (i == null) return;
  locEdit.splice(Number(i), 1); renderLocales(); actualizarCalculos(); mostrarAlertas();
});
$('f-add-local').addEventListener('click', () => {
  if (locEdit.length >= 6) return;
  locEdit.push({ codigo: '', precio: 0, ubicacion: null }); renderLocales();
  ($('f-locales').querySelector<HTMLInputElement>(`tr[data-i="${locEdit.length - 1}"] input[data-k=codigo]`))?.focus();
});
$('f-ver-crono').addEventListener('click', () => {
  const on = $('f-crono').hidden; show('f-crono', on);
  $('f-ver-crono').textContent = on ? 'Ocultar cronograma' : 'Ver cronograma de cuotas';
  if (on) renderCronograma();
});

$('btn-params').addEventListener('click', abrirParametros);
$('f-eliminar').addEventListener('click', abrirEliminar);
$('f-titular').addEventListener('click', abrirTitularidad);
$('tit-form').addEventListener('submit', e => { e.preventDefault(); confirmarTitularidad(); });
$('tit-cancel').addEventListener('click', () => show('tit', false));
$('tit-form').addEventListener('input', () => { err('tit-err', null); toggleTitConyuge(); });
$('tit-form').addEventListener('change', toggleTitConyuge);
$('elim-form').addEventListener('submit', e => { e.preventDefault(); confirmarEliminar(); });
$('elim-cancel').addEventListener('click', () => show('elim', false));
$('elim-form').addEventListener('input', () => err('elim-err', null));
$('btn-eliminados').addEventListener('click', abrirEliminados);
$('elims-close').addEventListener('click', () => show('elims', false));
$('btn-carga').addEventListener('click', abrirCarga);
$('carga-close').addEventListener('click', () => show('carga', false));
$('params-cancel').addEventListener('click', () => show('params', false));
$('params-form').addEventListener('submit', e => { e.preventDefault(); guardarParametros(); });

boot();
