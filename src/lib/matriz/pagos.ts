// Pagos registrados (tabla socio_pagos, 202612210001_pagos.sql) y estado de cuenta de cada persona.
// Funciones puras: las usan la ficha de la matriz y los reportes (tests/unit/matriz.test.ts).
import { cronograma, resumen, type Parametros, type Socio } from './calculo';

export type ConceptoPago = 'FIRMA' | 'SEGUNDO' | 'CUOTA' | 'FINAL' | 'OTRO';
export type MedioPago = 'DEPOSITO' | 'TRANSFERENCIA' | 'EFECTIVO' | 'CHEQUE' | 'OTRO';
export type Pago = {
  id: string; socio_id: string; fecha: string; concepto: ConceptoPago; cuota_n: number | null; monto: number;
  medio: MedioPago; operacion: string | null; nota: string | null;
  anulado: boolean; anulado_motivo: string | null; anulado_en: string | null; registrado_por: string | null; creado_en: string;
};
export type PagoNuevo = Pick<Pago, 'socio_id' | 'fecha' | 'concepto' | 'cuota_n' | 'monto' | 'medio' | 'operacion' | 'nota'>;

export const MEDIOS: { id: MedioPago; label: string }[] = [
  { id: 'DEPOSITO', label: 'Depósito' }, { id: 'TRANSFERENCIA', label: 'Transferencia' }, { id: 'EFECTIVO', label: 'Efectivo' },
  { id: 'CHEQUE', label: 'Cheque' }, { id: 'OTRO', label: 'Otro' },
];

/** Conceptos que aplican segun la forma de pago (al contado no hay 2.o pago ni cuotas). */
export function conceptos(s: Pick<Socio, 'forma_pago' | 'tipo_socio'>, pct: number): { id: ConceptoPago; label: string }[] {
  return s.forma_pago === 'CONTADO'
    ? [{ id: 'FIRMA', label: `Pago ${pct * 2}% a la firma` }, { id: 'FINAL', label: 'Pago final' }, { id: 'OTRO', label: 'Otro abono' }]
    : [{ id: 'FIRMA', label: `Pago a la firma (${pct}%)` }, { id: 'SEGUNDO', label: `2.º pago (${pct}%, máx. 3 meses)` },
       { id: 'CUOTA', label: 'Cuota mensual' }, { id: 'OTRO', label: 'Otro abono' }];
}
export const etiquetaConcepto = (c: ConceptoPago, n?: number | null) =>
  ({ FIRMA: 'Pago a la firma', SEGUNDO: '2.º pago', CUOTA: `Cuota N° ${n ?? ''}`, FINAL: 'Pago final', OTRO: 'Otro abono' }[c]);

const r2 = (n: number) => Math.round((n || 0) * 100) / 100;

export type EstadoCuenta = {
  /** lo que la persona debe pagar en total (incluye intereses de las cuotas) */
  total_a_pagar: number;
  /** pago anticipado de la ficha + pagos registrados no anulados */
  total_pagado: number;
  saldo: number;
  firma: { debe: number; pagado: number; completo: boolean };
  segundo: { debe: number; pagado: number; completo: boolean };
  final: { debe: number; pagado: number; completo: boolean };
  otros: number;
  cuotas: {
    n: number; cuota: number; pagadas: number; pagado: number;
    vencidas: number;            // cuotas con vencimiento <= hoy
    atrasadas: number;           // vencidas que aun no estan pagadas
    monto_atrasado: number;
    siguiente: { n: number; vencimiento: string; monto: number } | null; // primera cuota no pagada
  };
};

/** Estado de cuenta a la fecha `hoyISO`. Las cuotas se cuentan pagadas por N° de cuota (cuota_n). */
export function estadoCuenta(s: Socio, pagos: Pago[], p: Parametros, hoyISO = new Date().toISOString()): EstadoCuenta {
  const hoy = hoyISO.slice(0, 10);
  const r = resumen(s, p);
  const vivos = pagos.filter(x => !x.anulado);
  const suma = (c: ConceptoPago) => r2(vivos.filter(x => x.concepto === c).reduce((a, x) => a + x.monto, 0));
  const contado = s.forma_pago === 'CONTADO';
  const tramo = (debe: number, pagado: number) => ({ debe: r2(debe), pagado, completo: debe <= 0 || pagado >= debe - 0.005 });

  const firma = tramo(contado ? s.contrato_10 + s.pago_3_meses : s.contrato_10, suma('FIRMA'));
  const segundo = tramo(contado ? 0 : s.pago_3_meses, suma('SEGUNDO'));
  const final = tramo(contado ? r.monto_financiar : 0, suma('FINAL'));

  const crono = contado ? [] : cronograma(r.monto_financiar, s.n_cuotas, p, s.inicio_cuotas);
  const porCuota = new Map<number, number>();
  for (const x of vivos) if (x.concepto === 'CUOTA' && x.cuota_n) porCuota.set(x.cuota_n, (porCuota.get(x.cuota_n) ?? 0) + x.monto);
  const pagada = (n: number, monto: number) => (porCuota.get(n) ?? 0) >= monto - 0.005;
  const vencidas = crono.filter(f => f.vencimiento && f.vencimiento <= hoy);
  const atrasadas = vencidas.filter(f => !pagada(f.n, f.cuota));
  const sig = crono.find(f => !pagada(f.n, f.cuota));

  const total_a_pagar = r2(s.pago_anticipado + firma.debe + segundo.debe + final.debe + (contado ? 0 : r.total_cuotas));
  const total_pagado = r2(s.pago_anticipado + vivos.reduce((a, x) => a + x.monto, 0));
  return {
    total_a_pagar, total_pagado, saldo: r2(Math.max(0, total_a_pagar - total_pagado)),
    firma, segundo, final, otros: suma('OTRO'),
    cuotas: {
      n: crono.length, cuota: r.cuota_mensual, pagadas: crono.filter(f => pagada(f.n, f.cuota)).length, pagado: suma('CUOTA'),
      vencidas: vencidas.length, atrasadas: atrasadas.length,
      monto_atrasado: r2(atrasadas.reduce((a, f) => a + f.cuota - Math.min(f.cuota, porCuota.get(f.n) ?? 0), 0)),
      siguiente: sig ? { n: sig.n, vencimiento: sig.vencimiento ?? '', monto: r2(sig.cuota - Math.min(sig.cuota, porCuota.get(sig.n) ?? 0)) } : null,
    },
  };
}

/** Monto sugerido al elegir un concepto en el formulario (lo que falta de ese tramo). */
export function montoSugerido(e: EstadoCuenta, c: ConceptoPago): { monto: number; cuota_n: number | null } {
  if (c === 'FIRMA') return { monto: r2(Math.max(0, e.firma.debe - e.firma.pagado)), cuota_n: null };
  if (c === 'SEGUNDO') return { monto: r2(Math.max(0, e.segundo.debe - e.segundo.pagado)), cuota_n: null };
  if (c === 'FINAL') return { monto: r2(Math.max(0, e.final.debe - e.final.pagado)), cuota_n: null };
  if (c === 'CUOTA') return e.cuotas.siguiente ? { monto: e.cuotas.siguiente.monto, cuota_n: e.cuotas.siguiente.n } : { monto: 0, cuota_n: null };
  return { monto: 0, cuota_n: null };
}
