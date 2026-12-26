// Partes comunes de los comandos de carga (prueba, real y reversa). Las hojas se leen SOLO para leer:
// nunca se escriben. Variables en .env (fuera de git): GOOGLE_SHEET_ID, GOOGLE_SHEET_COMPRADORES_ID,
// GOOGLE_APPLICATION_CREDENTIALS (archivo de la cuenta de servicio, compartida como Lector),
// INGESTION_DATABASE_URL (rol carga_hoja). Con --copia se leen las copias de prueba (GOOGLE_SHEET_PRUEBA_ID y GOOGLE_SHEET_PRUEBA_COMPRADORES_ID).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import readXlsxFile from 'read-excel-file/node';
import { GoogleAuth } from 'google-auth-library';
import { leerPestana } from '../src/lib/carga/sheets';
import postgres from 'postgres';
import { leerHoja, normEnc, PESTANA, type Hoja, type Lectura } from '../src/lib/carga/hoja';
import { SQL_MATRIZ, type Actual } from '../src/lib/carga/comparar';
import type { Db } from '../src/lib/carga/escribir';

if (existsSync('.env')) process.loadEnvFile('.env');
export const arg = (nombre: string) => { const i = process.argv.indexOf(`--${nombre}`); return i > 0 ? process.argv[i + 1] : undefined; };
export const tiene = (nombre: string) => process.argv.includes(`--${nombre}`);

const copia = process.argv.includes('--copia');
const ID: Record<Hoja, string | undefined> = copia
  ? { SOCIOS: process.env.GOOGLE_SHEET_PRUEBA_ID, COMPRADORES: process.env.GOOGLE_SHEET_PRUEBA_COMPRADORES_ID }
  : { SOCIOS: process.env.GOOGLE_SHEET_ID, COMPRADORES: process.env.GOOGLE_SHEET_COMPRADORES_ID };
const nombreVar = (hoja: Hoja) => (copia ? (hoja === 'SOCIOS' ? 'GOOGLE_SHEET_PRUEBA_ID' : 'GOOGLE_SHEET_PRUEBA_COMPRADORES_ID') : hoja === 'SOCIOS' ? 'GOOGLE_SHEET_ID' : 'GOOGLE_SHEET_COMPRADORES_ID');
export const usaCopia = copia;

/** Token de la cuenta de servicio (solo lectura). El archivo lo lee la libreria; nunca se muestra. */
let token: Promise<string> | null = null;
function tokenGoogle() {
  token ??= new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] }).getAccessToken()
    .then(t => { if (!t) throw new Error('La cuenta de servicio no devolvió un token.'); return t; });
  return token;
}

async function libro(hoja: Hoja): Promise<Buffer> {
  const archivo = arg(hoja.toLowerCase());
  if (archivo) return readFileSync(archivo);
  const id = ID[hoja];
  if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new Error(`Falta --${hoja.toLowerCase()} o un id válido en ${nombreVar(hoja)}`);
  // Exportacion de solo lectura. Reintenta con espera creciente ante fallas temporales.
  for (let intento = 1; ; intento++) {
    try {
      const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`);
      if (r.ok && (r.headers.get('content-type') ?? '').includes('spreadsheetml')) return Buffer.from(await r.arrayBuffer());
      if (intento >= 3 || (r.status < 500 && r.status !== 429)) throw new Error(`No se pudo descargar la hoja ${hoja} (HTTP ${r.status})`);
    } catch (e) { if (intento >= 3) throw e; }
    await new Promise(ok => setTimeout(ok, 2000 * 2 ** intento));
  }
}

/** Filas de la pestaña de cada hoja: con la API de Google Sheets si hay cuenta de servicio; si no, la
 *  exportacion por enlace publico (solo mientras la hoja siga compartida asi); o un archivo con --socios / --compradores. */
async function filas(hoja: Hoja): Promise<unknown[][] | null> {
  const elegir = (titulos: string[]) => titulos.find(t => normEnc(t) === PESTANA[hoja]);
  if (!arg(hoja.toLowerCase()) && process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const id = ID[hoja];
    if (!id || !/^[A-Za-z0-9_-]{20,}$/.test(id)) throw new Error(`Falta un id válido en ${nombreVar(hoja)}`);
    const r = await leerPestana(id, await tokenGoogle(), elegir);
    return r.titulo ? r.filas : null;
  }
  const libros = await readXlsxFile(await libro(hoja));
  return (libros.find(p => elegir([p.sheet])) as { data: unknown[][] } | undefined)?.data ?? null;
}

export async function leerHojas(): Promise<Lectura[]> {
  const hashear = (t: string) => createHash('sha256').update(t).digest('hex');
  const lecturas: Lectura[] = [];
  for (const hoja of ['SOCIOS', 'COMPRADORES'] as const) {
    const data = await filas(hoja);
    lecturas.push(data ? leerHoja(hoja, data, hashear)
      : { hoja, fichas: [], problemas: [], leidas: 0, error: `No existe la pestaña "${PESTANA[hoja]}" (¿se renombró?)` });
  }
  return lecturas;
}

/** Como lee las hojas esta ejecucion (para el informe). */
export const origenHojas = () => (process.env.GOOGLE_APPLICATION_CREDENTIALS ? 'API de Google Sheets (cuenta de servicio, solo lectura)' : 'exportación por enlace público') + (copia ? ' · COPIA DE PRUEBA' : '');

export function conectar() {
  const url = process.env.INGESTION_DATABASE_URL;
  if (!url) return null;
  const sql = postgres(url, { max: 1, prepare: false, idle_timeout: 5 });
  const db: Db = {
    q: async (texto, params = []) => [...await sql.unsafe(texto, params as never[])],
    transaccion: fn => sql.begin(tx => fn({ q: async (texto, params = []) => [...await tx.unsafe(texto, params as never[])] })) as never,
  };
  return { db, cerrar: () => sql.end(), matriz: async () => {
    const [fila] = await sql.begin('read only', tx => tx.unsafe(SQL_MATRIZ));
    return { actuales: fila.socios as Actual[], puestos: new Set(fila.puestos as string[]), copia: fila };
  } };
}

export const ahoraLima = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })
  .format(new Date()).replace(' ', '_').replace(':', 'h');
