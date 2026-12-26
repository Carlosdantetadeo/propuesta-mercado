// Lectura de las hojas con la API de Google Sheets (solo lectura, alcance spreadsheets.readonly).
// La cuenta de servicio se autentica con el archivo de GOOGLE_APPLICATION_CREDENTIALS (fuera de git).
// Devuelve las filas en la misma forma que read-excel-file (numeros, textos, Date en UTC para celdas con
// formato de fecha, null si esta vacia), asi leerHoja() no cambia.

type Celda = { effectiveValue?: { numberValue?: number; stringValue?: string; boolValue?: boolean }; effectiveFormat?: { numberFormat?: { type?: string } } };
export type Grilla = { rowData?: { values?: Celda[] }[] }[];

const DIA_MS = 86_400_000;
/** Numero de serie de Sheets/Excel (dias desde 1899-12-30) a fecha UTC, como hace read-excel-file. */
export const desdeSerie = (serie: number) => new Date(Math.round((serie - 25569) * DIA_MS));

export function filasDesdeGrilla(grilla: Grilla): unknown[][] {
  const filas = grilla.flatMap(g => g.rowData ?? []).map(f => (f.values ?? []).map(c => {
    const v = c.effectiveValue;
    if (!v) return null;
    if (v.numberValue !== undefined) {
      const tipo = c.effectiveFormat?.numberFormat?.type;
      return tipo === 'DATE' || tipo === 'DATE_TIME' ? desdeSerie(v.numberValue) : v.numberValue;
    }
    if (v.stringValue !== undefined) return v.stringValue;
    if (v.boolValue !== undefined) return v.boolValue;
    return null;
  }));
  while (filas.length && filas[filas.length - 1].every(x => x === null || x === '')) filas.pop();
  const ancho = Math.max(0, ...filas.map(f => f.length));
  return filas.map(f => [...f, ...Array(ancho - f.length).fill(null)]);
}

const API = 'https://sheets.googleapis.com/v4/spreadsheets';

async function pedir(url: string, token: string): Promise<any> {
  for (let intento = 1; ; intento++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) return r.json();
    if (r.status === 403 || r.status === 404) throw new Error(`La cuenta de servicio no puede leer la hoja (HTTP ${r.status}): compártela con ella como Lector y activa la API de Google Sheets.`);
    if (intento >= 3 || (r.status < 500 && r.status !== 429)) throw new Error(`No se pudo leer la hoja (HTTP ${r.status})`);
    await new Promise(ok => setTimeout(ok, 2000 * 2 ** intento));
  }
}

/** Titulos de las pestañas y, para la elegida, sus filas. `elegir` recibe los titulos y devuelve uno (o undefined). */
export async function leerPestana(id: string, token: string, elegir: (titulos: string[]) => string | undefined): Promise<{ titulo?: string; filas: unknown[][] }> {
  const meta = await pedir(`${API}/${encodeURIComponent(id)}?fields=sheets.properties.title`, token);
  const titulo = elegir((meta.sheets ?? []).map((s: any) => s.properties.title as string));
  if (!titulo) return { filas: [] };
  const rango = `'${titulo.replace(/'/g, "''")}'`;
  const campos = 'sheets(data(rowData(values(effectiveValue,effectiveFormat/numberFormat/type))))';
  const r = await pedir(`${API}/${encodeURIComponent(id)}?includeGridData=true&ranges=${encodeURIComponent(rango)}&fields=${encodeURIComponent(campos)}`, token);
  return { titulo, filas: filasDesdeGrilla(r.sheets?.[0]?.data ?? []) };
}
