// Correcciones MECANICAS de formato en las COPIAS DE PRUEBA (nunca en las hojas reales).
// Sin --aplicar solo lee y arma la lista de cambios (reports/correcciones-copias.html).
// Con --aplicar escribe esos cambios: antes guarda un respaldo de cada celda en reports/ y vuelve a leer
// cada celda para no pisar algo que alguien cambio mientras tanto. Nunca toca formulas.
// Lo que no se puede corregir sin adivinar (años imposibles, DNI incompletos, dos personas, puestos
// que no existen) queda para una persona: ver scripts/revisar-formato.ts.
import { mkdirSync, writeFileSync } from 'node:fs';
import { GoogleAuth } from 'google-auth-library';
import { codigoPuesto, leerFechas, normEnc, PESTANA, type Hoja } from '../src/lib/carga/hoja';

process.loadEnvFile('.env');
const aplicar = process.argv.includes('--aplicar');
const IDS: Record<Hoja, string | undefined> = { SOCIOS: process.env.GOOGLE_SHEET_PRUEBA_ID, COMPRADORES: process.env.GOOGLE_SHEET_PRUEBA_COMPRADORES_ID };
for (const id of Object.values(IDS)) {
  if (!id) throw new Error('Faltan GOOGLE_SHEET_PRUEBA_ID / GOOGLE_SHEET_PRUEBA_COMPRADORES_ID en .env');
  if (id === process.env.GOOGLE_SHEET_ID || id === process.env.GOOGLE_SHEET_COMPRADORES_ID) throw new Error('Una copia de prueba apunta a una hoja real: no se corrige nada.');
}

type Celda = {
  formattedValue?: string;
  userEnteredValue?: { stringValue?: string; numberValue?: number; formulaValue?: string; boolValue?: boolean };
  effectiveFormat?: { numberFormat?: { type?: string; pattern?: string } };
};
type Nuevo = { stringValue: string } | { numberValue: number; fecha?: string };
type Cambio = { hoja: Hoja; sheetId: number; fila: number; col: number; columna: string; orden: string; antes: string; despues: string; motivo: string; nuevo: Nuevo; original: Celda['userEnteredValue'] };

const PERSONAL = /NOMBRE|DNI|TELEF|DIRECC|NACIMIENTO|CADUCIDAD|OBSERV|MENSAJE|DATOS DE PAGO|DATOS DE CUENTA|PENDIENTE FIRMA/;
const MAYUS = /^(NOMBRES Y APELLIDOS|DIRECCION|CIUDAD|DISTRITO|RUBRO|ESTADO CIVIL)$/;
const SI_NO = /^(COPIA DE DNI|SE ENVIO INF ANEXO 1|FIRMO ANEXO 1|PROGRAMACION|FIRMO CONTRATO|CONSTANCIA DE SEPARACION|NOTARIA)/;
const PAGOS_OK = /^(PAGO 10%|PAGO PUESTOS AL CONTADO|PAGO 10% MAX)/;
const MONTOS = /^(PRECIO|DESCUENTOS|PAGO ANTICIPADO|MONTO|CONTRATO 10|CONTRATO 20|MAX\. 3 MESES|DEPOSITO DEL 20)/;
const FECHAS = /^(FECHA|INICIO PAGO CUOTAS|PAGO FECHA)/;
const CATALOGOS = /^(SOCIO CONTACTADO|TIPO DE COMPRADOR|RUBRO|ESTADO CIVIL|CIUDAD|DISTRITO|STATUS \/PAGOS|MERCADO MAYORISTA)$/;

const mascara = (s: string) => s.replace(/[A-ZÁÉÍÓÚÑÜ]/g, 'A').replace(/[a-záéíóúñü]/g, 'a').replace(/\d/g, '9');
const visible = (s: string) => s.replace(/ /g, '·').replace(/ /g, '⍽').replace(/[​-‍﻿]/g, '◊').replace(/\t/g, '⇥').replace(/\r?\n/g, '↵');
const limpiar = (s: string, multilinea = false) => {
  let t = s.replace(/[​-‍﻿]/g, '').replace(/[ \t]/g, ' ');
  t = multilinea ? t.split(/\r?\n/).map(l => l.replace(/ {2,}/g, ' ').trim()).filter(Boolean).join('\n') : t.replace(/\s*\r?\n\s*/g, ' ');
  return t.replace(/ {2,}/g, ' ').trim();
};
const serie = (iso: string) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000) + 25569;
const letra = (j: number) => { let s = ''; j++; while (j > 0) { const m = (j - 1) % 26; s = String.fromCharCode(65 + m) + s; j = Math.floor((j - 1) / 26); } return s; };

const auth = new GoogleAuth({ scopes: [aplicar ? 'https://www.googleapis.com/auth/spreadsheets' : 'https://www.googleapis.com/auth/spreadsheets.readonly'] });
const token = (await auth.getAccessToken())!;
const pedir = async (url: string, cuerpo?: unknown) => {
  const r = await fetch(url, { method: cuerpo ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  if (!r.ok) throw new Error(`HTTP ${r.status}${r.status === 403 ? ': la cuenta de servicio no tiene permiso (¿la copia está compartida como Editor?)' : ''}`);
  return r.json() as any;
};

async function leer(hoja: Hoja) {
  const api = `https://sheets.googleapis.com/v4/spreadsheets/${IDS[hoja]}`;
  const meta = await pedir(`${api}?fields=properties.title,sheets.properties(title,sheetId)`);
  const p = meta.sheets.map((s: any) => s.properties).find((x: any) => normEnc(x.title) === PESTANA[hoja]);
  const campos = 'sheets(data(rowData(values(formattedValue,userEnteredValue,effectiveFormat/numberFormat))))';
  const r = await pedir(`${api}?includeGridData=true&ranges=${encodeURIComponent(`'${p.title.replace(/'/g, "''")}'`)}&fields=${encodeURIComponent(campos)}`);
  const grilla: Celda[][] = (r.sheets[0].data?.[0]?.rowData ?? []).map((f: any) => f.values ?? []);
  return { libro: meta.properties.title as string, sheetId: p.sheetId as number, titulo: p.title as string, grilla };
}

function proponer(hoja: Hoja, sheetId: number, grilla: Celda[][]): Cambio[] {
  const cab = grilla.slice(0, 12).findIndex(f => normEnc(f[0]?.formattedValue) === 'N ORDEN');
  if (cab < 0) throw new Error(`${hoja}: no se encontró el encabezado Nº ORDEN`);
  const enc = (grilla[cab] ?? []).map(c => normEnc(c.formattedValue));
  const sub1 = (grilla[cab + 1] ?? []).map(c => normEnc(c.formattedValue));
  const sub2 = (grilla[cab + 2] ?? []).map(c => normEnc(c.formattedValue));
  const ancho = Math.max(...grilla.map(f => f.length));
  const bloque: string[] = []; let actual = '';
  for (let j = 0; j < ancho; j++) { if (enc[j]) actual = enc[j]; bloque[j] = actual; }
  const esCodigoPuesto = (j: number) => bloque[j] === 'NUMERACION' && (sub2[j] === 'N' || (!sub2[j] && /^LOCAL \d+$/.test(sub1[j] ?? '')));
  const colNombre = enc.indexOf('NOMBRES Y APELLIDOS');
  const ordenFinal = enc.lastIndexOf('N ORDEN');
  const esFicha = (f?: Celda[]) => !!((f?.[0]?.formattedValue ?? '').trim() || (f?.[colNombre]?.formattedValue ?? '').trim());
  const cambios: Cambio[] = [];
  const propuesto = new Map<string, Cambio>();
  const poner = (i: number, j: number, c: Celda, nuevo: Nuevo, despues: string, motivo: string) => {
    const k = `${i}:${j}`, previo = propuesto.get(k);
    const e = bloque[j] ?? '';
    const ver = (s: string) => visible(PERSONAL.test(e) ? mascara(s) : s);
    if (previo) { previo.nuevo = nuevo; previo.despues = ver(despues); previo.motivo += ` + ${motivo}`; return; }
    const ch: Cambio = { hoja, sheetId, fila: i + 1, col: j, columna: `${e || '(sin encabezado)'}${sub1[j] && sub1[j] !== e ? ` · ${sub1[j]}` : ''} [col ${letra(j)}]`,
      orden: (grilla[i]?.[0]?.formattedValue ?? '').trim(), antes: ver(c.formattedValue ?? c.userEnteredValue?.stringValue ?? ''), despues: ver(despues), motivo, nuevo, original: c.userEnteredValue };
    propuesto.set(k, ch); cambios.push(ch);
  };
  /** valor de texto vigente (con lo ya propuesto) */
  const textoDe = (i: number, j: number) => { const pr = propuesto.get(`${i}:${j}`); return pr && 'stringValue' in pr.nuevo ? pr.nuevo.stringValue : grilla[i][j].userEnteredValue?.stringValue; };

  // encabezados: espacios
  (grilla[cab] ?? []).forEach((c, j) => {
    const s = c.userEnteredValue?.stringValue; if (s === undefined) return;
    const t = limpiar(s); if (t !== s) poner(cab, j, c, { stringValue: t }, t, 'Espacios en el encabezado');
  });

  let ultima = cab + 2;
  for (let i = cab + 3; i < grilla.length; i++) if (esFicha(grilla[i])) ultima = i;
  const catalogo = new Map<number, Map<string, Map<string, number[]>>>();   // col -> clave -> forma -> filas

  for (let i = cab + 3; i <= ultima; i++) {
    const f = grilla[i] ?? [];
    if (!esFicha(f) || normEnc(f[0]?.formattedValue) === 'TOTALES') continue;
    f.forEach((c, j) => {
      const u = c.userEnteredValue;
      if (!u || u.formulaValue !== undefined || j === ordenFinal || !bloque[j]) return;
      const e = bloque[j];
      const s = u.stringValue;
      // 1. espacios, invisibles y saltos de linea
      if (s !== undefined) {
        const t = limpiar(s, /OBSERV|MENSAJE|DATOS DE/.test(e) || e === 'DNI');
        if (t !== s && t) poner(i, j, c, { stringValue: t }, t, 'Espacios / caracteres invisibles');
      }
      // 1b. catalogos: sin guiones, puntos o comas sueltos al inicio o al final ("RUBRO -" -> "RUBRO")
      const v0 = textoDe(i, j);
      if (CATALOGOS.test(e) && v0 !== undefined) {
        const t = v0.replace(/^[\s\-–.,;]+|[\s\-–.,;]+$/g, '');
        if (t && t !== v0) poner(i, j, c, { stringValue: t }, t, 'Sin guion o punto suelto al final');
      }
      const v = textoDe(i, j);
      // 2. DNI: letra O por cero, sin puntos ni espacios internos, dos documentos separados por " / "
      if (e === 'DNI' && v !== undefined) {
        const piezas = v.toUpperCase().split(/\s+Y\s+|[;/,]|\s+-\s+|\s{2,}|\n/).map(p => p.replace(/[.\s-]/g, '')).filter(Boolean)
          .map(p => (/^O\d{7}$/.test(p) ? `0${p.slice(1)}` : p));
        const unidos = v.replace(/[.\s-]/g, '').toUpperCase();
        const todas = piezas.length === 1 && /^\d{16}$/.test(unidos) ? [unidos.slice(0, 8), unidos.slice(8)] : piezas;   // 2 DNI pegados por espacios
        if (todas.every(p => /^\d{8}$/.test(p))) {
          const t = todas.join(' / ');
          if (t !== v) poner(i, j, c, { stringValue: t }, t, todas.length > 1 ? 'Dos DNI: separados con " / "' : /O/.test(v.toUpperCase()) ? 'La letra O cambiada por cero' : 'DNI solo con dígitos');
        }
      }
      // 3. telefono: solo digitos (varios numeros separados con " / ")
      if (e === 'TELEF' && v !== undefined) {
        const piezas = v.split(/\s*[/,;]\s*|\s+Y\s+/i).map(p => p.replace(/[\s.-]/g, ''));
        if (piezas.every(d => /^9\d{8}$/.test(d))) { const t = piezas.join(' / '); if (t !== v) poner(i, j, c, { stringValue: t }, t, 'Teléfono solo con dígitos'); }
      }
      // 4. codigo de puesto LETRA-NUMERO
      if (esCodigoPuesto(j) && v !== undefined) {
        const cod = codigoPuesto(v);
        if (cod && cod !== v) poner(i, j, c, { stringValue: cod }, cod, 'Código de puesto LETRA-NÚMERO');
      }
      // 5. si / no / ok en mayusculas y sin tilde
      if ((SI_NO.test(e) || PAGOS_OK.test(e)) && v !== undefined) {
        const n = normEnc(v);
        if (['SI', 'NO', 'OK', 'NO FIRMO'].includes(n) && n !== v) poner(i, j, c, { stringValue: n }, n, `Escrito como ${n}`);
      }
      // 6. mayusculas en nombres, direccion, ciudad...
      if (MAYUS.test(e) && v !== undefined && v !== v.toUpperCase()) poner(i, j, c, { stringValue: v.toUpperCase() }, v.toUpperCase(), 'En MAYÚSCULAS');
      // 7. monto escrito como texto -> numero
      if (MONTOS.test(e) && v !== undefined && /^[\s$]*\d{1,3}(,\d{3})*(\.\d+)?\s*$|^[\s$]*\d+(\.\d+)?\s*$/.test(v)) {
        const n = Number(v.replace(/[$,\s]/g, ''));
        poner(i, j, c, { numberValue: n }, String(n), 'Monto como número');
      }
      // 8. fecha escrita como texto -> fecha (la columna FECHA de socios va mes/dia/año, decision 8)
      if (FECHAS.test(e) && v !== undefined) {
        const fs = leerFechas(v, hoja === 'SOCIOS' && e === 'FECHA');
        const limpio = /^\s*\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*\d{2,4}\s*$|^\s*\d{4}-\d{1,2}-\d{1,2}\s*$/.test(v);
        const a = fs.length ? +fs[0].slice(0, 4) : 0;
        const [min, max] = /NACIMIENTO/.test(e) ? [1900, 2010] : /CADUCIDAD/.test(e) ? [2000, 2100] : [2020, 2040];
        if (fs.length === 1 && limpio && a >= min && a <= max) poner(i, j, c, { numberValue: serie(fs[0]), fecha: fs[0] }, fs[0].split('-').reverse().join('/'), 'Fecha como fecha (no texto)');
      }
      // catalogos: juntar formas
      const fv = textoDe(i, j) ?? c.formattedValue;
      if (CATALOGOS.test(e) && fv?.trim()) {
        const k = normEnc(fv).replace(/[.\-–]/g, ' ').replace(/\s+/g, ' ').trim();
        const m = catalogo.get(j) ?? new Map(); const formas = m.get(k) ?? new Map<string, number[]>();
        formas.set(fv, [...(formas.get(fv) ?? []), i]); m.set(k, formas); catalogo.set(j, m);
      }
    });
  }
  // 9. mismo valor escrito distinto: la forma mas usada (si empata, la que esta en mayusculas y con tilde)
  for (const [j, m] of catalogo) for (const [, formas] of m) {
    if (formas.size < 2) continue;
    const ganadora = [...formas.entries()].sort((a, b) => b[1].length - a[1].length || Number(!/[\-–.,;]\s*$/.test(b[0])) - Number(!/[\-–.,;]\s*$/.test(a[0])) || Number(b[0] === b[0].toUpperCase()) - Number(a[0] === a[0].toUpperCase()) || a[0].length - b[0].length)[0][0];
    for (const [forma, filas] of formas) if (forma !== ganadora) for (const i of filas) poner(i, j, grilla[i][j], { stringValue: ganadora }, ganadora, `Unificado como "${ganadora}"`);
  }
  return cambios;
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fechaHoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).replace(' ', '_').replace(':', 'h');
mkdirSync('reports', { recursive: true });
let cuerpo = '';
for (const hoja of ['SOCIOS', 'COMPRADORES'] as const) {
  const { libro, sheetId, grilla } = await leer(hoja);
  const cambios = proponer(hoja, sheetId, grilla);
  const porMotivo = new Map<string, number>();
  for (const c of cambios) { const m = c.motivo.replace(/"[^"]*"/, '"…"'); porMotivo.set(m, (porMotivo.get(m) ?? 0) + 1); }
  console.log(`${hoja}: ${cambios.length} celdas a corregir`);

  if (aplicar && cambios.length) {
    // respaldo: valor original de cada celda que se cambia (reports/ esta fuera de git)
    writeFileSync(`reports/respaldo-correcciones-${hoja.toLowerCase()}-${fechaHoy}.json`, JSON.stringify({ libro, sheetId, celdas: cambios.map(c => ({ fila: c.fila, col: c.col, original: c.original })) }));
    // volver a leer: si una celda cambio desde la propuesta, no se toca
    const ahora = (await leer(hoja)).grilla;
    const seguros = cambios.filter(c => JSON.stringify(ahora[c.fila - 1]?.[c.col]?.userEnteredValue) === JSON.stringify(c.original));
    const requests = seguros.map(c => ({
      updateCells: {
        range: { sheetId: c.sheetId, startRowIndex: c.fila - 1, endRowIndex: c.fila, startColumnIndex: c.col, endColumnIndex: c.col + 1 },
        rows: [{ values: [{ userEnteredValue: 'stringValue' in c.nuevo ? { stringValue: c.nuevo.stringValue } : { numberValue: c.nuevo.numberValue },
          ...('fecha' in c.nuevo && c.nuevo.fecha ? { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' } } } : {}) }] }],
        fields: 'fecha' in c.nuevo && c.nuevo.fecha ? 'userEnteredValue,userEnteredFormat.numberFormat' : 'userEnteredValue',
      },
    }));
    for (let k = 0; k < requests.length; k += 200) await pedir(`https://sheets.googleapis.com/v4/spreadsheets/${IDS[hoja]}:batchUpdate`, { requests: requests.slice(k, k + 200) });
    console.log(`  escritas ${seguros.length}${seguros.length < cambios.length ? ` · ${cambios.length - seguros.length} no se tocaron porque cambiaron mientras tanto` : ''}`);
  }

  cuerpo += `<section><h2>${hoja === 'SOCIOS' ? 'Socios A, B y C' : 'Compradores'} <small>${esc(libro)}</small></h2>
  <p><b>${cambios.length}</b> celdas a corregir.</p>
  <table class="res"><tr><th>Corrección</th><th>Celdas</th></tr>${[...porMotivo].sort((a, b) => b[1] - a[1]).map(([m, n]) => `<tr><td>${esc(m)}</td><td>${n}</td></tr>`).join('')}</table>
  <table><tr><th>Fila</th><th>N°</th><th>Columna</th><th>Antes</th><th>Después</th><th>Corrección</th></tr>
  ${cambios.sort((a, b) => a.fila - b.fila || a.col - b.col).map(c => `<tr><td>${c.fila}</td><td>${esc(c.orden)}</td><td>${esc(c.columna)}</td><td class="v">${esc(c.antes)}</td><td class="v">${esc(c.despues)}</td><td>${esc(c.motivo)}</td></tr>`).join('')}</table></section>`;
}
const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Correcciones de formato</title><style>
@page{size:A4 landscape;margin:12mm}body{font-family:"Segoe UI",Arial,sans-serif;color:#1f2328;font-size:9.5pt;line-height:1.4}
h1{font-size:17pt;margin:0;color:#9a3412}h2{font-size:14pt;margin:22px 0 6px;padding:6px 10px;background:#fff1e8;border-left:5px solid #ee7326;break-before:page}
section:first-of-type h2{break-before:auto}h2 small{font-weight:400;color:#57606a;font-size:10pt}
table{border-collapse:collapse;width:100%;margin:6px 0 10px}th,td{border:1px solid #d0d7de;padding:3px 6px;text-align:left;vertical-align:top}th{background:#f6f8fa}
tr{break-inside:avoid}table.res{width:auto;min-width:40%}td.v{font-family:Consolas,monospace;font-size:9pt;word-break:break-all}
.nota{background:#eef6ff;border:1px solid #b6d4fe;border-radius:6px;padding:7px 10px}.ojo{background:#fff8e6;border:1px solid #f0d58c;border-radius:6px;padding:7px 10px}</style></head><body>
<h1>Correcciones de formato ${aplicar ? 'aplicadas' : 'propuestas'} · copias de prueba</h1>
<p>${esc(fechaHoy.replace('_', ' ').replace('h', ':'))} · ${aplicar ? 'Se escribieron en las dos copias. El valor anterior de cada celda quedó respaldado en reports/.' : 'Todavía no se escribió nada: es la lista para aprobar.'}</p>
<div class="nota">Solo correcciones mecánicas: espacios, letra O por cero en DNI, SI/NO/OK, códigos de puesto, mayúsculas, montos y fechas escritos como texto, y valores escritos de varias formas.
No se tocan fórmulas ni las hojas reales. Los datos personales salen enmascarados (A = letra, 9 = dígito; · = espacio, ↵ = salto de línea).</div>
<div class="ojo">Quedan para una persona (ver el informe de formato): años imposibles, DNI con 7 dígitos, nombres con dos personas, puestos que no existen o repetidos, filas vacías en medio de los datos y textos fuera de lista.</div>
${cuerpo}</body></html>`;
const salida = `reports/correcciones-copias${aplicar ? '-aplicadas' : ''}.html`;
writeFileSync(salida, html);
console.log(`Lista: ${salida}`);
