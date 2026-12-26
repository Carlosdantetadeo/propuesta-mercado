// Carga desde las hojas de Drive (docs/MAPEO.md). Datos INVENTADOS: el repositorio es publico.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { codigoPuesto, leerDnis, leerFechas, leerHoja, partirNombre, type Hoja } from '../../src/lib/carga/hoja';
import { comparar, type Actual } from '../../src/lib/carga/comparar';
import { informe, ocultar } from '../../src/lib/carga/informe';

const hashear = (t: string) => createHash('sha256').update(t).digest('hex');

// Arma una hoja con la misma forma que la real: titulo, encabezado en la fila 3 (con bloques), subencabezado
// "LOCAL n" en la fila 4, datos desde la fila 6 y fila de TOTALES al final.
function armar(hoja: Hoja, datos: Record<string, unknown>[]) {
  const n = hoja === 'SOCIOS' ? 6 : 5;
  const enc: string[] = ['Nº ORDEN'];
  if (hoja === 'SOCIOS') enc.push('TIPO DE SOCIO', '', '', 'ITEM', 'PENDIENTES  LETRA DE CAMBIO');
  enc.push('NOMBRES Y APELLIDOS', 'DNI', 'COPIA DE DNI', 'FECHA DE NACIMIENTO', 'FECHA DE CADUCIDAD', 'TELEF');
  if (hoja === 'SOCIOS') enc.push('SE ENVIO INF ANEXO 1', 'FIRMO ANEXO 1', 'SOCIO CONTACTADO', 'PENDIENTE FIRMA DE CONTRATO FECHA Y HORA',
    'OBSERVACIONES', 'MENSAJE POR WSP', 'PROGRAMACION', 'FIRMÓ CONTRATO', 'FIRMÓ CONTRATO AL CONTADO');
  enc.push('DIRECCIÓN', 'ESTADO CIVIL', 'CIUDAD', 'DISTRITO');
  if (hoja === 'SOCIOS') enc.push('MERCADO MAYORISTA');
  enc.push('RUBRO');
  if (hoja === 'SOCIOS') enc.push('FECHA');
  enc.push('STATUS /PAGOS', 'TIPO DE COMPRADOR');
  if (hoja === 'COMPRADORES') enc.push('CONSTANCIA DE SEPARACIÓN FIRMADA', 'DEPOSITO DEL 20%', 'FECHA DE DEPÓSITO', 'FIRMA DE CONTRATO', 'NOTARIA');
  const numeracion = enc.length;
  enc.push('NUMERACIÓN', ...Array(3 * n).fill(''));
  const precios = enc.length;
  enc.push('PRECIO IGV INCLUIDO $', ...Array(n).fill(''));
  const p = hoja === 'SOCIOS' ? '10%' : '20%';
  enc.push('DESCUENTOS', 'PRECIO FINAL', 'PAGO ANTICIPADO $', 'MONTO PENDIENTE', `CONTRATO ${p}`);
  if (hoja === 'SOCIOS') enc.push('PAGÓ 10%', 'PAGÓ PUESTOS AL CONTADO 10%', 'MAX. 3 MESES 10%', 'PAGÓ 10% MAX. 3 MESES', 'FECHA PAGO. 3 MESES 10%');
  else enc.push('MAX. 3 MESES 20%', 'PAGO FECHA MAX. 3 MESES 20%');
  enc.push('MONTO A FINANCIAR', 'N. CUOTAS', 'INICIO PAGO CUOTAS', 'MONTO CUOTAS', 'Nº ORDEN');
  const sub = enc.map(() => '');
  for (let k = 0; k < n; k++) sub[numeracion + 3 * k] = `LOCAL ${k + 1}`;
  const filas: unknown[][] = [[new Date()], ['TITULO'], enc, sub, enc.map(() => null)];
  for (const d of datos) {
    const r: unknown[] = enc.map(() => null);
    for (const [k, v] of Object.entries(d)) {
      const m = /^(LOCAL|PRECIO) (\d)$/.exec(k);
      if (m) r[(m[1] === 'LOCAL' ? numeracion + 3 * (Number(m[2]) - 1) : precios + Number(m[2]) - 1)] = v;
      else if (k === 'TIPO') r[1 + 'ABC'.indexOf(String(v))] = 'X';
      else { const i = enc.indexOf(k); assert.ok(i >= 0, `columna ${k}`); r[i] = v; }
    }
    filas.push(r);
  }
  filas.push(['TOTALES']);
  return filas;
}

const base = { 'TIPO DE COMPRADOR': 'COMERCIANTE', 'N. CUOTAS': 60, 'INICIO PAGO CUOTAS': new Date(Date.UTC(2028, 0, 30)) };

test('valores: DNI con ceros y letra O, fechas día/mes y mes/día, códigos de puesto, nombres dobles', () => {
  assert.deepEqual(leerDnis(1234567), ['01234567']);
  assert.deepEqual(leerDnis('O7654321'), ['07654321']);
  assert.deepEqual(leerDnis('40000001 Y 40000002'), ['40000001', '40000002']);
  assert.deepEqual(leerFechas('05/03/2030'), ['2030-03-05']);
  assert.deepEqual(leerFechas('9/28/2026', true), ['2026-09-28']);
  assert.deepEqual(leerFechas('2031-01-23 y 18/05/2030'), ['2031-01-23', '2030-05-18']);
  assert.deepEqual(leerFechas('31/02/2030'), []);
  assert.equal(codigoPuesto('a795'), 'A-795');
  assert.equal(codigoPuesto(' V-22 '), 'V-22');
  assert.equal(codigoPuesto(135), null);
  assert.deepEqual(partirNombre('ROSA QUISPE LOPEZ Y LUIS CAMPOS VEGA'), ['ROSA QUISPE LOPEZ', 'LUIS CAMPOS VEGA']);
  assert.equal(partirNombre('ROSA Y LUIS'), null);
});

test('hoja de socios: ficha completa, pagos, dos titulares y casos que van a revisión', () => {
  const filas = armar('SOCIOS', [
    { ...base, 'Nº ORDEN': 1, TIPO: 'A', ITEM: 1, 'NOMBRES Y APELLIDOS': '  rosa  quispe lopez ', DNI: 4000001, 'COPIA DE DNI': 'SI',
      'FECHA DE CADUCIDAD': 'NO CADUCA', TELEF: '987 654 321', 'FIRMO ANEXO 1': 'SI', 'FIRMÓ CONTRATO': 'OK', 'ESTADO CIVIL': 'SOLTERA',
      CIUDAD: 'LIMA - LIMA', FECHA: '9/28/2026', 'STATUS /PAGOS': 1500, 'LOCAL 1': 'A795', 'PRECIO 1': 66000, 'LOCAL 2': 'A-796', 'PRECIO 2': 55000,
      DESCUENTOS: 5000, 'PAGO ANTICIPADO $': 1500, 'CONTRATO 10%': 10000, 'PAGÓ 10%': 'OK', 'MAX. 3 MESES 10%': 11000,
      'PENDIENTE FIRMA DE CONTRATO FECHA Y HORA': new Date(Date.UTC(2026, 11, 20, 15, 0)) },
    { ...base, 'Nº ORDEN': 2, TIPO: 'B', 'NOMBRES Y APELLIDOS': 'JORGE CASTRO RIOS Y LUZ MARINA VARGAS LEON', DNI: '40000002 Y 40000003',
      'ESTADO CIVIL': 'CASADOS', 'LOCAL 1': 'V-10', 'PRECIO 1': 55000, 'PAGÓ 10%': 'OK', 'CONTRATO 10%': 5000 },
    { ...base, 'Nº ORDEN': 3, 'NOMBRES Y APELLIDOS': 'PEDRO SALAS Y ORTIZ', DNI: 40000004, 'LOCAL 1': 135, 'PRECIO 1': 55000 },
    { ...base, 'Nº ORDEN': 4, TIPO: 'C', 'NOMBRES Y APELLIDOS': 'MARIA PAREDES SOTO', DNI: 40000005, 'LOCAL 1': 'A-1', 'PRECIO 1': 55000 },
    { ...base, 'Nº ORDEN': 5, TIPO: 'C', 'NOMBRES Y APELLIDOS': 'YURI FLORES MENDOZA', DNI: 40000006, 'LOCAL 1': 'A-1', 'PRECIO 1': 55000,
      'TIPO DE COMPRADOR': 'INVERSIONISTA', 'COPIA DE DNI': 'SE SOLICITO POR WS' },
  ]);
  const l = leerHoja('SOCIOS', filas, hashear);
  assert.equal(l.error, null);
  assert.equal(l.leidas, 5);
  const [f1, f2, f3, f4, f5] = l.fichas;
  assert.equal(f1.socio.nombre, 'ROSA QUISPE LOPEZ');
  assert.equal(f1.socio.dni, '04000001');
  assert.equal(f1.socio.tipo_socio, 'A');
  assert.equal(f1.socio.dni_no_caduca, true);
  assert.equal(f1.socio.telefono, '987654321');
  assert.equal(f1.socio.ciudad, 'LIMA');
  assert.equal(f1.socio.fecha_registro, '2026-09-28');
  assert.equal(f1.socio.separacion_monto, null);   // en socios STATUS /PAGOS no se carga
  assert.deepEqual(f1.locales, [{ orden: 1, puesto_codigo: 'A-795', precio: 66000 }, { orden: 2, puesto_codigo: 'A-796', precio: 55000 }]);
  assert.equal(f1.firmas.contrato_firmado, true);
  assert.equal(f1.firmas.cita_contrato, '2026-12-20T15:00:00-05:00');
  assert.deepEqual(f1.pagos, [{ concepto: 'FIRMA', monto: 10000, fecha: '2026-12-20', nota: 'Carga desde hoja: PAGO 10%' }]);
  assert.equal(f1.bloqueada, false);
  // dos titulares casados: cónyuge cotitular, estado civil del titular vacío con aviso
  assert.equal(f2.socio.nombre, 'JORGE CASTRO RIOS');
  assert.deepEqual(f2.segunda, { rol: 'CONYUGE', nombre: 'LUZ MARINA VARGAS LEON', dni: '40000003' });
  assert.equal(f2.socio.estado_civil, null);
  assert.equal(f2.pagos.length, 0);   // "OK" sin fecha de firma: no se inventa la fecha
  assert.ok(l.problemas.some(p => p.n_orden === 2 && /no hay fecha/.test(p.motivo) && !p.bloquea));
  // " Y " con un solo DNI y código sin letra: revisión
  assert.equal(f3.bloqueada, true);
  // un puesto en dos fichas: ninguna se carga
  assert.equal(f4.bloqueada, true);
  assert.equal(f5.bloqueada, true);
  assert.equal(f5.socio.tipo_comprador, 'INVERSOR');
  assert.ok(l.problemas.some(p => p.n_orden === 5 && p.columna === 'COPIA DE DNI' && p.gravedad === 'REVISION'));
  // mismo contenido, mismo hash
  assert.equal(leerHoja('SOCIOS', filas, hashear).fichas[0].hash, f1.hash);
  // si la firma del contrato todavia no llega, el pago no se registra con fecha futura
  const antes = leerHoja('SOCIOS', filas, hashear, undefined, '2026-12-01');
  assert.equal(antes.fichas[0].pagos.length, 0);
  assert.ok(antes.problemas.some(p => p.n_orden === 1 && /todavía no llega/.test(p.motivo)));
});

test('hoja de compradores: N° con -C, firma de contrato como fecha y depósito del 20% como pago', () => {
  const l = leerHoja('COMPRADORES', armar('COMPRADORES', [
    { ...base, 'Nº ORDEN': '1-C', 'NOMBRES Y APELLIDOS': 'EDWAR RAMOS DIAZ', DNI: 40000011, 'TIPO DE COMPRADOR': 'INVERSIONISTA',
      'FIRMA DE CONTRATO': new Date(Date.UTC(2026, 10, 5)), 'DEPOSITO DEL 20%': 13200, 'FECHA DE DEPÓSITO': 'OK',
      'LOCAL 1': 'C-1012', 'PRECIO 1': 71000, 'STATUS /PAGOS': 1000, 'CONTRATO 20%': 13200, TELEF: '987-654321' },
  ]), hashear);
  assert.equal(l.error, null);
  const f = l.fichas[0];
  assert.equal(f.socio.n_orden, 1);
  assert.equal(f.socio.tipo_socio, 'COMPRADOR');
  assert.equal(f.socio.tipo_comprador, 'INVERSOR');
  assert.equal(f.firmas.contrato_firmado, true);
  assert.equal(f.socio.contrato_10, 13200);
  assert.equal(f.socio.separacion_monto, 1000);
  assert.equal(f.socio.telefono, '987654321');
  assert.deepEqual(f.pagos, [{ concepto: 'FIRMA', monto: 13200, fecha: '2026-11-05', nota: 'Carga desde hoja: DEPOSITO DEL 20%' }]);
});

test('encabezado renombrado o bloque de locales distinto: se cancela toda la hoja', () => {
  const filas = armar('COMPRADORES', [{ ...base, 'Nº ORDEN': '1-C', 'NOMBRES Y APELLIDOS': 'EDWAR RAMOS DIAZ' }]);
  const malo = filas.map(r => [...r]);
  malo[2][malo[2].indexOf('DNI')] = 'DOCUMENTO';
  assert.match(leerHoja('COMPRADORES', malo, hashear).error ?? '', /Falta el encabezado "DNI"/);
  assert.match(leerHoja('SOCIOS', filas, hashear).error ?? '', /Falta el encabezado/);
});

test('comparar: nueva, modificada, sin cambios, revisión por titular distinto, conserva datos inválidos y no duplica pagos', () => {
  const filas = armar('SOCIOS', [
    { ...base, 'Nº ORDEN': 1, TIPO: 'A', 'NOMBRES Y APELLIDOS': 'ROSA QUISPE LOPEZ', DNI: 'NO TIENE', 'LOCAL 1': 'A-795', 'PRECIO 1': 66000 },
    { ...base, 'Nº ORDEN': 2, TIPO: 'A', 'NOMBRES Y APELLIDOS': 'LUIS CAMPOS VEGA', DNI: 40000002, 'LOCAL 1': 'A-797', 'PRECIO 1': 66000 },
    { ...base, 'Nº ORDEN': 3, TIPO: 'A', 'NOMBRES Y APELLIDOS': 'PEDRO SALAS ORTIZ', DNI: 40000003 },
    { ...base, 'Nº ORDEN': 4, TIPO: 'A', 'NOMBRES Y APELLIDOS': 'MARIA PAREDES SOTO', DNI: 40000004, 'LOCAL 1': 'A-900', 'PRECIO 1': 66000,
      'PAGÓ 10%': 9000, 'PENDIENTE FIRMA DE CONTRATO FECHA Y HORA': new Date(Date.UTC(2026, 11, 1)) },
  ]);
  const l = leerHoja('SOCIOS', filas, hashear);
  const comun = (n: number, nombre: string, dni: string | null, extra: Partial<Actual> = {}): Actual => ({
    ...l.fichas[0].socio, id: `id-${n}`, n_orden: n, nombre, dni, tipo_socio: 'A', conyuge_nombre: null, conyuge_dni: null, conyuge_cotitular: false,
    cocomprador_nombre: null, cocomprador_dni: null, firmas: { ...l.fichas[0].firmas }, locales: [], pagos: [], ...extra,
  });
  const actuales: Actual[] = [
    comun(1, 'ROSA QUISPE LOPEZ', '40000001', { locales: [{ orden: 1, puesto_codigo: 'A-795', precio: 66000 }] }),
    comun(2, 'LUIS CAMPOS VEGA', '40000002', { locales: [{ orden: 1, puesto_codigo: 'A-796', precio: 66000 }] }),
    comun(3, 'JORGE CASTRO RIOS', '40000003'),
    comun(4, 'MARIA PAREDES SOTO', '40000004', { locales: [{ orden: 1, puesto_codigo: 'A-900', precio: 66000 }], pagos: [{ concepto: 'FIRMA', monto: 9500 }] }),
    comun(9, 'SOCIO QUE YA NO ESTA', null),
  ];
  const r = comparar([l], actuales, new Set(['A-795', 'A-796', 'A-797', 'A-900']));
  const de = (n: number) => r.find(x => x.n_orden === n)!;
  assert.equal(de(1).estado, 'SIN_CAMBIOS');              // DNI inválido en la hoja: se conserva el de la matriz
  assert.deepEqual(de(1).conservados, ['dni']);
  assert.equal(de(2).estado, 'MODIFICADA');
  assert.deepEqual(de(2).cambios.map(c => c.campo), ['locales']);
  assert.equal(de(3).estado, 'REVISION');                  // otra persona con el mismo N°
  assert.equal(de(4).pagos_nuevos.length, 0);              // ya hay pago de la firma: no se duplica
  assert.ok(de(4).problemas.some(p => p.columna === 'PAGOS'));
  assert.equal(de(9).estado, 'NO_ESTA_EN_HOJA');
  // un puesto que ya es de otra ficha (y la otra lo conserva): revisión
  const r2 = comparar([l], [...actuales.slice(0, 1), comun(7, 'OTRA PERSONA DISTINTA', null, { locales: [{ orden: 1, puesto_codigo: 'A-797', precio: 1 }] })], new Set(['A-795', 'A-797', 'A-900']));
  assert.equal(r2.find(x => x.n_orden === 2)!.estado, 'REVISION');
  // el informe no muestra nombres ni DNI completos
  const md = informe([l], r, { fecha: '2026-12-23', conBase: true });
  assert.doesNotMatch(md, /ROSA|QUISPE|40000002/);
  assert.equal(ocultar('nombre', 'ROSA QUISPE LOPEZ'), 'R. Q. L.');
  assert.equal(ocultar('dni', '40000002'), '•••••002');
});

test('comparar compradores: no borra lo que esa hoja no trae (observaciones, Anexo I, ítem)', () => {
  const l = leerHoja('COMPRADORES', armar('COMPRADORES', [
    { ...base, 'Nº ORDEN': '1-C', 'NOMBRES Y APELLIDOS': 'EDWAR RAMOS DIAZ', DNI: 40000011, 'LOCAL 1': 'C-1012', 'PRECIO 1': 71000 },
  ]), hashear);
  const f = l.fichas[0];
  const actual: Actual = { ...f.socio, id: 'id-c1', observaciones: 'NOTA ESCRITA EN LA MATRIZ', item: '7', conyuge_nombre: null, conyuge_dni: null,
    conyuge_cotitular: false, cocomprador_nombre: null, cocomprador_dni: null, firmas: { ...f.firmas, anexo_firmado: true, letras_pendientes: '60 LETRAS' },
    locales: [...f.locales], pagos: [] };
  const [r] = comparar([l], [actual], new Set(['C-1012']));
  assert.equal(r.estado, 'SIN_CAMBIOS');
  assert.deepEqual(r.cambios, []);
});

test('API de Google Sheets: las celdas quedan igual que al leer el Excel', async () => {
  const { filasDesdeGrilla, desdeSerie } = await import('../../src/lib/carga/sheets');
  assert.equal(desdeSerie(46380).toISOString(), '2026-12-24T00:00:00.000Z');
  const filas = filasDesdeGrilla([{ rowData: [
    { values: [{ effectiveValue: { stringValue: 'N°' } }, { effectiveValue: { stringValue: 'FECHA' } }] },
    { values: [{ effectiveValue: { numberValue: 19 } }, { effectiveValue: { numberValue: 46380 }, effectiveFormat: { numberFormat: { type: 'DATE' } } }, { effectiveValue: { boolValue: true } }] },
    { values: [{}, { effectiveValue: { stringValue: 'OK' } }] },
    { values: [] }, {},
  ] }]);
  assert.equal(filas.length, 3);
  assert.deepEqual(filas[0], ['N°', 'FECHA', null]);
  assert.equal(filas[1][0], 19);
  assert.ok(filas[1][1] instanceof Date && (filas[1][1] as Date).toISOString().startsWith('2026-12-24'));
  assert.deepEqual(filas[2], [null, 'OK', null]);
});

test('carga: una fecha con año imposible (p. ej. 0202) no se toma como cita, queda como nota', async () => {
  const { fechaPlausible } = await import('../../src/lib/carga/hoja');
  assert.equal(fechaPlausible(new Date(Date.UTC(2026, 11, 27, 13))), true);
  assert.equal(fechaPlausible(new Date(Date.UTC(202, 11, 27, 13))), false);
  assert.equal(fechaPlausible(new Date(Date.UTC(1990, 0, 1))), false);
});
