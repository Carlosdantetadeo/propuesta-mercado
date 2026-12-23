// Tabla de mercado 1028 (Excel que llega cada dia): lectura, conversion a .md y comparativo con
// la tabla anterior. SIN IA: todo son reglas fijas, las mismas de scripts/ocupacion-tablas-johana.py.
// Funciones puras (sin DOM); se prueban en tests/unit/tablas.test.ts.

export type Estado = 'vendido' | 'disponible' | 'separado' | 'bloqueado' | 'eliminado';
export type Fila = {
  numero: number;          // identifica al puesto: A-291 y V-291 son el mismo (hubo cambios de prefijo)
  codigo: string;          // 'A-240'
  original: string;        // como viene en la tabla: 'A- 240'
  m2: string;
  rubro: string;
  precio: number | null;
  estado: Estado;
  status: string;          // texto de la columna STATUS, sin espacios sobrantes
  nombres: string;
  apellidos: string;
  referencia: string;
};
export type Tabla = { filas: Fila[]; avisos: string[] };

const ESTADOS: Record<string, Estado> = {
  VENDIDO: 'vendido', BLOQUEADO: 'bloqueado', SEPARADO: 'separado', DISPONIBLE: 'disponible', '': 'disponible', ELIMINADO: 'eliminado',
};

const txt = (v: unknown) => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim();
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Para comparar nombres: mayusculas, sin tildes ni apostrofes, espacios simples. */
export const norm = (s: string) => sinTildes(txt(s).toUpperCase()).replace(/[´'`]/g, '');
const numero = (v: unknown) => {
  if (typeof v === 'number') return v;
  const n = Number(txt(v).replace(/[$,\s]/g, ''));
  return txt(v) && Number.isFinite(n) ? n : null;
};

/**
 * Filas de la hoja (arreglo de celdas, como lo entrega el lector de Excel o el .md) -> Tabla.
 * Busca la fila de encabezados (PUESTO ... STATUS) y lee solo filas con codigo de puesto valido.
 */
export function leerFilas(celdas: unknown[][]): Tabla {
  const filas: Fila[] = [], avisos: string[] = [];
  let col: Record<string, number> | null = null;
  const vistos = new Set<number>();
  for (const r of celdas) {
    const cab = r.map(c => norm(txt(c)));
    if (cab.includes('STATUS') && cab.some(c => c.startsWith('PUESTO'))) {
      const i = (k: string) => cab.findIndex(c => c === k || c.startsWith(k));
      col = { puesto: cab.findIndex(c => c.startsWith('PUESTO')), m2: i('M2'), rubro: i('RUBRO'), precio: i('PRECIO'),
        status: cab.indexOf('STATUS'), nombres: i('NOMBRES'), apellidos: i('APELLIDOS'), comprador: i('COMPRADOR'), referencia: i('REFERENCIA') };
      continue;
    }
    if (!col) continue;
    const original = txt(r[col.puesto]);
    const m = /^([A-Za-z]+)[\s-]+(\d+)$/.exec(original);
    if (!m) continue;
    const num = Number(m[2]);
    if (vistos.has(num)) { avisos.push(`El puesto ${m[1].toUpperCase()}-${num} está repetido: se usa la primera fila.`); continue; }
    vistos.add(num);
    const status = norm(txt(r[col.status]));
    if (!(status in ESTADOS)) avisos.push(`Estado desconocido "${status}" en ${m[1].toUpperCase()}-${num}: se cuenta disponible.`);
    const g = (k: string) => (col![k] >= 0 ? txt(r[col![k]]) : '');
    filas.push({
      numero: num, codigo: `${m[1].toUpperCase()}-${num}`, original, m2: g('m2'), rubro: g('rubro'),
      precio: col.precio >= 0 ? numero(r[col.precio]) : null, estado: ESTADOS[status] ?? 'disponible', status: txt(r[col.status]),
      nombres: g('nombres') || g('comprador'), apellidos: g('apellidos'), referencia: g('referencia'),
    });
  }
  if (!col) avisos.push('No se encontró la fila de encabezados (PUESTO DE MERCADO ... STATUS).');
  return { filas, avisos };
}

/** Texto de un .md con tabla (formato de la carpeta de Johana) -> celdas. */
export function celdasDeMd(md: string): string[][] {
  return md.split(/\r?\n/).filter(l => l.trim().startsWith('|'))
    .map(l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
}

const miles = (n: number | null) => (n == null ? '' : Math.round(n).toLocaleString('en-US'));

/** Tabla -> .md con el mismo formato de los archivos de la carpeta de Johana. corte = '22-12'. */
export function aMarkdown(t: Tabla, corte: string): string {
  const l = [
    '# TABLA MERCADO', '', `**PROMMASA / Mercado Mayorista Naranjal — actualizado al ${corte}**`, '',
    `Total de registros: ${t.filas.length}`, '',
    '| PUESTO DE MERCADO | M2 NETOS | RUBRO | PRECIO DE VENTA IGV INCLUIDO $ | STATUS | NOMBRES | APELLIDOS | REFERENCIA |',
    '|---|---:|---|---:|---|---|---|---|',
    ...t.filas.map(f => `| ${[f.original, f.m2, f.rubro, miles(f.precio), f.status, f.nombres, f.apellidos, f.referencia].map(c => c.replace(/\|/g, '/')).join(' | ')} |`),
  ];
  return l.join('\n') + '\n';
}

// ------------------------------------------------------------------ conteos
export type Conteo = { total: number; vendidos: number; disponibles: number; separados: number; bloqueados: number; eliminados: number };
export function contar(t: Tabla): Conteo {
  const c: Conteo = { total: 0, vendidos: 0, disponibles: 0, separados: 0, bloqueados: 0, eliminados: 0 };
  for (const f of t.filas) {
    if (f.estado === 'vendido') c.vendidos++; else if (f.estado === 'disponible') c.disponibles++;
    else if (f.estado === 'separado') c.separados++; else if (f.estado === 'bloqueado') c.bloqueados++; else c.eliminados++;
  }
  c.total = t.filas.length - c.eliminados;
  return c;
}

// ------------------------------------------------------------------ titulares
export const titular = (f: Pick<Fila, 'nombres' | 'apellidos'>) => txt(`${f.nombres} ${f.apellidos}`);

/** Parecido entre dos textos (0 a 1), como difflib: 2 * coincidencias / largo total. */
function parecido(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  const m: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    m[i][j] = a[i - 1] === b[j - 1] ? m[i - 1][j - 1] + 1 : Math.max(m[i - 1][j], m[i][j - 1]);
  return (2 * m[a.length][b.length]) / (a.length + b.length);
}

/**
 * Mismo titular con el nombre corregido o completado (no es cambio de persona):
 * igual, uno contiene al otro, comparten un nombre de pila, mismos apellidos con nombre parecido
 * (EDWAR -> EDUAR NELSON), o textos casi iguales. YURI -> ELVIS FLORES MENDOZA SI es cambio.
 */
export function esCorreccion(a: Pick<Fila, 'nombres' | 'apellidos'>, b: Pick<Fila, 'nombres' | 'apellidos'>): boolean {
  const na = norm(titular(a)), nb = norm(titular(b));
  if (na === nb || !na || !nb || na.includes(nb) || nb.includes(na)) return true;
  const ta = norm(a.nombres).split(' ').filter(Boolean), tb = norm(b.nombres).split(' ').filter(Boolean);
  if (ta.some(x => tb.includes(x))) return true;
  if (norm(a.apellidos) && norm(a.apellidos) === norm(b.apellidos) && ta[0] && tb[0] && parecido(ta[0], tb[0]) >= 0.7) return true;
  return parecido(na, nb) >= 0.9;
}

// ------------------------------------------------------------------ comparativo
export type Mov = { codigo: string; rubro: string; titular: string };
export type CambioTitular = { codigo: string; rubro: string; antes: string; despues: string; correccion: boolean };
export type CambioDato = { codigo: string; campo: 'rubro' | 'precio' | 'm2'; antes: string; despues: string };
export type Comparativo = {
  antes: Conteo; despues: Conteo;
  a_ocupado: Mov[];               // pasan a vendido
  a_disponible: Mov[];            // dejan de estar vendidos (titular anterior)
  titular: CambioTitular[];       // siguen vendidos con otro nombre
  bloqueados: Mov[]; desbloqueados: Mov[]; separados: Mov[];
  eliminados: Mov[]; restaurados: Mov[];
  datos: CambioDato[];            // rubro, precio o m2
  nuevos: Mov[]; faltan: Mov[];   // puestos que aparecen o desaparecen de la tabla
  vendidos_sin_titular: string[];
  cod_bloqueados: string[]; cod_eliminados: string[];   // todos los de la tabla nueva (para el texto del informe)
  /** misma persona que libera unos puestos y toma otros en el mismo corte (posible cambio de ubicacion) */
  reubicados: { titular: string; toma: string[]; libera: string[] }[];
};

const mov = (f: Fila, tit = titular(f)): Mov => ({ codigo: f.codigo, rubro: f.rubro, titular: tit });

export function comparar(anterior: Tabla, nueva: Tabla): Comparativo {
  const ant = new Map(anterior.filas.map(f => [f.numero, f]));
  const nue = new Map(nueva.filas.map(f => [f.numero, f]));
  const c: Comparativo = {
    antes: contar(anterior), despues: contar(nueva), a_ocupado: [], a_disponible: [], titular: [], bloqueados: [], desbloqueados: [],
    separados: [], eliminados: [], restaurados: [], datos: [], nuevos: [], faltan: [], vendidos_sin_titular: [], reubicados: [],
    cod_bloqueados: nueva.filas.filter(f => f.estado === 'bloqueado').map(f => f.codigo),
    cod_eliminados: nueva.filas.filter(f => f.estado === 'eliminado').map(f => f.codigo),
  };
  for (const f of nueva.filas) {
    if (f.estado === 'vendido' && !titular(f)) c.vendidos_sin_titular.push(f.codigo);
    const a = ant.get(f.numero);
    if (!a) { c.nuevos.push(mov(f)); continue; }
    if (a.estado !== f.estado) {
      if (f.estado === 'eliminado') c.eliminados.push(mov(a));
      else if (a.estado === 'eliminado') c.restaurados.push(mov(f));
      else if (f.estado === 'bloqueado') c.bloqueados.push(mov(f));
      else if (a.estado === 'bloqueado') c.desbloqueados.push(mov(f));
      else if (f.estado === 'vendido') c.a_ocupado.push(mov(f));
      else if (a.estado === 'vendido') c.a_disponible.push(mov(a));
      else if (f.estado === 'separado') c.separados.push(mov(f));
    } else if (f.estado === 'vendido' && norm(titular(a)) !== norm(titular(f))) {
      c.titular.push({ codigo: f.codigo, rubro: f.rubro, antes: titular(a), despues: titular(f), correccion: esCorreccion(a, f) });
    }
    if (f.estado !== 'eliminado' && a.estado !== 'eliminado') {
      if (norm(a.rubro) !== norm(f.rubro)) c.datos.push({ codigo: f.codigo, campo: 'rubro', antes: a.rubro, despues: f.rubro });
      if ((a.precio ?? null) !== (f.precio ?? null)) c.datos.push({ codigo: f.codigo, campo: 'precio', antes: miles(a.precio), despues: miles(f.precio) });
      if (txt(a.m2) !== txt(f.m2)) c.datos.push({ codigo: f.codigo, campo: 'm2', antes: a.m2, despues: f.m2 });
    }
  }
  for (const a of anterior.filas) if (!nue.has(a.numero)) c.faltan.push(mov(a));
  // misma persona toma y libera en el mismo corte (comparando nombres normalizados o corregidos)
  for (const t of c.a_ocupado) {
    const libera = c.a_disponible.filter(d => d.titular && t.titular && esCorreccion(split(d.titular), split(t.titular)) && norm(d.titular).split(' ').slice(-1)[0] === norm(t.titular).split(' ').slice(-1)[0]);
    if (!libera.length) continue;
    const ya = c.reubicados.find(r => norm(r.titular) === norm(t.titular));
    if (ya) { ya.toma.push(t.codigo); continue; }
    c.reubicados.push({ titular: t.titular, toma: [t.codigo], libera: libera.map(d => d.codigo) });
  }
  return c;
}
/** 'JUAN PEREZ' sin columnas separadas: todo como nombres (sirve para esCorreccion). */
const split = (s: string) => ({ nombres: s, apellidos: '' });

/** Cambios para el historial del tablero (ocupacion_tabla_cambios): solo puesto y tipo, sin nombres. */
export function cambiosHistorial(c: Comparativo): { codigo: string; tipo: string }[] {
  return [
    ...c.a_ocupado.map(m => ({ codigo: m.codigo, tipo: 'vendido' })), ...c.a_disponible.map(m => ({ codigo: m.codigo, tipo: 'liberado' })),
    ...c.titular.filter(t => !t.correccion).map(t => ({ codigo: t.codigo, tipo: 'cambio_titular' })),
    ...c.bloqueados.map(m => ({ codigo: m.codigo, tipo: 'bloqueado' })), ...c.desbloqueados.map(m => ({ codigo: m.codigo, tipo: 'desbloqueado' })),
    ...c.separados.map(m => ({ codigo: m.codigo, tipo: 'separado' })),
    ...c.eliminados.map(m => ({ codigo: m.codigo, tipo: 'eliminado' })), ...c.restaurados.map(m => ({ codigo: m.codigo, tipo: 'restaurado' })),
  ];
}

/** Fecha del corte desde el nombre del archivo: '... ACTUALIZADO AL 22-12.xlsx' -> '22-12'. */
export function corteDeNombre(nombre: string): string | null {
  const m = /(?<!\d)(\d{1,2})[-_.](1[0-2]|0?[1-9])(?!\d)/.exec(nombre);
  return m ? `${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}

// ------------------------------------------------------------------ puestos por liberar en el plano
export type PorLiberar = { codigo: string; codigo_plano: string; rubro: string; estado_plano: string; titular_anterior: string };
/**
 * Puestos que la tabla nueva da como DISPONIBLES pero el plano (app) todavia tiene vendidos o separados:
 * son los que hay que liberar a mano en el panel de Puestos. Se comparan por numero (A-291 = V-291).
 * El titular anterior sale de la tabla de comparacion (`base`), si se dio.
 */
export function porLiberar(nueva: Tabla, plano: { codigo: string; estado: string }[], base?: Tabla): PorLiberar[] {
  const nro = (c: string) => Number(/(\d+)\s*$/.exec(c)?.[1] ?? NaN);
  const p = new Map(plano.map(x => [nro(x.codigo), x]));
  const ant = new Map((base?.filas ?? []).map(f => [f.numero, f]));
  return nueva.filas
    .filter(f => f.estado === 'disponible')
    .flatMap(f => {
      const x = p.get(f.numero);
      if (!x || (x.estado !== 'vendido' && x.estado !== 'separado')) return [];
      const a = ant.get(f.numero);
      return [{ codigo: f.codigo, codigo_plano: x.codigo, rubro: f.rubro, estado_plano: x.estado, titular_anterior: a ? titular(a) : '' }];
    });
}
