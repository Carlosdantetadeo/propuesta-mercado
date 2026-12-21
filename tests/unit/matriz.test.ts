import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alertas, cronograma, cuotaMensual, etapa, firmasVacias, resumen, vencimiento, type Parametros, type Socio } from '../../src/lib/matriz/calculo';

const P = { tea: 0.17, desgravamen_mensual: 0.0005, portes_mensual: 10 } as Parametros;

test('cuota igual al simulador, a la matriz y a la funcion SQL', () => {
  assert.equal(cuotaMensual(60000, 60, P), 1492.83);
  assert.equal(cuotaMensual(134800, 60, P), 3341.42);
  assert.equal(cuotaMensual(41000, 60, P), 1023.27);
  assert.equal(cuotaMensual(42000, 72, P), 937.52);
  assert.equal(cuotaMensual(0, 60, P), 0);
});

test('resumen del contrato de ejemplo (Anexo I)', () => {
  const r = resumen({
    locales: [66000, 55000, 55000].map((precio, i) => ({ orden: i + 1, codigo: `A-${i}`, area: 9, coeficiente: 0.00098, rubro: null, ubicacion: null, precio })),
    descuento: 7500, pago_anticipado: 1500, contrato_10: 15350, pago_3_meses: 16850, n_cuotas: 60,
  }, P);
  assert.deepEqual(r, { precio_total: 176000, precio_final: 168500, monto_pendiente: 167000,
    monto_financiar: 134800, cuota_mensual: 3341.42, total_cuotas: 200485.15 });
});

test('cronograma: primera fila y fechas como el contrato', () => {
  const c = cronograma(134800, 60, P, '2028-01-30');
  assert.equal(c.length, 60);
  assert.deepEqual([c[0].amortizacion, c[0].interes, c[0].desgravamen, c[0].cuota, c[0].saldo_final], [1488.76, 1775.26, 67.4, 3341.42, 133311.24]);
  assert.deepEqual(c.slice(0, 3).map(f => f.vencimiento), ['2028-01-30', '2028-02-29', '2028-03-30']);
  assert.equal(c[59].saldo_final, 0);
  assert.equal(vencimiento('2028-01-31', 2), '2028-02-29');
  assert.equal(vencimiento('2028-11-30', 3), '2029-01-30');
});

test('etapas y alertas', () => {
  const f = firmasVacias();
  assert.equal(etapa(f), 'sin_enviar');
  assert.equal(etapa({ ...f, anexo_enviado: true, anexo_firmado: true }), 'anexo_firmado');
  assert.equal(etapa({ ...f, cita_contrato: '2026-12-23T15:00:00-05:00' }), 'cita');
  const s = { nombre: 'X', dni: '1234', estado_civil: 'CASADO', conyuge_nombre: null, conyuge_dni: null, locales: [],
    descuento: 0, pago_anticipado: 0, contrato_10: 0, pago_3_meses: 0, n_cuotas: 60, tipo_socio: null,
    dni_no_caduca: false, dni_caducidad: '2020-01-01', direccion: null, distrito: null, inicio_cuotas: null } as unknown as Socio;
  const a = alertas(s, P, '2026-12-18');
  for (const esperado of ['DNI faltante o inválido', 'Casado/a: faltan datos del cónyuge', 'Sin locales asignados', 'DNI vencido', 'Falta dirección'])
    assert.ok(a.includes(esperado), esperado);
});

// ------------------------------------------------------------------ reportes
import { aCSV, reporte, reporteCobranza, reporteCronograma, reporteLocales, reporteMatriz, reportePagos, reporteResumen } from '../../src/lib/matriz/reportes';
import { estadoCuenta, montoSugerido, type Pago } from '../../src/lib/matriz/pagos';

const loc = (codigo: string, precio: number) => ({ orden: 1, codigo, area: 9, coeficiente: 0.00098, rubro: null, ubicacion: 'CENTRO', precio });
const persona = (n: number, tipo: Socio['tipo_socio'], extra: Partial<Socio> = {}): Socio => ({
  id: `${tipo}${n}`, n_orden: n, tipo_socio: tipo, item: null, nombre: `PERSONA ${tipo} ${n}`, dni: '12345678', copia_dni: true,
  fecha_nacimiento: null, dni_caducidad: null, dni_no_caduca: true, telefono: '999', direccion: 'CALLE 1', estado_civil: 'SOLTERO',
  conyuge_nombre: null, conyuge_dni: null, conyuge_cotitular: false, cocomprador_nombre: null, cocomprador_dni: null, forma_pago: 'CUOTAS', ciudad: 'LIMA',
  distrito: 'COMAS', rubro: 'FRUTAS', mercado_actual: null, tipo_comprador: 'COMERCIANTE', fecha_registro: null, aporte: 0, descuento: 0,
  pago_anticipado: 1000, contrato_10: 6000, pago_3_meses: 7000, fecha_pago_3_meses: null, n_cuotas: 2, inicio_cuotas: '2028-01-30',
  separacion_monto: null, separacion_fecha: null, observaciones: null, version: 1, locales: [loc(`A-${n}0`, 60000)], firmas: firmasVacias(), ...extra,
});
const LISTA = [
  persona(2, 'COMPRADOR', { contrato_10: 12000, pago_3_meses: 13000, pagos: [{ id: 'p1', socio_id: 'COMPRADOR2', fecha: '2026-11-10', concepto: 'FIRMA', cuota_n: null, monto: 12000, medio: 'DEPOSITO', operacion: '1', nota: null, anulado: false, anulado_motivo: null, anulado_en: null, registrado_por: null, creado_en: '2026-11-10T16:00:00Z' }], firmas: { ...firmasVacias(), cita_contrato: '2026-11-10T15:00:00Z', contrato_firmado: true } }),
  persona(1, 'COMPRADOR', { forma_pago: 'CONTADO', n_cuotas: null, inicio_cuotas: null, firmas: { ...firmasVacias(), cita_contrato: '2026-12-01T10:00:00Z' } }),
  persona(9, 'A', { locales: [loc('A-9', 60000), loc('A-11', 50000)], firmas: { ...firmasVacias(), cita_contrato: '2026-12-15T10:00:00Z' } }),
  persona(3, 'B', { inicio_cuotas: '2028-02-15' }),
];
const P2 = { ...P, moneda: 'USD' } as Parametros;

test('reporte matriz: socios primero, n-C, y % de cada pago segun categoria', () => {
  const f = reporteMatriz(LISTA, P2);
  assert.ok(!f[0].some(c => String(c).includes('10%')), 'los titulos ya no dicen 10%');
  assert.deepEqual(f.slice(1).map(x => [x[0], x[20]]), [['3', '10%'], ['9', '10%'], ['1-C', '20%'], ['2-C', '20%']]);
  assert.equal(f[3][13], 'AL CONTADO');
});

test('reporte resumen: una fila por categoria presente mas el total', () => {
  const f = reporteResumen(LISTA, P2);
  const filas = f.filter(x => typeof x[1] === 'number');
  assert.deepEqual(filas.map(x => [x[0], x[1], x[2]]), [['Socio A', 1, 2], ['Socio B', 1, 1], ['Comprador', 2, 2], ['TOTAL', 4, 5]]);
  assert.equal(filas.at(-1)![5], 290000); // vendido
  assert.equal(filas.at(-1)![17], 1); // al contado
  assert.equal(filas.at(-1)![13], 1000 * 4 + 12000); // cobrado: anticipados + pago registrado de 2-C
});

test('reporte cobranza: lo mas urgente primero, con lo pagado de cada tramo', () => {
  const f = reporteCobranza(LISTA, P2, '2026-12-20T12:00:00Z');
  const filas = f.slice(1).filter(x => x.length > 2);
  // 1-C firmo (cita 01/12) al contado sin pagar; 2-C firmo y pago la firma; 9 cita 15/12; 3 sin cita
  assert.deepEqual(filas.map(x => [x[0], x[9], x[10], x[14], x.at(-1)]), [
    ['9', 6000, '15/03/2027', 85, 'Falta el pago a la firma'],
    ['1-C', 13000, '', '', 'Falta el pago a la firma'], // al contado: 6000 + 7000 a la firma
    ['3', 6000, '', '', 'Sin fecha de firma'],
    ['2-C', 0, '10/02/2027', 52, 'Al día'],
  ]);
});

test('estado de cuenta: tramos, cuotas por numero, atrasos y anulados', () => {
  const pago = (concepto: Pago['concepto'], monto: number, extra: Partial<Pago> = {}): Pago => ({ id: Math.random().toString(), socio_id: 'x',
    fecha: '2027-01-10', concepto, cuota_n: null, monto, medio: 'DEPOSITO', operacion: null, nota: null, anulado: false, anulado_motivo: null,
    anulado_en: null, registrado_por: null, creado_en: '2027-01-10T10:00:00Z', ...extra });
  const s = persona(5, 'A', { n_cuotas: 3, inicio_cuotas: '2028-01-30' }); // financia 60000-1000-6000-7000 = 46000
  const cuota = cuotaMensual(46000, 3, P2);
  const pagos = [pago('FIRMA', 6000), pago('SEGUNDO', 3000), pago('SEGUNDO', 4000, { anulado: true, anulado_motivo: 'duplicado' }),
    pago('CUOTA', cuota, { cuota_n: 1 }), pago('CUOTA', 100, { cuota_n: 2 })];
  const e = estadoCuenta(s, pagos, P2, '2028-03-01'); // vencieron la 1 (30/01) y la 2 (29/02)
  assert.deepEqual([e.firma.completo, e.segundo.pagado, e.segundo.completo], [true, 3000, false]);
  assert.equal(e.total_pagado, Math.round((1000 + 6000 + 3000 + cuota + 100) * 100) / 100); // el anulado no suma
  assert.deepEqual([e.cuotas.vencidas, e.cuotas.pagadas, e.cuotas.atrasadas], [2, 1, 1]);
  assert.equal(e.cuotas.monto_atrasado, Math.round((cuota - 100) * 100) / 100);
  assert.equal(e.cuotas.siguiente!.n, 2);
  assert.equal(e.cuotas.siguiente!.monto, Math.round((cuota - 100) * 100) / 100);
  assert.deepEqual(montoSugerido(e, 'SEGUNDO'), { monto: 4000, cuota_n: null });
  assert.deepEqual(montoSugerido(e, 'CUOTA').cuota_n, 2);
  const k = estadoCuenta(persona(6, 'COMPRADOR', { forma_pago: 'CONTADO', n_cuotas: null }), [pago('FIRMA', 13000), pago('FINAL', 46000)], P2, '2027-01-11');
  assert.deepEqual([k.firma.debe, k.firma.completo, k.final.debe, k.final.completo, k.saldo, k.cuotas.n], [13000, true, 46000, true, 0, 0]);
  const f = reportePagos([{ ...s, pagos }]);
  assert.equal(f.filter(x => x[9] === 'ANULADO').length, 1);
  assert.equal(f.at(-2)![5], Math.round((6000 + 3000 + cuota + 100) * 100) / 100);
});

test('reporte cronograma: suma por mes y por categoria; contado no suma', () => {
  const f = reporteCronograma(LISTA, P2);
  assert.deepEqual(f[0].slice(0, 6), ['Mes', 'Personas que pagan', 'Total cuotas del mes', 'Cuotas Socio A', 'Cuotas Socio B', 'Cuotas Comprador']);
  const meses = f.slice(1).filter(x => x.length > 1);
  assert.deepEqual(meses.map(x => [x[0], x[1]]), [['01/2028', 2], ['02/2028', 3], ['03/2028', 1]]);
  const total = meses.reduce((a, x) => a + (x[2] as number), 0);
  assert.equal(Math.round(total * 100) / 100, meses.at(-1)!.at(-1));
});

test('reporte locales: orden natural de puestos, titular y total', () => {
  const f = reporteLocales(LISTA);
  assert.deepEqual(f.slice(1, 6).map(x => [x[0], x[6]]), [['A-9', '9'], ['A-10', '1-C'], ['A-11', '9'], ['A-20', '2-C'], ['A-30', '3']]);
  assert.equal(f.at(-1)![5], 290000);
});

test('csv: BOM, punto y coma y comillas; nombre del archivo con fecha', () => {
  assert.equal(aCSV([['a;b', 'c"d', 1], ['x']]), '\uFEFF"a;b";"c""d";1\r\nx');
  assert.equal(reporte('firmas', LISTA, P2, '2026-12-20T00:00:00Z').archivo, 'reporte-firmas-2026-12-20.csv');
});

test('fecha pago 3 meses: cita (hora de Lima) + 3 meses; sin cita usa la fecha de firma', async () => {
  const { fechaPago3MesesDoc, diaLima } = await import('../../src/lib/documentos/datos');
  assert.equal(diaLima('2026-12-23T01:00:00+00:00'), '2026-12-22'); // 20:00 en Lima
  assert.equal(fechaPago3MesesDoc('2026-12-22T15:00:00-05:00', '2026-12-01'), '2027-03-22');
  assert.equal(fechaPago3MesesDoc(null, '2026-11-30'), '2027-02-28');
});
