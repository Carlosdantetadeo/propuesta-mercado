// Datos con que se llenan las plantillas Word (scripts/crear-plantillas.py define los {campos}).
// Todo sale de la matriz: nada se escribe a mano en el documento.
import { codigoOrden, cronograma, dniValido, pctInicial, resumen, segundoTitular, type Parametros, type Socio } from '../matriz/calculo';

export type TipoDoc = 'contrato' | 'anexo-i' | 'constancia' | 'reglamento';

export const DOCUMENTOS: { id: TipoDoc; nombre: string; detalle: string; archivo: string }[] = [
  { id: 'contrato', nombre: 'Contrato de compraventa', detalle: 'Incluye Anexo I y cronograma de cuotas', archivo: 'contrato.docx' },
  { id: 'anexo-i', nombre: 'Anexo I', detalle: 'Ficha del socio y cronograma, sin el contrato', archivo: 'anexo-i.docx' },
  { id: 'constancia', nombre: 'Constancia de separación', detalle: 'Separación de los locales', archivo: 'constancia.docx' },
  { id: 'reglamento', nombre: 'Reglamento interno', detalle: 'Con la constancia de recepción del socio', archivo: 'reglamento.docx' },
];

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** 66000 -> "66,000.00" (formato de los documentos oficiales). */
export const monto = (n: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0);
export const fechaCorta = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
export function fechaLarga(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${String(d).padStart(2, '0')} de ${cap(MESES[m - 1])} de ${y}`;
}

/** Suma meses a una fecha ISO; si el dia no existe en el mes destino, toma el ultimo (30/11 + 3 -> 28/02). */
export function sumarMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const destino = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(destino.getUTCFullYear(), destino.getUTCMonth() + 1, 0)).getUTCDate();
  destino.setUTCDate(Math.min(d, ultimo));
  return destino.toISOString().slice(0, 10);
}

/** Plazo maximo para completar el 20% (10% al firmar + 10% en hasta 3 meses). */
export const MESES_PLAZO_20 = 3;
export const fechaLimite20 = (fechaFirmaISO: string) => sumarMeses(fechaFirmaISO, MESES_PLAZO_20);

/** Dia (YYYY-MM-DD) en hora de Lima de una fecha-hora ISO; una fecha sola se devuelve igual. */
export function diaLima(iso: string): string {
  if (iso.length <= 10) return iso;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso.slice(0, 10) : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(t);
}

/**
 * FECHA PAGO 3 MESES (col. BK): cita de firma del contrato + 3 meses. Si aun no hay cita
 * (p. ej. el Anexo I se imprime antes de agendarla) se usa la fecha de firma elegida.
 */
export const fechaPago3MesesDoc = (citaISO: string | null, fechaFirmaISO: string) =>
  fechaLimite20(citaISO ? diaLima(citaISO) : fechaFirmaISO);

/** Director que firma junto al Gerente General (lo elige el asesor; socios N° 2 a 8). */
export interface Director { id: string; nombre: string; dni: string; cargo: 'Director' | 'Directora' }

const titulo = (t: string) => t.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

// ------------------------------------------------------------------ numeros en letras
const UNI = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE',
  'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIUNO',
  'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const DEC = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const CEN = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

function menorMil(n: number): string {
  if (n === 100) return 'CIEN';
  const c = Math.floor(n / 100), r = n % 100;
  const resto = r < 30 ? UNI[r] : DEC[Math.floor(r / 10)] + (r % 10 ? ' Y ' + UNI[r % 10] : '');
  return [CEN[c], resto].filter(Boolean).join(' ');
}

/** 1500 -> "MIL QUINIENTOS"; 1500.5 -> "MIL QUINIENTOS CON 50/100". */
const apocope = (t: string) => t.replace(/VEINTIUNO$/, 'VEINTIÚN').replace(/UNO$/, 'UN');

export function enLetras(valor: number): string {
  const entero = Math.floor(valor + 1e-9), cent = Math.round((valor - entero) * 100);
  const partes: string[] = [];
  const millones = Math.floor(entero / 1e6), miles = Math.floor((entero % 1e6) / 1000), resto = entero % 1000;
  if (millones) partes.push(millones === 1 ? 'UN MILLÓN' : `${apocope(menorMil(millones))} MILLONES`);
  if (miles) partes.push(miles === 1 ? 'MIL' : `${apocope(menorMil(miles))} MIL`);
  if (resto) partes.push(menorMil(resto));
  const txt = partes.join(' ') || 'CERO';
  return cent ? `${txt} CON ${String(cent).padStart(2, '0')}/100` : txt;
}

// ------------------------------------------------------------------ validacion
const casado = (s: Socio) => s.estado_civil === 'CASADO' || s.estado_civil === 'CASADA';

/** Lo que falta en la matriz para poder emitir ese documento (vacio = se puede). */
export function faltantes(doc: TipoDoc, s: Socio, p: Parametros): string[] {
  const f: string[] = [];
  if (!dniValido(s.dni)) f.push('DNI válido del socio');
  if (!s.direccion) f.push('dirección');
  if (doc === 'reglamento') return f;
  if (!s.distrito) f.push('distrito');
  if (!s.locales.length) f.push('al menos un local');
  if (s.locales.some(l => !l.precio)) f.push('precio de todos los locales');
  if (doc === 'constancia') {
    if (!(s.separacion_monto ?? s.aporte)) f.push('monto de separación (aporte)');
    if (!s.separacion_fecha) f.push('fecha de separación');
    return f;
  }
  if (casado(s) && (!s.conyuge_nombre || !dniValido(s.conyuge_dni))) f.push('nombre y DNI del cónyuge (es casado/a)');
  if (s.cocomprador_nombre && !dniValido(s.cocomprador_dni)) f.push('DNI válido del segundo titular');
  if (s.cocomprador_nombre && s.conyuge_nombre) f.push('un solo segundo firmante (cónyuge o segundo titular)');
  if (s.locales.some(l => l.coeficiente == null)) f.push('coeficiente de todos los locales');
  const r = resumen(s, p);
  if (r.monto_financiar < 0) f.push('montos coherentes (el monto a financiar sale negativo)');
  if (s.forma_pago !== 'CONTADO' && r.monto_financiar > 0 && (!s.n_cuotas || !s.inicio_cuotas)) f.push('número de cuotas y fecha de inicio');
  if (!s.estado_civil) f.push('estado civil');
  return f;
}

// ------------------------------------------------------------------ datos de la plantilla
function enumerar(items: string[]) {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} Y ${items[items.length - 1]}`;
}

export function datosPlantilla(s: Socio, p: Parametros, fechaFirmaISO: string, director: Director | null = null) {
  const r = resumen(s, p);
  const contado = s.forma_pago === 'CONTADO';
  const crono = contado ? [] : cronograma(r.monto_financiar, s.n_cuotas, p, s.inicio_cuotas);
  // Totales como el Excel del simulador: sobre valores SIN redondear, para que el total
  // del cronograma coincida con el "Monto total final" del Anexo I (r.total_cuotas).
  const nC = crono.length, desgMes = r.monto_financiar * p.desgravamen_mensual;
  const totales = {
    amortizacion: nC ? r.monto_financiar : 0, desgravamen: desgMes * nC, portes: p.portes_mensual * nC, cuota: r.total_cuotas,
    interes: nC ? r.total_cuotas - r.monto_financiar - desgMes * nC - p.portes_mensual * nC : 0,
  };
  const [y, m, d] = fechaFirmaISO.split('-').map(Number);
  // segundo firmante del contrato: el conyuge o el segundo titular (nunca ambos)
  const segundo = s.conyuge_nombre ? { nombre: s.conyuge_nombre, dni: s.conyuge_dni ?? '', texto: 'y su cónyuge' }
    : s.cocomprador_nombre ? { nombre: s.cocomprador_nombre, dni: s.cocomprador_dni ?? '', texto: 'y' } : null;
  const t2 = segundoTitular(s);
  const pct = pctInicial(s.tipo_socio);
  const ubic = s.locales.reduce<Record<string, number>>((a, l) => (l.ubicacion ? { ...a, [l.ubicacion]: (a[l.ubicacion] || 0) + 1 } : a), {});
  const areas = [...new Set(s.locales.map(l => l.area).filter((x): x is number => x != null))];
  const sep = s.separacion_monto ?? s.aporte ?? 0;
  return {
    // identificacion
    comprador: `${s.nombre} con DNI No. ${s.dni ?? ''}` + (segundo ? ` ${segundo.texto} ${segundo.nombre} con DNI No. ${segundo.dni}` : ''),
    nombre: s.nombre, dni: s.dni ?? '', direccion: s.direccion ?? '', distrito: s.distrito ?? '', ciudad: s.ciudad || 'LIMA',
    // la plantilla llama "conyuge" al bloque de la segunda firma; sirve tambien para el co-comprador
    hay_conyuge: !!segundo, conyuge_nombre: segundo?.nombre ?? '', conyuge_dni: segundo?.dni ?? '',
    // el Anexo I nombra a los dos titulares (segundo titular, o conyuge que tambien es titular)
    nombre_anexo: s.nombre + (t2 ? ` y ${t2.nombre}` : ''),
    dni_anexo: (s.dni ?? '') + (t2 ? ` y ${t2.dni ?? ''}` : ''),
    // firmas fuera de la hoja principal (anexos, constancia, reglamento): los dos en el mismo espacio
    nombre_firma: s.nombre + (t2 ? ` Y ${t2.nombre}` : ''),
    dni_firma: (s.dni ?? '') + (t2 ? ` Y ${t2.dni ?? ''}` : ''),
    // declaracion del reglamento: singular o plural
    suscrito: t2 ? `Los suscritos, ${s.nombre} y ${t2.nombre}, identificados con DNI Nº ${s.dni ?? ''} y ${t2.dni ?? ''} respectivamente`
      : `El suscrito, ${s.nombre} identificado con DNI Nº ${s.dni ?? ''}`,
    declaro_recibo: t2 ? 'declaramos que en la fecha recibimos' : 'declaro que en la fecha recibo',
    instruido: t2 ? 'hemos sido debidamente instruidos e informados' : 'he sido debidamente instruido e informado',
    acepto: t2 ? 'el cual aceptamos y nos comprometemos' : 'el cual acepto y me comprometo',
    // Anexo I
    n_orden: codigoOrden(s), copia_dni: s.copia_dni ? 'SI' : 'NO', fecha_nacimiento: fechaCorta(s.fecha_nacimiento),
    dni_caducidad: s.dni_no_caduca ? 'NO CADUCA' : fechaCorta(s.dni_caducidad), telefono: s.telefono ?? '',
    estado_civil: s.estado_civil ?? '', rubro: s.rubro ?? '', aporte: monto(s.aporte), tipo_comprador: s.tipo_comprador,
    locales: s.locales.map((l, i) => ({
      orden: i + 1, codigo: l.codigo, area: l.area ?? '', precio: monto(l.precio),
      coeficiente: l.coeficiente != null ? `${(l.coeficiente * 100).toFixed(3)}%` : '',
    })),
    precio_total: monto(r.precio_total), descuento: monto(s.descuento), precio_final: monto(r.precio_final),
    pago_anticipado: monto(s.pago_anticipado), monto_pendiente: monto(r.monto_pendiente), contrato_10: monto(s.contrato_10),
    // fecha limite del 2.o pago: se calcula (cita de firma + 3 meses), no se escribe a mano
    pago_3_meses: monto(s.pago_3_meses), fecha_pago_3_meses: contado ? '' : fechaCorta(fechaPago3MesesDoc(s.firmas?.cita_contrato ?? null, fechaFirmaISO)),
    // socios 10% + 10%; compradores 20% + 20%. Al contado se pagan ambos a la firma (40%) y luego el saldo.
    pct, pct_contado: pct * 2, es_cuotas: !contado, es_contado: contado,
    titulo_desglose: contado ? 'DESGLOSE FINANCIERO (PAGO AL CONTADO)' : 'DESGLOSE FINANCIERO Y CUOTAS',
    pago_firma: monto(s.contrato_10 + s.pago_3_meses), pago_final: monto(r.monto_financiar),
    monto_financiar: monto(r.monto_financiar), n_cuotas: s.n_cuotas ?? '', inicio_cuotas: fechaCorta(s.inicio_cuotas),
    cuota_mensual: monto(r.cuota_mensual), total_cuotas: monto(r.total_cuotas),
    total_pagar: monto(contado ? r.monto_financiar : r.total_cuotas),
    moneda: p.moneda, cuenta_dolares: p.cuenta_dolares, cci_dolares: p.cci_dolares, cuenta_soles: p.cuenta_soles,
    cci_soles: p.cci_soles, titular_cuenta: p.titular_cuenta, banco: p.banco,
    // cronograma
    cuotas: crono.map(f => ({
      n: f.n, vencimiento: fechaCorta(f.vencimiento), saldo_inicial: monto(f.saldo_inicial), amortizacion: monto(f.amortizacion),
      interes: monto(f.interes), desgravamen: monto(f.desgravamen), portes: monto(f.portes), cuota: monto(f.cuota), saldo_final: monto(f.saldo_final),
    })),
    t_amortizacion: monto(totales.amortizacion), t_interes: monto(totales.interes), t_desgravamen: monto(totales.desgravamen),
    t_portes: monto(totales.portes), t_cuota: monto(totales.cuota),
    // director que firma (junto al Gerente General, que es fijo en la plantilla)
    director_nombre: director?.nombre ?? '', director_nombre_titulo: director ? titulo(director.nombre) : '',
    director_dni: director?.dni ?? '', director_cargo: director?.cargo ?? '',
    director_trato: director ? (director.cargo === 'Directora' ? 'señora' : 'señor') : '',
    // fechas de firma
    dia_firma: String(d), mes_firma: MESES[m - 1], anio_firma: String(y), fecha_firma_larga: fechaLarga(fechaFirmaISO),
    // constancia de separacion
    locales_texto: enumerar(s.locales.map(l => l.codigo)),
    ubicacion_texto: enumerar(Object.entries(ubic).map(([u, n]) => `${n} ${n > 1 ? u.replace(/A$/, 'AS').replace(/O$/, 'OS') : u}`)),
    area_texto: enumerar(areas.map(a => `${a}M2`)),
    precio_total_corto: new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(r.precio_total),
    sep_monto: monto(sep), sep_letras: enLetras(sep), sep_fecha: fechaCorta(s.separacion_fecha),
    fecha_constancia: fechaLarga(s.separacion_fecha || fechaFirmaISO),
  };
}
