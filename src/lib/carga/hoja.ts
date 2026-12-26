// Agente de datos, Modulo A: lee las hojas de Drive (socios A/B/C y compradores) y las convierte en
// fichas de la matriz con las reglas fijas de docs/MAPEO.md. Sin IA y sin adivinar: lo que no se
// puede leer con seguridad queda como problema (bloquea la ficha o es un aviso).
// Funciones puras: reciben las filas de la hoja (unknown[][]) y no tocan la base.

export type Hoja = 'SOCIOS' | 'COMPRADORES';

export type Problema = {
  hoja: Hoja;
  n_orden: number | null;
  fila: number;              // fila de la hoja (1 = primera), para ubicarla a mano
  columna: string;
  valor: string | null;
  motivo: string;
  /** true: la ficha no se carga. false: se carga lo demas y esto queda para revisar. */
  bloquea: boolean;
  gravedad: 'REVISION' | 'AVISO';
};

export type DatosSocio = {
  n_orden: number;
  tipo_socio: 'A' | 'B' | 'C' | 'COMPRADOR' | null;
  item: string | null;
  nombre: string;
  dni: string | null;
  copia_dni: boolean;
  fecha_nacimiento: string | null;
  dni_caducidad: string | null;
  dni_no_caduca: boolean;
  telefono: string | null;
  direccion: string | null;
  estado_civil: string | null;
  ciudad: string | null;
  distrito: string | null;
  mercado_actual: string | null;
  rubro: string | null;
  fecha_registro: string | null;
  tipo_comprador: 'COMERCIANTE' | 'INVERSOR';
  descuento: number;
  pago_anticipado: number;
  contrato_10: number;
  pago_3_meses: number;
  fecha_pago_3_meses: string | null;
  n_cuotas: number | null;
  inicio_cuotas: string | null;
  separacion_monto: number | null;
  observaciones: string | null;
};
/** Segunda persona de la celda: solo se escribe si la hoja la trae (si no, queda como este en la matriz). */
export type SegundaPersona = { rol: 'CONYUGE' | 'SEGUNDO_TITULAR'; nombre: string; dni: string | null };
export type DatosFirmas = {
  anexo_enviado: boolean;
  anexo_firmado: boolean;
  programado: boolean;
  cita_contrato: string | null;   // ISO con zona de Lima
  cita_nota: string | null;
  contrato_firmado: boolean;
  letras_pendientes: string | null;
};
export type Local = { orden: number; puesto_codigo: string; precio: number };
export type Pago = { concepto: 'FIRMA' | 'SEGUNDO'; monto: number; fecha: string; nota: string };

export type Ficha = {
  hoja: Hoja;
  fila: number;
  socio: DatosSocio;
  segunda: SegundaPersona | null;
  firmas: DatosFirmas;
  locales: Local[];
  pagos: Pago[];
  bloqueada: boolean;
  hash: string;
};

export type Lectura = { hoja: Hoja; fichas: Ficha[]; problemas: Problema[]; leidas: number; error: string | null };

/** Equivalencias aprobadas (ingestion.value_aliases): catalogo -> TEXTO -> valor. */
export type Alias = Record<string, Record<string, string>>;
export const ALIAS_APROBADOS: Alias = {
  tipo_comprador: { INVERSIONISTA: 'INVERSOR' },
  ciudad: { 'LIMA - LIMA': 'LIMA' },
};

export const PESTANA: Record<Hoja, string> = { SOCIOS: 'SOCIOS Y COMPRADORES A, B Y C', COMPRADORES: 'COMPRADORES' };
const ESTADOS_CIVILES = ['SOLTERO', 'SOLTERA', 'CASADO', 'CASADA', 'CONVIVIENTE', 'DIVORCIADO', 'DIVORCIADA', 'VIUDO', 'VIUDA'];

// ------------------------------------------------------------------ encabezados
/** Mayusculas, sin tildes ni º/°, espacios simples: "Nº  ORDEN" -> "N ORDEN", "PAGÓ 10%" -> "PAGO 10%". */
export const normEnc = (v: unknown): string =>
  String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[º°]/g, '')
    .replace(/\s+/g, ' ').trim().toUpperCase();

const COMUNES = ['N ORDEN', 'NOMBRES Y APELLIDOS', 'DNI', 'COPIA DE DNI', 'FECHA DE NACIMIENTO', 'FECHA DE CADUCIDAD',
  'TELEF', 'DIRECCION', 'ESTADO CIVIL', 'CIUDAD', 'DISTRITO', 'RUBRO', 'STATUS /PAGOS', 'TIPO DE COMPRADOR',
  'NUMERACION', 'PRECIO IGV INCLUIDO $', 'DESCUENTOS', 'PAGO ANTICIPADO $', 'N. CUOTAS', 'INICIO PAGO CUOTAS'];
export const ENCABEZADOS: Record<Hoja, string[]> = {
  SOCIOS: [...COMUNES, 'TIPO DE SOCIO', 'ITEM', 'PENDIENTES LETRA DE CAMBIO', 'SE ENVIO INF ANEXO 1', 'FIRMO ANEXO 1',
    'PENDIENTE FIRMA DE CONTRATO FECHA Y HORA', 'OBSERVACIONES', 'PROGRAMACION', 'FIRMO CONTRATO', 'MERCADO MAYORISTA',
    'FECHA', 'CONTRATO 10%', 'PAGO 10%', 'PAGO PUESTOS AL CONTADO 10%', 'MAX. 3 MESES 10%', 'PAGO 10% MAX. 3 MESES',
    'FECHA PAGO. 3 MESES 10%'],
  COMPRADORES: [...COMUNES, 'DEPOSITO DEL 20%', 'FECHA DE DEPOSITO', 'FIRMA DE CONTRATO', 'CONTRATO 20%',
    'MAX. 3 MESES 20%', 'PAGO FECHA MAX. 3 MESES 20%'],
};
/** Encabezados que pueden repetirse (la hoja repite el N° de orden al final, solo como referencia). */
const REPETIBLES = new Set(['N ORDEN']);

type Mapa = { col: Record<string, number>; tipo: number; locales: number; numeracion: number; precios: number; cab: number };

function ubicar(hoja: Hoja, filas: unknown[][]): Mapa | string {
  const cab = filas.slice(0, 12).findIndex(r => normEnc(r?.[0]) === 'N ORDEN');
  if (cab < 0) return 'No se encontró el encabezado "Nº ORDEN" en la primera columna.';
  const enc = (filas[cab] ?? []).map(normEnc);
  const col: Record<string, number> = {};
  for (const nombre of ENCABEZADOS[hoja]) {
    const pos = enc.flatMap((e, i) => (e === nombre ? [i] : []));
    if (!pos.length) return `Falta el encabezado "${nombre}" (¿se renombró o se borró la columna?).`;
    if (pos.length > 1 && !REPETIBLES.has(nombre)) return `El encabezado "${nombre}" está repetido.`;
    col[nombre] = pos[0];
  }
  // bloques: van desde su encabezado hasta el siguiente encabezado con texto
  const fin = (inicio: number) => { let i = inicio + 1; while (i < enc.length && !enc[i]) i++; return i; };
  const sub = (filas[cab + 1] ?? []).map(normEnc);
  const numeracion = col['NUMERACION'];
  let locales = 0;
  while (sub[numeracion + 3 * locales] === `LOCAL ${locales + 1}`) locales++;
  const esperados = hoja === 'SOCIOS' ? 6 : 5;
  if (locales !== esperados) return `El bloque NUMERACIÓN tiene ${locales} locales (se esperaban ${esperados}).`;
  if (fin(numeracion) < numeracion + 3 * locales) return 'El bloque NUMERACIÓN es más corto que sus locales.';
  const precios = col['PRECIO IGV INCLUIDO $'];
  if (fin(precios) < precios + locales) return 'El bloque PRECIO IGV INCLUIDO $ tiene menos columnas que locales.';
  let tipo = -1;
  if (hoja === 'SOCIOS') {
    tipo = col['TIPO DE SOCIO'];
    if (fin(tipo) !== tipo + 3) return 'El bloque TIPO DE SOCIO debe tener 3 columnas (A, B y C).';
  }
  return { col, tipo, locales, numeracion, precios, cab };
}

// ------------------------------------------------------------------ valores
const vacio = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
export const texto = (v: unknown): string | null => {
  if (vacio(v)) return null;
  if (v instanceof Date) return iso(v);
  const s = String(typeof v === 'number' && Number.isInteger(v) ? v : v).replace(/\s+/g, ' ').trim();
  return s || null;
};
const mayus = (v: unknown) => texto(v)?.toUpperCase() ?? null;
const iso = (d: Date) => d.toISOString().slice(0, 10);   // las fechas de Excel llegan en UTC
const dosDigitos = (n: number) => String(n).padStart(2, '0');
/** Fechas reales de la hoja (la API las entrega como fecha aunque el año este mal escrito, p. ej. 0202). */
export const fechaPlausible = (d: Date, desde = 2020, hasta = 2040) => d.getUTCFullYear() >= desde && d.getUTCFullYear() <= hasta;
/** Como se ve la fecha en la hoja (dia/mes/año hora:min), para guardarla como nota si no es valida. */
const comoTexto = (d: Date) => `${dosDigitos(d.getUTCDate())}/${dosDigitos(d.getUTCMonth() + 1)}/${String(d.getUTCFullYear()).padStart(4, '0')}` +
  (d.getUTCHours() || d.getUTCMinutes() ? ` ${dosDigitos(d.getUTCHours())}:${dosDigitos(d.getUTCMinutes())}` : '');

function armarFecha(a: number, m: number, d: number): string | null {
  if (a < 100) a += 2000;
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? iso(f) : null;
}
/** Fechas en texto: dia/mes/año; con mesPrimero, mes/dia/año (columna FECHA de socios, decision 8). */
export function leerFechas(v: unknown, mesPrimero = false): string[] {
  if (v instanceof Date) return [iso(v)];
  const s = texto(v);
  if (!s) return [];
  const out: string[] = [];
  // año-mes-dia (2030-06-15) o dia/mes/año (15/06/2030, 15-06-30)
  for (const m of s.matchAll(/(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\s*[/-]\s*(\d{1,2})\s*[/-]\s*(\d{2,4})/g)) {
    let f: string | null;
    if (m[1]) f = armarFecha(Number(m[1]), Number(m[2]), Number(m[3]));
    else {
      const [x, y, a] = [Number(m[4]), Number(m[5]), Number(m[6])];
      f = mesPrimero ? armarFecha(a, x, y) : armarFecha(a, y, x);
    }
    if (f) out.push(f); else return [];   // una fecha imposible invalida la celda
  }
  return out;
}

/** DNI: numero -> texto con ceros a 8 digitos (decision 1). Devuelve todos los documentos de la celda. */
export function leerDnis(v: unknown): string[] {
  if (vacio(v)) return [];
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 && v < 1e12 ? [String(v).padStart(8, '0')] : [];
  const s = String(v).toUpperCase();
  const partes = s.split(/\s+Y\s+|[;/,]|\s+-\s+|\s{2,}/).map(p => p.replace(/[^0-9A-Z]/g, '')).filter(Boolean);
  return partes.map(p => (/^O\d{7}$/.test(p) ? `0${p.slice(1)}` : p))   // letra O tipeada en vez de cero
    .map(p => (/^\d{5,7}$/.test(p) ? p.padStart(8, '0') : p));
}
export const dniValido = (d: string) => /^\d{8}$/.test(d) || /^[A-Z0-9]{9,12}$/.test(d);

export function monto(v: unknown): number | null {
  if (vacio(v)) return 0;
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null;
  const s = String(v).replace(/[$,\s]/g, '');
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) / 100 : null;
}

/** Telefono como texto: si solo tiene digitos, espacios, guiones o puntos, se guardan solo los digitos. */
export function telefono(v: unknown): string | null {
  const s = texto(v);
  if (!s) return null;
  return /^[\d\s.-]+$/.test(s) ? s.replace(/\D/g, '') : s.replace(/\s/g, '');
}

export function codigoPuesto(v: unknown): string | null {
  const m = /^([A-Z]+)\s*-?\s*(\d+)$/.exec(mayus(v) ?? '');
  return m ? `${m[1]}-${Number(m[2])}` : null;
}

/** Separa "PERSONA UNO Y PERSONA DOS" solo si hay exactamente un " Y " y cada lado tiene 2 palabras o mas. */
export function partirNombre(nombre: string): [string, string] | null {
  const partes = nombre.split(/\s+Y\s+/);
  if (partes.length !== 2) return null;
  const [a, b] = partes.map(p => p.trim());
  return a.split(' ').length >= 2 && b.split(' ').length >= 2 ? [a, b] : null;
}

// ------------------------------------------------------------------ lectura de una hoja
/** hashear: SHA-256 en hex del contenido normalizado (en Node, node:crypto). */
const hoyLima = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(new Date());
export function leerHoja(hoja: Hoja, filas: unknown[][], hashear: (texto: string) => string, alias: Alias = ALIAS_APROBADOS,
  hoy: string = hoyLima()): Lectura {
  const mapa = ubicar(hoja, filas);
  if (typeof mapa === 'string') return { hoja, fichas: [], problemas: [], leidas: 0, error: mapa };
  const { col } = mapa;
  const problemas: Problema[] = [];
  const fichas: Ficha[] = [];
  let leidas = 0;

  filas.forEach((r, i) => {
    if (i <= mapa.cab + 2 || !r) return;
    const c = (nombre: string) => r[col[nombre]];
    const fila = i + 1;
    const ordenRaw = texto(c('N ORDEN'));
    const nombreRaw = mayus(c('NOMBRES Y APELLIDOS'));
    if (!ordenRaw && !nombreRaw) return;                 // fila vacia
    if (normEnc(ordenRaw) === 'TOTALES') return;         // fila de totales
    leidas++;
    const ord = hoja === 'SOCIOS' ? /^(\d+)(\.0+)?$/.exec(ordenRaw ?? '') : /^(\d+)\s*-\s*C$/i.exec(ordenRaw ?? '');
    const n_orden = ord ? Number(ord[1]) : null;
    const lista: Problema[] = [];
    const p = (columna: string, valor: unknown, motivo: string, bloquea = false, gravedad: Problema['gravedad'] = bloquea ? 'REVISION' : 'AVISO') =>
      lista.push({ hoja, n_orden, fila, columna, valor: texto(valor), motivo, bloquea, gravedad });

    if (!n_orden) { p('Nº ORDEN', ordenRaw, 'N° de orden no válido', true); problemas.push(...lista); return; }
    const nombreCompleto = nombreRaw ?? '';
    if (nombreCompleto.length < 3 || nombreCompleto.length > 200) p('NOMBRES Y APELLIDOS', nombreRaw, 'Falta el nombre o no es válido', true);

    // --- estado civil y dos titulares en una celda
    const civilRaw = mayus(c('ESTADO CIVIL'));
    const dnis = leerDnis(c('DNI'));
    const partes = partirNombre(nombreCompleto);
    let nombre = nombreCompleto, segunda: SegundaPersona | null = null, estado_civil: string | null = null;
    const civiles = (civilRaw ?? '').split(/\s+-\s+/).map(x => alias.estado_civil?.[x] ?? x);
    const civilPlural = civilRaw === 'CASADOS' || civilRaw === 'SOLTEROS';
    if (dnis.length >= 2 && partes) {
      nombre = partes[0];
      const rol: SegundaPersona['rol'] = (civilRaw ?? '').startsWith('CASAD') ? 'CONYUGE' : 'SEGUNDO_TITULAR';
      const dni2 = dniValido(dnis[1]) ? dnis[1] : null;
      if (!dni2) p('DNI', dnis[1], 'El DNI de la segunda persona no es válido (queda vacío)');
      segunda = { rol, nombre: partes[1], dni: dni2 };
      if (dnis.length > 2) p('DNI', c('DNI'), 'Hay más de dos documentos en la celda', true);
    } else if (dnis.length >= 2) {
      p('NOMBRES Y APELLIDOS', nombreRaw, 'Hay dos DNI pero el nombre no se puede separar en dos personas', true);
    } else if (/\sY\s/.test(nombreCompleto)) {
      p('NOMBRES Y APELLIDOS', nombreRaw, 'El nombre tiene " Y " pero hay un solo DNI: no se adivina si son dos personas', true);
    }
    if (civilRaw) {
      if (civilPlural) p('ESTADO CIVIL', civilRaw, 'Estado civil en plural: el del titular queda vacío (no se adivina si es masculino o femenino)');
      else if (civiles.length > 1 || !ESTADOS_CIVILES.includes(civiles[0])) {
        if (ESTADOS_CIVILES.includes(civiles[0]) && segunda) estado_civil = civiles[0];
        else p('ESTADO CIVIL', civilRaw, 'Estado civil fuera del catálogo (queda vacío)');
      } else estado_civil = civiles[0];
    }

    // --- DNI del titular
    if (/(^|[^A-Z])O\d{7}/.test(String(c('DNI') ?? '').toUpperCase())) p('DNI', null, 'El DNI empezaba con la letra O: se cambió por un cero');
    let dni: string | null = dnis[0] ?? null;
    if (dni && !dniValido(dni)) { p('DNI', c('DNI'), 'DNI no válido (queda vacío)'); dni = null; }

    // --- tipo de socio
    let tipo_socio: DatosSocio['tipo_socio'] = 'COMPRADOR';
    if (hoja === 'SOCIOS') {
      const marcas = (['A', 'B', 'C'] as const).filter((_, k) => !vacio(r[mapa.tipo + k]));
      tipo_socio = marcas.length === 1 ? marcas[0] : null;
      if (marcas.length > 1) p('TIPO DE SOCIO', marcas.join('+'), 'Marcado en más de un tipo', true);
      else if (!marcas.length) p('TIPO DE SOCIO', null, 'Sin tipo A, B o C marcado (queda vacío)');
    }

    // --- si / no
    const siNo = (nombreCol: string, si: string[], no: string[] = ['NO']): boolean => {
      const v = mayus(c(nombreCol));
      if (!v) return false;
      const valor = alias.si_no?.[v] ?? v;
      if (si.includes(valor)) return true;
      if (!no.includes(valor)) p(nombreCol, v, 'Valor no reconocido: se toma como "no"', false, 'REVISION');
      return false;
    };

    // --- fechas
    const fecha = (nombreCol: string, opciones: { mesPrimero?: boolean; desde?: number; hasta?: number } = {}): string | null => {
      const v = c(nombreCol);
      if (vacio(v)) return null;
      const fs = leerFechas(v, opciones.mesPrimero);
      if (!fs.length) { p(nombreCol, v, 'Fecha no válida (queda vacía)'); return null; }
      const anio = Number(fs[0].slice(0, 4));
      if ((opciones.desde && anio < opciones.desde) || (opciones.hasta && anio > opciones.hasta)) {
        p(nombreCol, v, 'Fecha fuera de rango (queda vacía)'); return null;
      }
      if (fs.length > 1 && !segunda) p(nombreCol, v, 'Hay dos fechas en la celda: se usa la primera');
      return fs[0];
    };
    const cadRaw = mayus(c('FECHA DE CADUCIDAD'));
    const dni_no_caduca = (cadRaw ?? '').replace(/\s/g, '') === 'NOCADUCA';

    // --- montos
    const plata = (nombreCol: string): number => {
      const m = monto(c(nombreCol));
      if (m === null) { p(nombreCol, c(nombreCol), 'Monto no válido', true); return 0; }
      return m;
    };
    const cuotasRaw = c('N. CUOTAS');
    let n_cuotas: number | null = null;
    if (!vacio(cuotasRaw)) {
      const n = Number(cuotasRaw);
      if (Number.isInteger(n) && n >= 1 && n <= 240) n_cuotas = n;
      else p('N. CUOTAS', cuotasRaw, 'N° de cuotas no válido (1 a 240)', true);
    }

    // --- tipo de comprador
    const tcRaw = mayus(c('TIPO DE COMPRADOR'));
    const tc = tcRaw ? (alias.tipo_comprador?.[tcRaw] ?? tcRaw) : null;
    if (tc !== 'COMERCIANTE' && tc !== 'INVERSOR') p('TIPO DE COMPRADOR', tcRaw, 'Tipo de comprador no reconocido', true);

    const ciudadRaw = mayus(c('CIUDAD'));
    const sep = monto(c('STATUS /PAGOS'));
    if (sep === null && hoja === 'COMPRADORES') p('STATUS /PAGOS', c('STATUS /PAGOS'), 'Monto de separación no válido (queda vacío)');

    const socio: DatosSocio = {
      n_orden, tipo_socio,
      item: hoja === 'SOCIOS' ? texto(c('ITEM')) : null,
      nombre, dni,
      copia_dni: siNo('COPIA DE DNI', ['SI']),
      fecha_nacimiento: fecha('FECHA DE NACIMIENTO', { desde: 1920, hasta: 2010 }),
      dni_caducidad: dni_no_caduca ? null : fecha('FECHA DE CADUCIDAD', { desde: 2000 }),
      dni_no_caduca,
      telefono: telefono(c('TELEF')),
      direccion: texto(c('DIRECCION')),
      estado_civil,
      ciudad: ciudadRaw ? (alias.ciudad?.[ciudadRaw] ?? ciudadRaw) : null,
      distrito: mayus(c('DISTRITO')),
      mercado_actual: hoja === 'SOCIOS' ? mayus(c('MERCADO MAYORISTA')) : null,
      rubro: mayus(c('RUBRO')),
      fecha_registro: hoja === 'SOCIOS' ? fecha('FECHA', { mesPrimero: true, desde: 2020 }) : null,
      tipo_comprador: tc === 'INVERSOR' ? 'INVERSOR' : 'COMERCIANTE',
      descuento: plata('DESCUENTOS'),
      pago_anticipado: plata('PAGO ANTICIPADO $'),
      contrato_10: plata(hoja === 'SOCIOS' ? 'CONTRATO 10%' : 'CONTRATO 20%'),
      pago_3_meses: plata(hoja === 'SOCIOS' ? 'MAX. 3 MESES 10%' : 'MAX. 3 MESES 20%'),
      fecha_pago_3_meses: fecha(hoja === 'SOCIOS' ? 'FECHA PAGO. 3 MESES 10%' : 'PAGO FECHA MAX. 3 MESES 20%', { desde: 2024 }),
      n_cuotas,
      inicio_cuotas: fecha('INICIO PAGO CUOTAS', { desde: 2024 }),
      separacion_monto: hoja === 'COMPRADORES' && sep ? sep : null,   // decision 12: solo compradores
      observaciones: hoja === 'SOCIOS' ? texto(c('OBSERVACIONES')) : null,
    };

    // --- firmas
    let cita_contrato: string | null = null, cita_nota: string | null = null, contrato_firmado = false;
    const aLima = (d: Date) => `${iso(d)}T${dosDigitos(d.getUTCHours())}:${dosDigitos(d.getUTCMinutes())}:00-05:00`;
    if (hoja === 'SOCIOS') {
      const v = c('PENDIENTE FIRMA DE CONTRATO FECHA Y HORA');
      if (v instanceof Date && fechaPlausible(v)) cita_contrato = aLima(v);
      else if (v instanceof Date) {
        cita_nota = comoTexto(v);
        p('PENDIENTE FIRMA DE CONTRATO FECHA Y HORA', comoTexto(v), 'La fecha tiene un año imposible: se guarda como nota de la cita');
      } else if (!vacio(v)) {
        cita_nota = texto(v)?.slice(0, 300) ?? null;
        if (normEnc(v) !== 'OK') p('PENDIENTE FIRMA DE CONTRATO FECHA Y HORA', v, 'No es una fecha: se guarda como nota de la cita');
      }
      contrato_firmado = siNo('FIRMO CONTRATO', ['OK', 'SI']);
    } else {
      const v = c('FIRMA DE CONTRATO');
      if (v instanceof Date && fechaPlausible(v)) { cita_contrato = aLima(v); contrato_firmado = true; }   // decision 11: fecha en que firmo
      else if (v instanceof Date) p('FIRMA DE CONTRATO', comoTexto(v), 'La fecha tiene un año imposible: el contrato no se marca como firmado', false, 'REVISION');
      else if (!vacio(v)) p('FIRMA DE CONTRATO', v, 'No es una fecha: el contrato no se marca como firmado', false, 'REVISION');
    }
    const firmas: DatosFirmas = {
      anexo_enviado: hoja === 'SOCIOS' ? siNo('SE ENVIO INF ANEXO 1', ['SI'], ['NO']) : false,
      anexo_firmado: hoja === 'SOCIOS' ? siNo('FIRMO ANEXO 1', ['SI'], ['NO', 'NO FIRMO']) : false,
      programado: hoja === 'SOCIOS' ? siNo('PROGRAMACION', ['SI']) : false,
      cita_contrato, cita_nota, contrato_firmado,
      letras_pendientes: hoja === 'SOCIOS' ? texto(c('PENDIENTES LETRA DE CAMBIO')) : null,
    };

    // --- locales y precios (precio N <-> local N)
    const locales: Local[] = [];
    for (let k = 0; k < mapa.locales; k++) {
      const codRaw = r[mapa.numeracion + 3 * k];
      const precio = monto(r[mapa.precios + k]);
      if (vacio(codRaw)) {
        if (precio) p(`PRECIO ${k + 1}`, precio, `Hay precio para el local ${k + 1} pero no hay puesto`, true);
        continue;
      }
      const codigo = codigoPuesto(codRaw);
      if (!codigo) { p(`LOCAL ${k + 1}`, codRaw, 'Código de puesto no válido (¿falta la letra?)', true); continue; }
      if (precio === null || precio === 0) { p(`PRECIO ${k + 1}`, r[mapa.precios + k], `El puesto ${codigo} no tiene precio`, true); continue; }
      locales.push({ orden: k + 1, puesto_codigo: codigo, precio });
    }

    // --- pagos (seccion "Pagos desde la hoja")
    const pagos: Pago[] = [];
    const fechaFirma = cita_contrato?.slice(0, 10) ?? null;
    const pagar = (columna: string, concepto: Pago['concepto'], siOk: number) => {
      const v = c(columna);
      if (vacio(v) || v === 0) return;
      let valor: number | null = null, fechaPago: string | null = fechaFirma;
      if (typeof v === 'number') valor = monto(v);
      else if (v instanceof Date && !fechaPlausible(v)) { p(columna, comoTexto(v), 'El pago no se registra: la fecha tiene un año imposible', false, 'REVISION'); return; }
      else if (v instanceof Date) { valor = siOk; fechaPago = iso(v); }
      else if (normEnc(v) === 'OK') valor = siOk;
      else { p(columna, v, 'El pago no se registra: el texto no es "OK" ni un monto (la IA no lee montos de un texto)', false, 'REVISION'); return; }
      if (!valor) { p(columna, v, 'El pago no se registra: no hay monto', false, 'REVISION'); return; }
      if (!fechaPago) { p(columna, v, 'El pago no se registra: no hay fecha del pago ni de la firma del contrato', false, 'REVISION'); return; }
      if (fechaPago > hoy) { p(columna, v, 'El pago no se registra: la única fecha es la de la firma del contrato y todavía no llega', false, 'REVISION'); return; }
      if (pagos.some(x => x.concepto === concepto)) { p(columna, v, `Hay dos pagos de ${concepto === 'FIRMA' ? 'la firma' : 'segundo pago'}: no se registra el segundo`, false, 'REVISION'); return; }
      pagos.push({ concepto, monto: valor, fecha: fechaPago, nota: `Carga desde hoja: ${columna}` });
    };
    if (hoja === 'SOCIOS') {
      pagar('PAGO 10%', 'FIRMA', socio.contrato_10);
      pagar('PAGO PUESTOS AL CONTADO 10%', 'FIRMA', socio.contrato_10);
      pagar('PAGO 10% MAX. 3 MESES', 'SEGUNDO', socio.pago_3_meses);
    } else {
      const dep = c('DEPOSITO DEL 20%');
      const fdep = c('FECHA DE DEPOSITO');
      if (!vacio(dep) && dep !== 0) {
        const valor = monto(dep);
        const f = fdep instanceof Date ? iso(fdep) : fechaFirma;
        if (fdep instanceof Date && !fechaPlausible(fdep)) p('FECHA DE DEPOSITO', comoTexto(fdep), 'El pago no se registra: la fecha de depósito tiene un año imposible', false, 'REVISION');
        else if (!valor) p('DEPOSITO DEL 20%', dep, 'El pago no se registra: monto no válido', false, 'REVISION');
        else if (!f) p('DEPOSITO DEL 20%', dep, 'El pago no se registra: no hay fecha de depósito ni de firma', false, 'REVISION');
        else if (f > hoy) p('DEPOSITO DEL 20%', dep, 'El pago no se registra: la fecha es futura', false, 'REVISION');
        else pagos.push({ concepto: 'FIRMA', monto: valor, fecha: f, nota: 'Carga desde hoja: DEPOSITO DEL 20%' });
      }
    }

    const bloqueada = lista.some(x => x.bloquea);
    const contenido = { socio, segunda, firmas, locales, pagos };
    fichas.push({ hoja, fila, ...contenido, bloqueada, hash: hashear(JSON.stringify(contenido)) });
    problemas.push(...lista);
  });

  // N° de orden repetido: no se carga ninguna
  const veces = new Map<number, number>();
  fichas.forEach(f => veces.set(f.socio.n_orden, (veces.get(f.socio.n_orden) ?? 0) + 1));
  // un puesto en dos fichas de la misma hoja: ninguna de las dos se carga
  const duenos = new Map<string, Ficha[]>();
  fichas.forEach(f => f.locales.forEach(l => duenos.set(l.puesto_codigo, [...(duenos.get(l.puesto_codigo) ?? []), f])));
  for (const f of fichas) {
    if ((veces.get(f.socio.n_orden) ?? 0) > 1) {
      f.bloqueada = true;
      problemas.push({ hoja, n_orden: f.socio.n_orden, fila: f.fila, columna: 'Nº ORDEN', valor: String(f.socio.n_orden), motivo: 'N° de orden repetido en la hoja', bloquea: true, gravedad: 'REVISION' });
    }
  }
  for (const [codigo, fs] of duenos) {
    if (fs.length < 2) continue;
    for (const f of fs) {
      f.bloqueada = true;
      problemas.push({ hoja, n_orden: f.socio.n_orden, fila: f.fila, columna: 'NUMERACIÓN', valor: codigo, motivo: `El puesto ${codigo} está en ${fs.length} fichas de la hoja`, bloquea: true, gravedad: 'REVISION' });
    }
  }
  return { hoja, fichas, problemas, leidas, error: null };
}
