// Respaldo del .md de cada tabla de mercado en la carpeta de trabajo de Johana (OneDrive), dentro del mes:
//   <carpeta elegida>/DICIEMBRE/TABLA_DE_MERCADO_1028_actualizado_28-12.md
// La página no puede escribir en el disco por su cuenta: Chrome/Edge piden UNA vez elegir la carpeta
// ("trabajo JOHANA mejorado") y la recuerdan (IndexedDB). En otros navegadores el .md se descarga.

export const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SETIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

/** Carpeta del mes y nombre del archivo para la fecha de corte (AAAA-MM-DD). */
export function rutaRespaldo(fechaISO: string): { mes: string; archivo: string } {
  const [, m, d] = fechaISO.split('-');
  return { mes: MESES[Number(m) - 1], archivo: `TABLA_DE_MERCADO_1028_actualizado_${d}-${m}.md` };
}

/** true si el nombre es el de una carpeta de mes (se eligió la carpeta equivocada). */
export const esCarpetaDeMes = (nombre: string) => MESES.includes(nombre.trim().toUpperCase()) || nombre.trim().toUpperCase() === 'SEPTIEMBRE';

export const respaldoSoportado = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

// ------------------------------------------------------------------ carpeta recordada (IndexedDB)
const DB = 'promasa-respaldo', STORE = 'carpetas', CLAVE = 'tablas';
function idb<T>(modo: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((ok, mal) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => mal(req.error);
    req.onsuccess = () => {
      const r = op(req.result.transaction(STORE, modo).objectStore(STORE));
      r.onsuccess = () => ok(r.result as T); r.onerror = () => mal(r.error);
    };
  });
}
export const carpetaGuardada = () => idb<any>('readonly', s => s.get(CLAVE)).catch(() => undefined);
const recordarCarpeta = (h: any) => idb('readwrite', s => s.put(h, CLAVE));

/** Pide elegir la carpeta (necesita un clic del usuario). Rechaza si se elige una carpeta de mes. */
export async function elegirCarpeta(): Promise<any> {
  const h = await (window as any).showDirectoryPicker({ id: 'respaldo-tablas', mode: 'readwrite' });
  if (esCarpetaDeMes(h.name)) throw new Error(`Elegiste la carpeta del mes (${h.name}). Elige la carpeta de arriba, "trabajo JOHANA mejorado": el mes se crea solo.`);
  await recordarCarpeta(h);
  return h;
}

/** Carpeta lista para escribir: la recordada (pidiendo permiso si hace falta) o una nueva. Llamar dentro de un clic. */
async function carpetaConPermiso(): Promise<any> {
  const h = await carpetaGuardada();
  if (h) {
    const opt = { mode: 'readwrite' };
    if ((await h.queryPermission(opt)) === 'granted' || (await h.requestPermission(opt)) === 'granted') return h;
  }
  return elegirCarpeta();
}

export type Respaldo = { ruta: string } | { descargado: string };

/** Escribe el .md en <carpeta>/<MES>/<archivo>. Sin soporte del navegador, lo descarga. */
export async function guardarRespaldo(md: string, fechaISO: string): Promise<Respaldo> {
  const { mes, archivo } = rutaRespaldo(fechaISO);
  if (!respaldoSoportado()) { descargar(md, archivo); return { descargado: archivo }; }
  const raiz = await carpetaConPermiso();
  const dir = await raiz.getDirectoryHandle(mes, { create: true });
  const f = await dir.getFileHandle(archivo, { create: true });
  const w = await f.createWritable();
  await w.write(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
  await w.close();
  return { ruta: `${raiz.name}/${mes}/${archivo}` };
}

export function descargar(md: string, archivo: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
  a.download = archivo; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
