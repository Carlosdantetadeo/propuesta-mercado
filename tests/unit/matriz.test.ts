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
