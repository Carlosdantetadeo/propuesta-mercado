import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cobradoPorMes, cobranza, contar, firmas, ocupacion, porRubro, restarDias, serie, variacion, ventas, type Foto } from '../../src/lib/indicadores/calculo';
import { firmasVacias, type Parametros, type Socio } from '../../src/lib/matriz/calculo';
import type { Pago } from '../../src/lib/matriz/pagos';

const P = { tea: 0.17, desgravamen_mensual: 0.0005, portes_mensual: 10 } as Parametros;
const foto = (fecha: string, vendidos: number, disponibles: number, bloqueados = 0): Foto =>
  ({ fecha, total: 1009, vendidos, disponibles, separados: 0, bloqueados });

test('conteo y % ocupado como el informe de diciembre (523 de 1009 = 51,8%)', () => {
  const puestos = [
    ...Array(523).fill({ estado: 'vendido' }), ...Array(419).fill({ estado: 'disponible' }), ...Array(67).fill({ estado: 'bloqueado' }),
  ];
  const c = contar(puestos);
  assert.deepEqual(c, { total: 1009, vendidos: 523, disponibles: 419, separados: 0, bloqueados: 67 });
  assert.equal(ocupacion(c), 51.8);
  assert.equal(ocupacion(foto('2026-12-03', 673, 336)), 66.7);
});

test('serie: agrega o reemplaza la foto de hoy y filtra desde la fecha', () => {
  const h = [foto('2026-12-22', 523, 419, 67), foto('2026-11-30', 680, 329), foto('2026-12-03', 673, 336)];
  const hoy = { total: 1009, vendidos: 520, disponibles: 422, separados: 0, bloqueados: 67 };
  const s = serie(h, hoy, '2026-12-23', '2026-12-01');
  assert.deepEqual(s.map(f => f.fecha), ['2026-12-03', '2026-12-22', '2026-12-23']);
  assert.equal(s[2].vendidos, 520);
  const s2 = serie(h, hoy, '2026-12-22', '2026-12-01');
  assert.deepEqual(s2.map(f => [f.fecha, f.vendidos]), [['2026-12-03', 673], ['2026-12-22', 520]]);
  const v = variacion(s)!;
  assert.equal(v.delta.vendidos, -153);
  assert.deepEqual(v.ocupacion, [66.7, 51.5]);
  assert.equal(restarDias('2026-12-23', 30), '2026-11-23');
});

test('ocupabilidad por rubro, de mayor a menor', () => {
  const r = porRubro([
    { estado: 'vendido', rubro: 'ABARROTES' }, { estado: 'disponible', rubro: 'ABARROTES' }, { estado: 'vendido', rubro: 'ABARROTES' },
    { estado: 'bloqueado', rubro: null },
  ]);
  assert.deepEqual(r.map(f => [f.rubro, f.total, f.ocupacion]), [['ABARROTES', 3, 66.7], ['Sin asignar', 1, 0]]);
});

const socio = (over: Partial<Socio> = {}): Socio => ({
  id: 's1', n_orden: 1, tipo_socio: 'A', item: null, nombre: 'SOCIO', dni: '12345678', copia_dni: true, fecha_nacimiento: null,
  dni_caducidad: null, dni_no_caduca: true, telefono: null, direccion: 'X', estado_civil: 'SOLTERO', conyuge_nombre: null,
  conyuge_dni: null, conyuge_cotitular: false, cocomprador_nombre: null, cocomprador_dni: null, forma_pago: 'CUOTAS',
  ciudad: null, distrito: 'LIMA', rubro: null, mercado_actual: null, tipo_comprador: 'COMERCIANTE', fecha_registro: null,
  aporte: 0, descuento: 0, pago_anticipado: 1000, contrato_10: 6000, pago_3_meses: 6000, fecha_pago_3_meses: null,
  n_cuotas: 60, inicio_cuotas: '2026-10-15', separacion_monto: null, separacion_fecha: null, observaciones: null, version: 1,
  locales: [{ orden: 1, codigo: 'A-1', area: 9, coeficiente: 0.00098, rubro: null, ubicacion: null, precio: 60000 }],
  firmas: firmasVacias(), pagos: [], ...over,
});
const pago = (fecha: string, concepto: Pago['concepto'], monto: number, extra: Partial<Pago> = {}): Pago => ({
  id: fecha + concepto, socio_id: 's1', fecha, concepto, cuota_n: null, monto, medio: 'DEPOSITO', operacion: null, nota: null,
  anulado: false, anulado_motivo: null, anulado_en: null, registrado_por: null, creado_en: fecha, ...extra,
});

test('firmas: avance, citas proximas y citas pasadas sin firmar', () => {
  const f = firmas([
    socio({ firmas: { ...firmasVacias(), contrato_firmado: true } }),
    socio({ firmas: { ...firmasVacias(), anexo_firmado: true, cita_contrato: '2026-12-26T15:00:00-05:00' } }),
    socio({ firmas: { ...firmasVacias(), anexo_firmado: true, cita_contrato: '2026-12-20T15:00:00-05:00' } }),
    socio(),
  ], '2026-12-23T12:00:00-05:00');
  assert.equal(f.contratos_firmados, 1);
  assert.equal(f.avance, 25);
  assert.equal(f.citas_7_dias, 1);
  assert.equal(f.citas_pasadas, 1);
  assert.deepEqual(f.por_etapa.map(e => e.n), [1, 0, 0, 2, 1]);
});

test('cobranza: cobrado, cuotas atrasadas, 2.o pago vencido y cobrado del mes', () => {
  const s = socio({
    firmas: { ...firmasVacias(), contrato_firmado: true, cita_contrato: '2026-09-01T10:00:00-05:00' },
    pagos: [pago('2026-09-01', 'FIRMA', 6000), pago('2026-10-15', 'CUOTA', 1200, { cuota_n: 1 }), pago('2026-12-02', 'OTRO', 50),
      pago('2026-12-05', 'OTRO', 999, { anulado: true })],
  });
  const c = cobranza([s], P, '2026-12-23T12:00:00-05:00');
  assert.equal(c.cobrado, 1000 + 6000 + 1200 + 50);
  assert.equal(c.segundo_vencido.personas, 1);           // cita 01/09 + 3 meses = 01/12 < hoy
  assert.equal(c.segundo_vencido.monto, 6000);
  assert.equal(c.firma_pendiente.personas, 0);
  assert.equal(c.cuotas_atrasadas.personas, 1);           // cuota 1 pagada; 2 y 3 (15/11, 15/12) vencidas
  assert.equal(c.cuotas_atrasadas.cuotas, 2);
  assert.equal(c.cobrado_mes, 50);
  const m = cobradoPorMes([s], 4, '2026-12-23T12:00:00-05:00');
  assert.deepEqual(m.map(x => [x.mes, x.monto]), [['2026-09', 6000], ['2026-10', 1200], ['2026-11', 0], ['2026-12', 50]]);
});

test('ventas: personas por tipo, valor pactado e inventario por vender', () => {
  const v = ventas([socio(), socio({ tipo_socio: 'COMPRADOR', descuento: 1000 })],
    [{ codigo: 'A-1', area: 9, precio: 60000, estado: 'vendido', rubro: null }, { codigo: 'A-2', area: 9, precio: 66000, estado: 'disponible', rubro: null }], P);
  assert.equal(v.personas.A, 1);
  assert.equal(v.personas.COMPRADOR, 1);
  assert.equal(v.valor_pactado, 119000);
  assert.equal(v.valor_lista_disponible, 66000);
  assert.equal(v.locales_asignados, 2);
});

test('conciliacion tabla de Johana vs plano: por numero de puesto, eliminado ausente coincide', async () => {
  const { conciliarTablaPlano } = await import('../../src/lib/indicadores/calculo');
  const r = conciliarTablaPlano(
    [{ codigo: 'A-1', estado: 'vendido' }, { codigo: 'V-291', estado: 'disponible' }, { codigo: 'A-5', estado: 'eliminado' }, { codigo: 'A-7', estado: 'bloqueado' }],
    [{ codigo: 'A-1', estado: 'vendido' }, { codigo: 'A-291', estado: 'vendido' }, { codigo: 'A-7', estado: 'disponible' }, { codigo: 'A-9', estado: 'disponible' }],
  );
  assert.equal(r.coinciden, 2); // A-1 y A-5 (eliminado, no esta en el plano)
  assert.deepEqual(r.diferencias, [
    { codigo: 'A-7', tabla: 'bloqueado', plano: 'disponible' },
    { codigo: 'A-9', tabla: 'no está', plano: 'disponible' },
    { codigo: 'A-291', tabla: 'disponible', plano: 'vendido' },
  ]);
});

test('conciliacion plano vs matriz y cambios por fecha', async () => {
  const { conciliarPlanoMatriz, cambiosPorFecha } = await import('../../src/lib/indicadores/calculo');
  const loc = (codigo: string) => ({ orden: 1, codigo, area: 9, coeficiente: null, rubro: null, ubicacion: null, precio: 1 });
  const r = conciliarPlanoMatriz(
    [{ codigo: 'A-1', estado: 'vendido' }, { codigo: 'A-2', estado: 'vendido' }, { codigo: 'A-3', estado: 'disponible' }],
    [{ locales: [loc('A-1'), loc('A-3')] }, { locales: [loc('A-1')] }],
  );
  assert.equal(r.locales_matriz, 3);
  assert.deepEqual(r.asignados_no_vendidos, [{ codigo: 'A-3', estado: 'disponible' }]);
  assert.deepEqual(r.vendidos_sin_asignar, ['A-2']);
  assert.deepEqual(r.asignados_dos_veces, ['A-1']);
  const c = cambiosPorFecha([
    { fecha: '2026-12-11', codigo: 'A-147', tipo: 'cambio_titular' }, { fecha: '2026-12-17', codigo: 'A-8', tipo: 'cambio_titular' },
    { fecha: '2026-12-17', codigo: 'A-30', tipo: 'bloqueado' }, { fecha: '2026-11-28', codigo: 'A-563', tipo: 'liberado' },
  ], '2026-12-01');
  assert.deepEqual(c.map(f => [f.fecha, f.total]), [['2026-12-17', 2], ['2026-12-11', 1]]);
  assert.deepEqual(c[0].por_tipo, { cambio_titular: ['A-8'], bloqueado: ['A-30'] });
});
