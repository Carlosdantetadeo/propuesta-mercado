// Tipos y calculos de la matriz de socios. Replica EXACTAMENTE las funciones SQL
// cuota_simulador / cronograma_simulador de 202612180001_matriz_socios.sql (que a su
// vez replican el Excel "SIMULADOR ACTUALIZADO"): sistema frances, TEM=(1+TEA)^(1/12)-1,
// cuota = PMT + monto*desgravamen + portes.

// Ya no entran socios nuevos: los que llegan ahora son COMPRADORES (misma matriz, 4a categoria).
import type { Pago } from './pagos';

export type TipoSocio = 'A' | 'B' | 'C' | 'COMPRADOR';
export const TIPOS: TipoSocio[] = ['A', 'B', 'C', 'COMPRADOR'];
/** 'A' -> 'Socio A'; 'COMPRADOR' -> 'Comprador'. */
export const etiquetaTipo = (t: string | null | undefined) => (!t ? 'Sin tipo' : t === 'COMPRADOR' ? 'Comprador' : `Socio ${t}`);
/** Los compradores tienen numeracion propia: 12 -> "12-C". */
export const codigoOrden = (s: { n_orden: number; tipo_socio: string | null }) => (s.tipo_socio === 'COMPRADOR' ? `${s.n_orden}-C` : String(s.n_orden));
/** Mismo grupo de numeracion (socios A/B/C/sin tipo, o compradores). */
export const mismoGrupo = (a: string | null, b: string | null) => (a === 'COMPRADOR') === (b === 'COMPRADOR');
/** Porcentaje de cada una de las dos partes iniciales: socios 10% + 10%, compradores 20% + 20%. */
export const pctInicial = (t: string | null) => (t === 'COMPRADOR' ? 20 : 10);
export type FormaPago = 'CUOTAS' | 'CONTADO';

export type Local = {
  orden: number;
  codigo: string;
  area: number | null;        // del puesto en la app (no editable aqui)
  coeficiente: number | null; // derivado del area (coeficientes_area)
  rubro: string | null;
  ubicacion: string | null;
  precio: number;
};

export type Firmas = {
  anexo_enviado: boolean;
  anexo_firmado: boolean;
  programado: boolean;
  cita_contrato: string | null; // ISO
  cita_nota: string | null;
  contrato_firmado: boolean;
  letras_pendientes: string | null;
};

export type Socio = {
  id: string;
  n_orden: number;
  tipo_socio: TipoSocio | null;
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
  conyuge_nombre: string | null;
  conyuge_dni: string | null;
  /** El conyuge tambien es titular: sale en Anexo I, constancia y listas (no solo firma). */
  conyuge_cotitular: boolean;
  /** Segundo titular que no es conyuge (socio o comprador); firma el contrato. */
  cocomprador_nombre: string | null;
  cocomprador_dni: string | null;
  forma_pago: FormaPago;
  ciudad: string | null;
  distrito: string | null;
  rubro: string | null;
  mercado_actual: string | null;
  tipo_comprador: 'COMERCIANTE' | 'INVERSOR';
  fecha_registro: string | null;
  aporte: number;
  descuento: number;
  pago_anticipado: number;
  contrato_10: number;
  pago_3_meses: number;
  fecha_pago_3_meses: string | null;
  n_cuotas: number | null;
  inicio_cuotas: string | null;
  separacion_monto: number | null;
  separacion_fecha: string | null;
  observaciones: string | null;
  version: number;
  locales: Local[];
  firmas: Firmas;
  /** pagos registrados (socio_pagos), incluidos los anulados */
  pagos?: Pago[];
};

export type Parametros = {
  tea: number;
  desgravamen_mensual: number;
  portes_mensual: number;
  moneda: string;
  banco: string;
  titular_cuenta: string;
  cuenta_dolares: string;
  cci_dolares: string;
  cuenta_soles: string;
  cci_soles: string;
  vendedor_razon_social: string;
  vendedor_ruc: string;
  vendedor_domicilio: string;
  vendedor_partida: string;
  firmante1_nombre: string;
  firmante1_dni: string;
  firmante1_cargo: string;
  firmante2_nombre: string | null;
  firmante2_dni: string | null;
  firmante2_cargo: string | null;
  version: number;
};

export const ESTADOS_CIVILES = ['SOLTERO', 'SOLTERA', 'CASADO', 'CASADA', 'CONVIVIENTE',
  'DIVORCIADO', 'DIVORCIADA', 'VIUDO', 'VIUDA'] as const;

export const firmasVacias = (): Firmas => ({
  anexo_enviado: false, anexo_firmado: false, programado: false, cita_contrato: null,
  cita_nota: null, contrato_firmado: false, letras_pendientes: null,
});

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const tem = (tea: number) => Math.pow(1 + tea, 1 / 12) - 1;

function pmt(monto: number, n: number, tea: number) {
  const t = tem(tea);
  return t === 0 ? monto / n : (monto * t) / (1 - Math.pow(1 + t, -n));
}

/** Cuota mensual total (redondeada a 2 decimales), igual que cuota_simulador(). */
export function cuotaMensual(monto: number, n: number | null, p: Pick<Parametros, 'tea' | 'desgravamen_mensual' | 'portes_mensual'>) {
  if (!n || n < 1 || !(monto > 0)) return 0;
  return r2(pmt(monto, n, p.tea) + monto * p.desgravamen_mensual + p.portes_mensual);
}

export type Resumen = {
  precio_total: number;
  precio_final: number;
  monto_pendiente: number;
  monto_financiar: number;
  cuota_mensual: number;
  total_cuotas: number; // "Monto total final" del Anexo I: cuota (sin redondear) x n
};

/** Al contado no hay cuotas: el "monto a financiar" es el saldo que se paga al final. */
export function resumen(s: Pick<Socio, 'locales' | 'descuento' | 'pago_anticipado' | 'contrato_10' | 'pago_3_meses' | 'n_cuotas'> & { forma_pago?: FormaPago }, p: Parametros): Resumen {
  const precio_total = r2(s.locales.reduce((a, l) => a + (Number(l.precio) || 0), 0));
  const precio_final = r2(precio_total - (s.descuento || 0));
  const monto_pendiente = r2(precio_final - (s.pago_anticipado || 0));
  const monto_financiar = r2(monto_pendiente - (s.contrato_10 || 0) - (s.pago_3_meses || 0));
  if (s.forma_pago === 'CONTADO') return { precio_total, precio_final, monto_pendiente, monto_financiar, cuota_mensual: 0, total_cuotas: 0 };
  const cuota_mensual = cuotaMensual(monto_financiar, s.n_cuotas, p);
  const exacta = s.n_cuotas && monto_financiar > 0
    ? pmt(monto_financiar, s.n_cuotas, p.tea) + monto_financiar * p.desgravamen_mensual + p.portes_mensual : 0;
  return { precio_total, precio_final, monto_pendiente, monto_financiar, cuota_mensual,
    total_cuotas: r2(exacta * (s.n_cuotas || 0)) };
}

export type FilaCronograma = {
  n: number; vencimiento: string | null; saldo_inicial: number; amortizacion: number;
  interes: number; desgravamen: number; portes: number; cuota: number; saldo_final: number;
};

/** Vencimiento i (1..n): mismo dia que el inicio, ajustado al fin de mes (30/01 -> 29/02). */
export function vencimiento(inicioISO: string, i: number): string {
  const [y, m, d] = inicioISO.slice(0, 10).split('-').map(Number);
  const mes0 = m - 1 + (i - 1);
  const yy = y + Math.floor(mes0 / 12), mm = ((mes0 % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return `${yy}-${String(mm + 1).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

export function cronograma(monto: number, n: number | null, p: Parametros, inicio: string | null): FilaCronograma[] {
  if (!n || n < 1 || !(monto > 0)) return [];
  const t = tem(p.tea), cuotaBase = pmt(monto, n, p.tea);
  const desg = monto * p.desgravamen_mensual;
  let saldo = monto;
  const filas: FilaCronograma[] = [];
  for (let i = 1; i <= n; i++) {
    const interes = saldo * t, amort = cuotaBase - interes;
    const fila: FilaCronograma = {
      n: i, vencimiento: inicio ? vencimiento(inicio, i) : null, saldo_inicial: r2(saldo),
      amortizacion: r2(amort), interes: r2(interes), desgravamen: r2(desg), portes: r2(p.portes_mensual),
      cuota: r2(cuotaBase + desg + p.portes_mensual), saldo_final: 0,
    };
    saldo = Math.max(0, saldo - amort);
    fila.saldo_final = r2(saldo);
    filas.push(fila);
  }
  return filas;
}

// ---------------------------------------------------------------- etapas y alertas

export type Etapa = 'sin_enviar' | 'anexo_enviado' | 'anexo_firmado' | 'cita' | 'contrato_firmado';
export const ETAPAS: { id: Etapa; label: string }[] = [
  { id: 'sin_enviar', label: 'Falta enviar Anexo I' },
  { id: 'anexo_enviado', label: 'Anexo I enviado' },
  { id: 'anexo_firmado', label: 'Anexo I firmado' },
  { id: 'cita', label: 'Cita de firma programada' },
  { id: 'contrato_firmado', label: 'Contrato firmado' },
];

export function etapa(f: Firmas): Etapa {
  if (f.contrato_firmado) return 'contrato_firmado';
  if (f.programado || f.cita_contrato) return 'cita';
  if (f.anexo_firmado) return 'anexo_firmado';
  if (f.anexo_enviado) return 'anexo_enviado';
  return 'sin_enviar';
}

export const dniValido = (d: string | null) => !!d && (/^\d{8}$/.test(d) || /^[A-Z0-9]{9,12}$/.test(d));

type DosTitulares = Pick<Socio, 'conyuge_nombre' | 'conyuge_dni' | 'conyuge_cotitular' | 'cocomprador_nombre' | 'cocomprador_dni'>;
/** Segunda persona titular: el segundo titular, o el conyuge si tambien es titular. */
export function segundoTitular(s: DosTitulares): { nombre: string; dni: string | null; conyuge: boolean } | null {
  if (s.cocomprador_nombre) return { nombre: s.cocomprador_nombre, dni: s.cocomprador_dni, conyuge: false };
  if (s.conyuge_cotitular && s.conyuge_nombre) return { nombre: s.conyuge_nombre, dni: s.conyuge_dni, conyuge: true };
  return null;
}

/** Lo que impide (o pone en riesgo) generar los documentos de este socio. */
export function alertas(s: Socio, p: Parametros, hoyISO = new Date().toISOString().slice(0, 10)): string[] {
  const a: string[] = [];
  if (!dniValido(s.dni)) a.push('DNI faltante o inválido');
  if (!s.direccion) a.push('Falta dirección');
  if (!s.distrito) a.push('Falta distrito');
  if (!s.estado_civil) a.push('Falta estado civil');
  if ((s.estado_civil === 'CASADO' || s.estado_civil === 'CASADA') && (!s.conyuge_nombre || !dniValido(s.conyuge_dni)))
    a.push('Casado/a: faltan datos del cónyuge');
  if (s.cocomprador_nombre && !dniValido(s.cocomprador_dni)) a.push('Falta DNI válido del segundo titular');
  if (s.cocomprador_nombre && s.conyuge_nombre) a.push('Tiene cónyuge y segundo titular: si son esposos, deja solo el cónyuge y marca que también es titular');
  if (!s.tipo_socio) a.push('Sin tipo (socio A, B, C o comprador)');
  if (!s.locales.length) a.push('Sin locales asignados');
  if (s.locales.some(l => !l.precio)) a.push('Local con precio 0');
  if (s.locales.some(l => l.coeficiente == null)) a.push(`Local sin coeficiente: ${s.locales.filter(l => l.coeficiente == null).map(l => l.area == null ? `${l.codigo} sin área en el inventario` : `${l.codigo} (${l.area} m² sin regla)`).join(', ')}`);
  const r = resumen(s, p);
  if (r.monto_financiar < 0) a.push('Monto a financiar negativo');
  if (s.forma_pago !== 'CONTADO' && r.monto_financiar > 0 && (!s.n_cuotas || !s.inicio_cuotas)) a.push('Faltan cuotas o fecha de inicio');
  if (!s.dni_no_caduca && s.dni_caducidad && s.dni_caducidad < hoyISO) a.push('DNI vencido');
  return a;
}
