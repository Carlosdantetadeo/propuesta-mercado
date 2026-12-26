// Cifras en palabras para la voz del agente (la voz lee mejor "sesenta y tres coma seis por ciento"
// que "63,6 %"). Funciones puras; se prueban en tests/unit/agente.test.ts.

const UNI = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece',
  'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés',
  'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const DEC = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CEN = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function menorMil(n: number): string {
  if (n < 30) return UNI[n];
  if (n < 100) { const d = Math.floor(n / 10), u = n % 10; return u ? `${DEC[d]} y ${UNI[u]}` : DEC[d]; }
  if (n === 100) return 'cien';
  const c = Math.floor(n / 100), r = n % 100;
  return r ? `${CEN[c]} ${menorMil(r)}` : CEN[c];
}

/** "uno" pasa a "un" delante de un sustantivo: veintiún mil, un millón. */
const apocope = (s: string) => s.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');

/** Entero en palabras (hasta billones). Negativos con "menos". */
export function entero(n: number): string {
  n = Math.round(n);
  if (n < 0) return `menos ${entero(-n)}`;
  if (n < 1000) return menorMil(n);
  if (n < 1_000_000) {
    const m = Math.floor(n / 1000), r = n % 1000;
    const miles = m === 1 ? 'mil' : `${apocope(menorMil(m))} mil`;
    return r ? `${miles} ${menorMil(r)}` : miles;
  }
  const mm = Math.floor(n / 1_000_000), r = n % 1_000_000;
  const millones = mm === 1 ? 'un millón' : `${apocope(entero(mm))} millones`;
  return r ? `${millones} ${entero(r)}` : millones;
}

/** Numero con hasta un decimal: 63.6 -> "sesenta y tres coma seis". */
export function decimal(n: number, decimales = 1): string {
  const f = 10 ** decimales;
  const r = Math.round(Math.abs(n) * f) / f;
  const ent = Math.trunc(r), dec = Math.round((r - ent) * f);
  const txt = dec ? `${entero(ent)} coma ${entero(dec)}` : entero(ent);
  return n < 0 && r ? `menos ${txt}` : txt;
}

export const porcentaje = (n: number) => `${decimal(n)} por ciento`;

/** Montos en dolares, redondeados para la voz: 11.240.000 -> "once coma dos millones de dólares". */
export function dolares(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) {
    const m = Math.round(a / 100_000) / 10;
    const txt = m === 1 ? 'un millón' : Number.isInteger(m) ? `${apocope(entero(m))} millones` : `${decimal(m)} millones`;
    return `${n < 0 ? 'menos ' : ''}${txt} de dólares`;
  }
  const r = a >= 10_000 ? Math.round(a / 100) * 100 : Math.round(a);
  const txt = r === 1 ? 'un dólar' : `${apocope(entero(r))} dólares`;
  return `${n < 0 ? 'menos ' : ''}${txt}`;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** "2026-12-24" -> "veinticuatro de diciembre"; con año si se pide. */
export function fecha(iso: string, conAnio = false): string {
  const d = Number(iso.slice(8, 10)), m = Number(iso.slice(5, 7)), y = Number(iso.slice(0, 4));
  return `${d === 1 ? 'primero' : entero(d)} de ${MESES[m - 1]}${conAnio ? ` de ${entero(y)}` : ''}`;
}
/** "2026-11" -> "noviembre de dos mil veintiséis". */
export const mes = (ym: string) => `${MESES[Number(ym.slice(5, 7)) - 1]} de ${entero(Number(ym.slice(0, 4)))}`;
export const nombreMes = (ym: string) => MESES[Number(ym.slice(5, 7)) - 1];
