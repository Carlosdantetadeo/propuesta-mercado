// Informe de formato de las hojas (SOLO lectura, API de Google Sheets): caracteres mal puestos,
// valores escritos de varias formas y estructura no adecuada, para corregirlos en el Excel.
// No escribe nada en las hojas ni en la base. Los datos personales salen enmascarados (Aaaa 9999):
// la fila, el N° de orden y la columna bastan para ubicar la celda.
//
//   npx tsx scripts/revisar-formato.ts           -> copias de prueba (GOOGLE_SHEET_PRUEBA_ID / _COMPRADORES_ID)
//   npx tsx scripts/revisar-formato.ts --reales  -> hojas reales (GOOGLE_SHEET_ID / GOOGLE_SHEET_COMPRADORES_ID)
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { GoogleAuth } from 'google-auth-library';
import { codigoPuesto, leerHoja, normEnc, PESTANA, type Hoja } from '../src/lib/carga/hoja';
import { desdeSerie, filasDesdeGrilla } from '../src/lib/carga/sheets';

process.loadEnvFile('.env');
const reales = process.argv.includes('--reales');
const IDS: Record<Hoja, string | undefined> = reales
  ? { SOCIOS: process.env.GOOGLE_SHEET_ID, COMPRADORES: process.env.GOOGLE_SHEET_COMPRADORES_ID }
  : { SOCIOS: process.env.GOOGLE_SHEET_PRUEBA_ID, COMPRADORES: process.env.GOOGLE_SHEET_PRUEBA_COMPRADORES_ID };

type Celda = {
  formattedValue?: string;
  userEnteredValue?: { stringValue?: string; numberValue?: number; formulaValue?: string };
  effectiveValue?: { stringValue?: string; numberValue?: number; boolValue?: boolean; errorValue?: { type?: string } };
  effectiveFormat?: { numberFormat?: { type?: string } };
};
type Hallazgo = { tipo: string; fila: number | null; orden: string; columna: string; valor: string; arreglo: string; resumen?: boolean };

const PERSONAL = /NOMBRE|DNI|TELEF|DIRECC|NACIMIENTO|CADUCIDAD|OBSERV|MENSAJE|DATOS DE PAGO|DATOS DE CUENTA|PENDIENTE FIRMA/;
const MONTOS = /^(PRECIO|DESCUENTOS|PAGO ANTICIPADO|MONTO|CONTRATO 10|CONTRATO 20|MAX\. 3 MESES|DEPOSITO DEL 20)/;
const FECHAS = /^(FECHA|INICIO PAGO CUOTAS|PENDIENTE FIRMA|FIRMA DE CONTRATO|PAGO FECHA)/;
const SI_NO = /^(COPIA DE DNI|SE ENVIO INF ANEXO 1|FIRMO ANEXO 1|PROGRAMACION|FIRMO CONTRATO|CONSTANCIA DE SEPARACION|NOTARIA)/;
const PAGOS_OK = /^(PAGO 10%|PAGO PUESTOS AL CONTADO|PAGO 10% MAX)/;
const CATALOGOS = /^(SOCIO CONTACTADO|TIPO DE COMPRADOR|RUBRO|ESTADO CIVIL|CIUDAD|DISTRITO|STATUS \/PAGOS|MERCADO MAYORISTA)$/;

/** Enmascara letras y digitos pero deja ver espacios, simbolos y caracteres raros: "Juan  Pérez" -> "Aaaa··Aaaaa". */
const mascara = (s: string) => s.replace(/[A-ZÁÉÍÓÚÑÜ]/g, 'A').replace(/[a-záéíóúñü]/g, 'a').replace(/\d/g, '9');
const visible = (s: string) => s.replace(/ /g, '·').replace(/ /g, '⍽').replace(/[​-‍﻿]/g, '◊').replace(/\t/g, '⇥').replace(/\r?\n/g, '↵');
const recortar = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n)}…` : s);

async function revisar(hoja: Hoja, id: string, token: string) {
  const api = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(id);
  const pedir = async (u: string) => { const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as any; };
  const meta = await pedir(`${api}?fields=properties.title,sheets.properties.title`);
  const titulo: string | undefined = meta.sheets.map((s: any) => s.properties.title).find((t: string) => normEnc(t) === PESTANA[hoja]);
  const h: Hallazgo[] = [];
  const add = (tipo: string, fila: number | null, orden: string, columna: string, valor: string, arreglo: string, resumen = false) => h.push({ tipo, fila, orden, columna, valor, arreglo, resumen });
  if (!titulo) { add('Estructura', null, '', '', '', `Falta la pestaña "${PESTANA[hoja]}"`); return { libro: meta.properties.title, h, filasDatos: 0, lectura: null }; }
  if (titulo !== titulo.trim() || /\s{2,}/.test(titulo)) add('Estructura', null, '', 'Nombre de la pestaña', visible(titulo), 'Quitar espacios dobles o al inicio/final del nombre de la pestaña');

  const campos = 'sheets(merges,properties(gridProperties),data(rowData(values(formattedValue,userEnteredValue,effectiveValue,effectiveFormat/numberFormat/type))))';
  const r = await pedir(`${api}?includeGridData=true&ranges=${encodeURIComponent(`'${titulo.replace(/'/g, "''")}'`)}&fields=${encodeURIComponent(campos)}`);
  const hojaApi = r.sheets[0];
  const grilla: Celda[][] = (hojaApi.data?.[0]?.rowData ?? []).map((f: any) => f.values ?? []);

  // encabezados: fila con "Nº ORDEN" en la primera columna; la siguiente trae los sub-encabezados (LOCAL 1, A/B/C...)
  const cab = grilla.slice(0, 12).findIndex(f => normEnc(f[0]?.formattedValue) === 'N ORDEN');
  if (cab < 0) { add('Estructura', null, '', 'Nº ORDEN', '', 'No se encontró el encabezado "Nº ORDEN" en la columna A de las primeras 12 filas'); return { libro: meta.properties.title, h, filasDatos: 0, lectura: null }; }
  const encCrudo = (grilla[cab] ?? []).map(c => c.formattedValue ?? '');
  const enc = encCrudo.map(normEnc);
  const sub1 = (grilla[cab + 1] ?? []).map(c => normEnc(c.formattedValue));
  const sub2 = (grilla[cab + 2] ?? []).map(c => normEnc(c.formattedValue));
  const ancho = Math.max(...grilla.map(f => f.length));
  // nombre de cada columna: el encabezado del bloque al que pertenece (+ sub-encabezado si lo hay)
  const bloque: string[] = [], local: string[] = []; let actual = '', loc = '';
  for (let j = 0; j < ancho; j++) {
    if (enc[j]) { actual = enc[j]; loc = ''; }
    if (sub1[j]) loc = sub1[j];
    bloque[j] = actual; local[j] = loc;
  }
  const partes = (j: number) => [enc[j] ? encCrudo[j].replace(/\s+/g, ' ').trim() : bloque[j] || '(sin encabezado)', local[j], sub2[j]].filter((x, k, a) => x && a.indexOf(x) === k);
  const nombreCol = (j: number) => `${partes(j).join(' · ')} [col ${letra(j)}]`;
  // en NUMERACION cada local tiene 3 columnas: N (codigo del puesto), M2 y CF
  const esCodigoPuesto = (j: number) => bloque[j] === 'NUMERACION' && (sub2[j] === 'N' || (!sub2[j] && /^LOCAL \d+$/.test(sub1[j] ?? '')));

  encCrudo.forEach((e, j) => {
    if (!e) return;
    if (e !== e.trim() || /\s{2,}/.test(e)) add('Encabezados', cab + 1, '', nombreCol(j), visible(e), 'Dejar un solo espacio entre palabras y ninguno al inicio o final');
    if (/\n/.test(e)) add('Encabezados', cab + 1, '', nombreCol(j), visible(e), 'Quitar el salto de línea dentro del encabezado');
  });
  const vistos = new Map<string, number>();
  enc.forEach((e, j) => { if (!e) return; if (vistos.has(e) && e !== 'N ORDEN') add('Encabezados', cab + 1, '', nombreCol(j), e, `Encabezado repetido (también en la columna ${letra(vistos.get(e)!)})`); vistos.set(e, j); });

  // filas de datos: desde la tercera fila bajo el encabezado (igual que la carga)
  const inicio = cab + 3;
  const conDatos = (f: Celda[] | undefined) => !!f?.some(c => (c.formattedValue ?? '').trim());
  let ultima = inicio - 1;
  for (let i = inicio; i < grilla.length; i++) if (conDatos(grilla[i])) ultima = i;
  const colOrden = 0, colNombre = enc.indexOf('NOMBRES Y APELLIDOS');
  const ordenFinal = enc.lastIndexOf('N ORDEN');   // la hoja repite el N° al final (a veces ya numerado hacia abajo)
  const esFicha = (f: Celda[] | undefined) => !!((f?.[colOrden]?.formattedValue ?? '').trim() || (f?.[colNombre]?.formattedValue ?? '').trim());
  ultima = inicio - 1;
  for (let i = inicio; i < grilla.length; i++) if (esFicha(grilla[i])) ultima = i;
  // datos sueltos debajo de la ultima ficha (sin contar el N° repetido al final)
  for (let i = ultima + 1; i < grilla.length; i++) {
    const sueltas = (grilla[i] ?? []).map((c, j) => [c, j] as const).filter(([c, j]) => j !== ordenFinal && (c.formattedValue ?? '').trim() && !c.userEnteredValue?.formulaValue);
    for (const [, j] of sueltas) add('Estructura', i + 1, '', nombreCol(j), '', 'Dato suelto debajo de la última ficha: borrarlo o completar la fila', true);
  }
  const ordenes = new Map<string, number[]>();
  const catalogo = new Map<number, Map<string, Set<string>>>();
  let filasDatos = 0, vacias: number[] = [];

  for (let i = inicio; i <= ultima; i++) {
    const f = grilla[i] ?? [];
    const fila = i + 1;
    const ordenTxt = (f[colOrden]?.formattedValue ?? '').trim();
    if (normEnc(ordenTxt) === 'TOTALES') continue;
    if (!esFicha(f)) {
      const resto = f.some((c, j) => j !== ordenFinal && (c.formattedValue ?? '').trim());
      if (resto) add('Estructura', fila, '(sin N°)', nombreCol(colOrden), '', 'Fila con datos pero sin N° de orden ni nombre (¿sobra o se movió?)');
      else vacias.push(fila);
      continue;
    }
    filasDatos++;
    const orden = ordenTxt || '(sin N°)';
    if (!ordenTxt) add('Estructura', fila, orden, nombreCol(colOrden), '', 'Fila con nombre pero sin N° de orden');
    if (ordenTxt) ordenes.set(normEnc(ordenTxt), [...(ordenes.get(normEnc(ordenTxt)) ?? []), fila]);

    f.forEach((c, j) => {
      const fmt = c.formattedValue ?? '';
      const crudo = c.userEnteredValue?.stringValue;
      const e = bloque[j] ?? '';
      const col = nombreCol(j);
      const ver = (s: string) => recortar(visible(PERSONAL.test(e) ? mascara(s) : s));
      if (!fmt.trim() && crudo === undefined) return;
      if (j === ordenFinal) return;
      if (j >= enc.length || !bloque[j]) { add('Estructura', fila, orden, col, ver(fmt), 'Dato en una columna sin encabezado: moverlo a su columna o borrarlo'); return; }
      if (c.effectiveValue?.errorValue || /^#(REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NUM!|ERROR!)/.test(fmt)) { add('Fórmulas', fila, orden, col, fmt, 'La fórmula da error: revisarla o escribir el valor'); return; }

      // --- caracteres
      if (crudo !== undefined) {
        if (/[ ​-‍﻿]/.test(crudo)) add('Caracteres invisibles', fila, orden, col, ver(crudo), 'Hay un espacio especial o carácter invisible (⍽/◊): borrar y volver a escribir');
        if (/\t/.test(crudo)) add('Caracteres invisibles', fila, orden, col, ver(crudo), 'Hay un tabulador (⇥): reemplazar por un espacio');
        if (/\r?\n/.test(crudo) && !/OBSERV|MENSAJE|DATOS DE/.test(e)) add('Saltos de línea', fila, orden, col, ver(crudo), 'Hay un salto de línea (↵) dentro de la celda: dejar todo en una línea');
        if (crudo !== crudo.trim() && crudo.trim()) add('Espacios', fila, orden, col, ver(crudo), 'Espacio al inicio o al final: borrarlo');
        if (/\S {2,}\S/.test(crudo)) add('Espacios', fila, orden, col, ver(crudo), 'Dos o más espacios seguidos: dejar uno');
        if (/Ã.|Â|�|â€/.test(crudo)) add('Letras dañadas', fila, orden, col, ver(crudo), 'Letras dañadas (Ã, Â, �): reescribir la tilde o la ñ');
        if (/[a-záéíóúñ]/.test(crudo) && /[A-ZÁÉÍÓÚÑ]{2}/.test(crudo) && /^(NOMBRES|DIRECCION|CIUDAD|DISTRITO|RUBRO|ESTADO CIVIL)/.test(e)) add('Mayúsculas', fila, orden, col, ver(crudo), 'Mezcla de mayúsculas y minúsculas: la hoja usa todo en MAYÚSCULAS');
      }

      // --- por tipo de columna
      const tipoNum = c.effectiveFormat?.numberFormat?.type;
      const num = c.effectiveValue?.numberValue;
      if (e === 'DNI') {
        const partes = String(crudo ?? num ?? '').toUpperCase().split(/\s+Y\s+|[;/,]|\s+-\s+/).map(p => p.trim()).filter(Boolean);
        for (const p of partes) {
          if (/[.\s-]/.test(p)) add('DNI', fila, orden, col, ver(p), 'El DNI tiene puntos, espacios o guiones: dejar solo los 8 dígitos');
          else if (/^O\d{7}$/.test(p)) add('DNI', fila, orden, col, ver(p), 'Empieza con la letra O en vez de cero');
          else if (/^\d+$/.test(p) && p.length !== 8) add('DNI', fila, orden, col, ver(p), `Tiene ${p.length} dígitos (el DNI tiene 8)${p.length < 8 && num !== undefined ? ': guardar la celda como texto para no perder el cero inicial' : ''}`);
          else if (!/^\d+$/.test(p) && !/^[A-Z0-9]{9,12}$/.test(p)) add('DNI', fila, orden, col, ver(p), 'No parece un DNI ni un carné de extranjería');
        }
      } else if (e === 'TELEF') {
        for (const p of String(crudo ?? num ?? '').split(/\s*[/,;]\s*|\s+Y\s+/i).filter(Boolean)) {
          const d = p.replace(/[\s.-]/g, '');
          if (!/^\d+$/.test(d)) add('Teléfono', fila, orden, col, ver(p), 'El teléfono tiene letras u otros símbolos');
          else if (!(d.length === 9 && d.startsWith('9')) && !(d.length === 11 && d.startsWith('519'))) add('Teléfono', fila, orden, col, ver(p), `Tiene ${d.length} dígitos (un celular tiene 9 y empieza con 9)`);
          else if (d !== p) add('Teléfono', fila, orden, col, ver(p), 'Escrito con espacios, puntos o guiones (la carga lo acepta; ideal: solo los 9 dígitos)', true);
        }
      } else if (esCodigoPuesto(j)) {
        const t = fmt.trim();
        const cod = codigoPuesto(t);
        if (!cod) add('Puestos', fila, orden, col, t, 'Código de puesto no válido: debe ser LETRA-NÚMERO, por ejemplo V-12');
        else if (t !== cod) add('Puestos', fila, orden, col, t, `Escribirlo como ${cod} (mayúscula, guion, sin ceros a la izquierda)`);
      } else if (MONTOS.test(e)) {
        if (crudo !== undefined && normEnc(crudo) !== 'OK') {
          if (/^[\s$S/.]*[\d.,]+\s*$/.test(crudo)) add('Montos', fila, orden, col, crudo, 'Monto escrito como texto: escribir solo el número (sin $ ni comas) y darle formato de número');
          else if (crudo.trim()) add('Montos', fila, orden, col, recortar(crudo), 'Texto en una columna de montos: dejar solo el número');
        }
      } else if (PAGOS_OK.test(e)) {
        if (crudo !== undefined && normEnc(crudo) !== 'OK' && !/^[\s$.,\d]+$/.test(crudo)) add('Pagos', fila, orden, col, recortar(crudo), 'En las columnas PAGÓ va "OK", el monto o la fecha del pago');
        else if (crudo !== undefined && crudo.trim() !== 'OK' && normEnc(crudo) === 'OK') add('Pagos', fila, orden, col, visible(crudo), 'Escribir OK en mayúsculas y sin espacios');
      } else if (FECHAS.test(e)) {
        if (num !== undefined && (tipoNum === 'DATE' || tipoNum === 'DATE_TIME')) {
          const a = desdeSerie(num).getUTCFullYear();
          const [min, max] = /NACIMIENTO/.test(e) ? [1900, 2010] : /CADUCIDAD/.test(e) ? [2000, 2100] : [2020, 2040];
          if (a < min || a > max) add('Fechas', fila, orden, col, PERSONAL.test(e) ? `año ${a}` : fmt, `El año ${a} no es posible: corregir el año`);
        } else if (num !== undefined && !/CUOTAS/.test(e)) {
          add('Fechas', fila, orden, col, PERSONAL.test(e) ? mascara(fmt) : fmt, 'Es un número sin formato de fecha: darle formato Fecha');
        } else if (crudo !== undefined && /\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*\d{2,4}/.test(crudo)) {
          add('Fechas', fila, orden, col, ver(crudo), 'Fecha escrita como texto: volver a escribirla como fecha (día/mes/año) para que Sheets la reconozca');
        }
      } else if (SI_NO.test(e)) {
        const v = normEnc(fmt);
        if (!['SI', 'NO', 'OK', 'NO FIRMO', 'X'].includes(v)) add('Sí / No', fila, orden, col, recortar(fmt), 'Valor fuera de la lista: usar SI, NO u OK');
        else if (fmt !== v && v !== 'X') add('Sí / No', fila, orden, col, visible(fmt), `Escribirlo como ${v} (mayúsculas, sin tilde ni espacios)`);
      }
      if (CATALOGOS.test(e) && fmt.trim()) {
        const k = normEnc(fmt).replace(/[.\-–]/g, ' ').replace(/\s+/g, ' ').trim();
        const m = catalogo.get(j) ?? new Map<string, Set<string>>();
        m.set(k, (m.get(k) ?? new Set()).add(fmt)); catalogo.set(j, m);
      }
    });
  }

  // --- estructura de conjunto
  for (const [n, filas] of ordenes) if (filas.length > 1) add('Estructura', filas[0], n, nombreCol(colOrden), '', `N° de orden repetido en las filas ${filas.join(', ')}`);
  if (vacias.length) add('Estructura', vacias[0], '', '(fila completa)', '', `${vacias.length} fila(s) vacía(s) en medio de los datos: ${resumirFilas(vacias)}. Borrarlas o no dejar huecos`);
  for (const mg of hojaApi.merges ?? []) {
    if (mg.endRowIndex > inicio && mg.startRowIndex <= ultima)
      add('Estructura', mg.startRowIndex + 1, '', `${letra(mg.startColumnIndex)}${mg.startRowIndex + 1}:${letra(mg.endColumnIndex - 1)}${mg.endRowIndex}`, '', 'Celdas combinadas dentro de los datos: descombinarlas (la carga solo lee la primera)');
  }
  for (const [j, m] of catalogo) for (const [, formas] of m) if (formas.size > 1)
    add('Mismo valor escrito distinto', null, '', nombreCol(j), [...formas].map(s => `"${visible(s)}"`).join(' · '), 'Unificar: escribirlo siempre igual');

  // problemas que ya detecta la carga (bloquean la ficha o son avisos)
  const filas = filasDesdeGrilla(hojaApi.data ?? []);
  const lectura = leerHoja(hoja, filas, t => createHash('sha256').update(t).digest('hex'));
  return { libro: meta.properties.title, h, filasDatos, lectura };
}

function letra(j: number) { let s = ''; j++; while (j > 0) { const m = (j - 1) % 26; s = String.fromCharCode(65 + m) + s; j = Math.floor((j - 1) / 26); } return s; }
function resumirFilas(fs: number[]) { return fs.length > 12 ? `${fs.slice(0, 12).join(', ')}…` : fs.join(', '); }
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const ORDEN_TIPOS = ['Estructura', 'Encabezados', 'Fórmulas', 'Letras dañadas', 'Caracteres invisibles', 'Saltos de línea', 'Espacios', 'Mayúsculas',
  'DNI', 'Teléfono', 'Puestos', 'Montos', 'Pagos', 'Fechas', 'Sí / No', 'Mismo valor escrito distinto'];

const token = (await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] }).getAccessToken())!;
const hoy = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'long', timeStyle: 'short' }).format(new Date());
let cuerpo = '';
for (const hoja of ['SOCIOS', 'COMPRADORES'] as const) {
  const id = IDS[hoja];
  if (!id) { console.log(`${hoja}: falta el id en .env`); continue; }
  const { libro, h, filasDatos, lectura } = await revisar(hoja, id, token);
  const porTipo = new Map<string, Hallazgo[]>();
  const urgentes = h.filter(x => !x.resumen).length;
  for (const x of h) porTipo.set(x.tipo, [...(porTipo.get(x.tipo) ?? []), x]);
  const tipos = [...porTipo.keys()].sort((a, b) => ORDEN_TIPOS.indexOf(a) - ORDEN_TIPOS.indexOf(b));
  const carga = (lectura?.problemas ?? []);
  console.log(`${hoja}: ${filasDatos} filas con datos · ${h.length} problemas de formato (${urgentes} a corregir, ${h.length - urgentes} de estilo) · ${carga.length} observaciones de la carga`);
  cuerpo += `<section><h2>${hoja === 'SOCIOS' ? 'Socios A, B y C' : 'Compradores'} <small>${esc(libro)}</small></h2>
  <p>${filasDatos} filas con datos · <b>${urgentes}</b> a corregir + ${h.length - urgentes} de estilo (agrupados) · <b>${carga.length}</b> observaciones de la carga${lectura?.error ? ` · <b class="mal">La carga no puede leer la hoja: ${esc(lectura.error)}</b>` : ''}</p>
  <table class="res"><tr><th>Tipo de problema</th><th>Cantidad</th></tr>${tipos.map(t => `<tr><td>${t}</td><td>${porTipo.get(t)!.length}</td></tr>`).join('')}
  <tr><td>Observaciones de la carga (sección final)</td><td>${carga.length}</td></tr></table>`;
  for (const t of tipos) {
    const todos = porTipo.get(t)!.sort((a, b) => (a.fila ?? 0) - (b.fila ?? 0));
    const grupos = new Map<string, Hallazgo[]>();
    for (const x of todos.filter(x => x.resumen)) { const k = `${x.columna.replace(/ \[col [A-Z]+\]$/, '')}|${x.arreglo}`; grupos.set(k, [...(grupos.get(k) ?? []), x]); }
    const l = [...todos.filter(x => !x.resumen), ...[...grupos.values()].map(g => ({ ...g[0], fila: g[0].fila, orden: `${g.length} celdas`,
      valor: `filas ${resumirFilas(g.map(x => x.fila!))}`, columna: g[0].columna }))];
    cuerpo += `<h3>${t} <small>(${l.length})</small></h3><table><tr><th>Fila</th><th>N°</th><th>Columna</th><th>Cómo se ve</th><th>Qué hacer</th></tr>
    ${l.map(x => `<tr><td>${x.fila ?? '—'}</td><td>${esc(x.orden)}</td><td>${esc(x.columna)}</td><td class="v">${esc(x.valor)}</td><td>${esc(x.arreglo)}</td></tr>`).join('')}</table>`;
  }
  if (carga.length) {
    const ordenCarga = [...carga].sort((a, b) => Number(b.bloquea) - Number(a.bloquea) || a.fila - b.fila);
    cuerpo += `<h3>Observaciones de la carga <small>(${carga.length})</small></h3><p class="nota">Lo que la carga a la matriz no puede tomar tal cual. <b>Bloquea</b>: esa ficha no se carga hasta corregirla.</p>
    <table><tr><th>Fila</th><th>N°</th><th>Columna</th><th>Motivo</th><th></th></tr>
    ${ordenCarga.map(p => `<tr><td>${p.fila}</td><td>${p.n_orden ?? ''}</td><td>${esc(p.columna)}</td><td>${esc(p.motivo)}</td><td>${p.bloquea ? '<b class="mal">Bloquea</b>' : 'Aviso'}</td></tr>`).join('')}</table>`;
  }
  cuerpo += '</section>';
}

const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Informe de formato de las hojas</title><style>
@page{size:A4 landscape;margin:12mm}body{font-family:"Segoe UI",Arial,sans-serif;color:#1f2328;font-size:9.5pt;line-height:1.4}
h1{font-size:17pt;margin:0;color:#9a3412}h2{font-size:14pt;margin:22px 0 6px;padding:6px 10px;background:#fff1e8;border-left:5px solid #ee7326;break-before:page}
section:first-of-type h2{break-before:auto}h2 small,h3 small{font-weight:400;color:#57606a;font-size:10pt}h3{font-size:11.5pt;margin:16px 0 4px;break-after:avoid}
table{border-collapse:collapse;width:100%;margin:4px 0 8px}th,td{border:1px solid #d0d7de;padding:3px 6px;text-align:left;vertical-align:top}th{background:#f6f8fa}
tr{break-inside:avoid}table.res{width:auto;min-width:40%}td.v{font-family:Consolas,monospace;font-size:9pt;word-break:break-all}.mal{color:#b42318}
.nota{background:#eef6ff;border:1px solid #b6d4fe;border-radius:6px;padding:7px 10px}</style></head><body>
<h1>Informe de formato de las hojas ${reales ? '(hojas reales)' : '(copias de prueba)'}</h1>
<p>${esc(hoy)} · Solo lectura: no se cambió nada en las hojas ni en la matriz.</p>
<div class="nota"><b>Cómo leerlo.</b> "Fila" es el número de fila en Google Sheets y "col" la letra de la columna. En "Cómo se ve", los datos personales salen enmascarados
(<code>A</code> = letra, <code>9</code> = dígito) y los caracteres raros se marcan: <code>·</code> espacio, <code>⍽</code> espacio especial, <code>◊</code> carácter invisible,
<code>⇥</code> tabulador, <code>↵</code> salto de línea. Corrige en el Excel y vuelve a pedir el informe.</div>
${cuerpo}</body></html>`;
mkdirSync('reports', { recursive: true });
const base = `reports/informe-formato-${reales ? 'reales' : 'copias'}`;
writeFileSync(`${base}.html`, html);
console.log(`Informe: ${base}.html`);
