// Agente de datos, Fase 2: carga desde las hojas de Drive EN MODO PRUEBA.
// Lee las dos hojas, aplica las reglas de docs/MAPEO.md, compara con la matriz y escribe un informe
// en reports/ (fuera de git). NO escribe nada en Supabase ni en las hojas: la base se consulta en una
// transaccion de solo lectura.
//
// Uso:
//   npx tsx scripts/carga-prueba.ts --socios <socios.xlsx> --compradores <compradores.xlsx>
//   npx tsx scripts/carga-prueba.ts            (descarga las hojas con GOOGLE_SHEET_ID y GOOGLE_SHEET_COMPRADORES_ID)
// Variables (.env, nunca en git):
//   GOOGLE_SHEET_ID, GOOGLE_SHEET_COMPRADORES_ID   ids de las hojas
//   INGESTION_DATABASE_URL                         conexion con el rol carga_hoja (opcional: sin ella no se compara)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import readXlsxFile from 'read-excel-file/node';
import postgres from 'postgres';
import { leerHoja, normEnc, PESTANA, type Hoja, type Lectura } from '../src/lib/carga/hoja';
import { comparar, SQL_MATRIZ, type Actual } from '../src/lib/carga/comparar';
import { informe } from '../src/lib/carga/informe';

if (existsSync('.env')) process.loadEnvFile('.env');
const arg = (nombre: string) => { const i = process.argv.indexOf(`--${nombre}`); return i > 0 ? process.argv[i + 1] : undefined; };
const ID: Record<Hoja, string | undefined> = { SOCIOS: process.env.GOOGLE_SHEET_ID, COMPRADORES: process.env.GOOGLE_SHEET_COMPRADORES_ID };
const ARCHIVO: Record<Hoja, string | undefined> = { SOCIOS: arg('socios'), COMPRADORES: arg('compradores') };

async function libro(hoja: Hoja): Promise<Buffer> {
  const archivo = ARCHIVO[hoja];
  if (archivo) return readFileSync(archivo);
  const id = ID[hoja];
  if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new Error(`Falta --${hoja.toLowerCase()} o un id válido en ${hoja === 'SOCIOS' ? 'GOOGLE_SHEET_ID' : 'GOOGLE_SHEET_COMPRADORES_ID'}`);
  // Solo lectura: exportacion de la hoja compartida por enlace. (La cuenta de servicio llega en la Fase 3.)
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`);
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('spreadsheetml')) throw new Error(`No se pudo descargar la hoja ${hoja} (HTTP ${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}

const hashear = (t: string) => createHash('sha256').update(t).digest('hex');
const lecturas: Lectura[] = [];
for (const hoja of ['SOCIOS', 'COMPRADORES'] as const) {
  const pestanas = await readXlsxFile(await libro(hoja));
  const pestana = pestanas.find(p => normEnc(p.sheet) === PESTANA[hoja]);
  lecturas.push(pestana
    ? leerHoja(hoja, pestana.data as unknown[][], hashear)
    : { hoja, fichas: [], problemas: [], leidas: 0, error: `No existe la pestaña "${PESTANA[hoja]}" (¿se renombró?)` });
}

let actuales: Actual[] = [], puestos = new Set<string>(), conBase = false;
const url = process.env.INGESTION_DATABASE_URL;
if (url) {
  const sql = postgres(url, { max: 1, prepare: false, idle_timeout: 5 });
  try {
    const [fila] = await sql.begin('read only', tx => tx.unsafe(SQL_MATRIZ));
    actuales = fila.socios as Actual[];
    puestos = new Set(fila.puestos as string[]);
    conBase = true;
  } finally { await sql.end(); }
}

const resultados = comparar(lecturas, actuales, conBase ? puestos : new Set(lecturas.flatMap(l => l.fichas.flatMap(f => f.locales.map(x => x.puesto_codigo)))));
const fecha = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).replace(' ', '_').replace(':', 'h');
mkdirSync('reports', { recursive: true });
const salida = `reports/carga-prueba-${fecha}.md`;
writeFileSync(salida, informe(lecturas, resultados, { fecha: fecha.replace('_', ' ').replace('h', ':'), conBase }));
const cuenta = (e: string) => resultados.filter(r => r.estado === e).length;
console.log(`Informe: ${salida}`);
console.log(`Nuevas ${cuenta('NUEVA')} · modificadas ${cuenta('MODIFICADA')} · sin cambios ${cuenta('SIN_CAMBIOS')} · revisión ${cuenta('REVISION')} · no están en la hoja ${cuenta('NO_ESTA_EN_HOJA')}${conBase ? '' : ' (sin comparar con la base)'}`);
for (const l of lecturas) if (l.error) { console.error(`${l.hoja}: ${l.error}`); process.exitCode = 1; }
