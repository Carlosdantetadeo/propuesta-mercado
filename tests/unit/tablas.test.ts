import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aMarkdown, cambiosHistorial, celdasDeMd, comparar, contar, corteDeNombre, esCorreccion, leerFilas, porLiberar } from '../../src/lib/tablas/mercado';
import { informeHTML } from '../../src/lib/tablas/informe';

const CAB = ['PUESTO DE MERCADO', 'M2 NETOS', 'RUBRO', 'PRECIO DE VENTA IGV INCLUIDO $', 'STATUS', 'NOMBRES', 'APELLIDOS', 'REFERENCIA'];
// filas como las entrega el lector de Excel (con espacios sobrantes, numeros y vacios)
const excel = (filas: unknown[][]) => [['TABLA MERCADO'], [], CAB, ...filas];

test('lee el Excel: encabezado, espacios, estados y numero de puesto', () => {
  const t = leerFilas(excel([
    ['A- 1', '9', 'CARNE', 71000, null, null, null, null],
    ['A- 3', '9', 'CARNE', 66000, 'VENDIDO ', 'ROSA ', 'QUISPE LOPEZ', 'PROMMASA'],
    ['V- 121', '9', 'COSTURA', 71000, 'ELIMINADO ', 'ELIMINADO ', 'ELIMINADO ', 'ELIMINADO '],
    ['S- 911', '9', 'MASCOTAS', 88000, 'BLOQUEADO', 'PROMMASA', 'PROMMASA', 'PROMMASA'],
    [null, null, null, null],
  ]));
  assert.deepEqual(t.filas.map(f => [f.codigo, f.estado, f.nombres]), [['A-1', 'disponible', ''], ['A-3', 'vendido', 'ROSA'], ['V-121', 'eliminado', 'ELIMINADO'], ['S-911', 'bloqueado', 'PROMMASA']]);
  assert.deepEqual(contar(t), { total: 3, vendidos: 1, disponibles: 1, separados: 0, bloqueados: 1, eliminados: 1 });
});

test('el .md generado tiene el formato de la carpeta y se vuelve a leer igual', () => {
  const t = leerFilas(excel([['A- 3', '9', 'CARNE', 66000, 'VENDIDO ', 'ROSA ', 'QUISPE LOPEZ', 'PROMMASA'], ['C- 1007', 9, 'PATIO DE COMIDAS', 77000, 'VENDIDO ', null, null, 'PROMMASA']]));
  const md = aMarkdown(t, '22-12');
  assert.ok(md.startsWith('# TABLA MERCADO\n\n**PROMMASA / Mercado Mayorista Naranjal — actualizado al 22-12**\n\nTotal de registros: 2\n'));
  assert.ok(md.includes('| A- 3 | 9 | CARNE | 66,000 | VENDIDO | ROSA | QUISPE LOPEZ | PROMMASA |'));
  assert.ok(md.includes('| C- 1007 | 9 | PATIO DE COMIDAS | 77,000 | VENDIDO |  |  | PROMMASA |'));
  assert.deepEqual(leerFilas(celdasDeMd(md)).filas, t.filas);
});

test('correccion de nombre vs cambio de persona', () => {
  const p = (nombres: string, apellidos: string) => ({ nombres, apellidos });
  assert.equal(esCorreccion(p('MARIA YEM', 'PAREDES SOTO'), p('MARIA YENI', 'PAREDES SOTO')), true);
  assert.equal(esCorreccion(p('LUIS', 'CAMPOS VEGA'), p('LUIS ALBERTO', 'CAMPOS VEGA')), true);
  assert.equal(esCorreccion(p('EDWAR', 'RAMOS DIAZ'), p('EDUAR NELSON', 'RAMOS DIAZ')), true);
  assert.equal(esCorreccion(p('YURI', 'FLORES MENDOZA'), p('ELVIS', 'FLORES MENDOZA')), false);
  assert.equal(esCorreccion(p('JORGE', 'CASTRO RIOS'), p('LUZ MARINA', 'VARGAS LEON')), false);
});

test('comparativo: ocupados, liberados, reubicaciones, titular, datos e historial sin nombres', () => {
  const ant = leerFilas(excel([
    ['A- 240', '9', 'LECHE', 66000, null, null, null, null],
    ['A- 284', '9', 'LECHE', 66000, 'VENDIDO', 'PEDRO', 'SALAS ORTIZ', 'PROMMASA'],
    ['A- 559', '9', 'CHIFA', 71000, 'VENDIDO', 'MARIA YEM', 'PAREDES SOTO', 'PROMMASA'],
    ['A- 8', '9', 'CARNE', 66000, 'VENDIDO', 'YURI', 'FLORES MENDOZA', 'PROMMASA'],
    ['S- 911', '9', 'MASCOTAS', 88000, null, null, null, null],
    ['A- 50', '9', 'POLLO', 66000, null, null, null, null],
  ]));
  const nue = leerFilas(excel([
    ['A- 240', '9', 'LECHE', 66000, 'VENDIDO', 'PEDRO JUAN', 'SALAS ORTIZ', 'PROMMASA'],
    ['A- 284', '9', 'LECHE', 66000, null, null, null, null],
    ['A- 559', '9', 'CHIFA', 71000, 'VENDIDO', 'MARIA YENI', 'PAREDES SOTO', 'PROMMASA'],
    ['A- 8', '9', 'CARNE', 66000, 'VENDIDO', 'ELVIS', 'FLORES MENDOZA', 'PROMMASA'],
    ['S- 911', '9', 'MASCOTAS', 88000, 'BLOQUEADO', 'PROMMASA', 'PROMMASA', 'PROMMASA'],
    ['A- 50', '9', 'POLLO', 71000, null, null, null, null],
  ]));
  const c = comparar(ant, nue);
  assert.deepEqual(c.a_ocupado.map(m => m.codigo), ['A-240']);
  assert.deepEqual(c.a_disponible.map(m => [m.codigo, m.titular]), [['A-284', 'PEDRO SALAS ORTIZ']]);
  assert.deepEqual(c.reubicados, [{ titular: 'PEDRO JUAN SALAS ORTIZ', toma: ['A-240'], libera: ['A-284'] }]);
  assert.deepEqual(c.titular.map(t => [t.codigo, t.correccion]), [['A-559', true], ['A-8', false]]);
  assert.deepEqual(c.bloqueados.map(m => m.codigo), ['S-911']);
  assert.deepEqual(c.datos, [{ codigo: 'A-50', campo: 'precio', antes: '66,000', despues: '71,000' }]);
  assert.deepEqual(cambiosHistorial(c), [
    { codigo: 'A-240', tipo: 'vendido' }, { codigo: 'A-284', tipo: 'liberado' }, { codigo: 'A-8', tipo: 'cambio_titular' }, { codigo: 'S-911', tipo: 'bloqueado' },
  ]);
  const html = informeHTML(c, '21-12', '22-12', '22/12/2026');
  assert.ok(html.includes('PEDRO JUAN SALAS ORTIZ toma A-240 y libera A-284 (figuraba como PEDRO SALAS ORTIZ).'));
  assert.ok(html.includes('Corrección de nombre') && html.includes('Cambio de persona'));
  assert.equal(corteDeNombre('TABLA DE MERCADO 1028 - ACTUALIZADO AL 22-12.xlsx'), '22-12');
  assert.equal(corteDeNombre('TABLA_DE_MERCADO_1028_-_ACTUALIZADO_AL_30_11_1.md'), '30-11');
});

test('el informe escapa el contenido del Excel', () => {
  const t = (n: string) => leerFilas(excel([['A- 1', '9', 'CARNE', 1, n ? 'VENDIDO' : null, n, '', '']]));
  const html = informeHTML(comparar(t(''), t('<img src=x onerror=alert(1)>')), 'a', 'b', 'hoy');
  assert.ok(!html.includes('<img') && html.includes('&lt;img'));
});

test('puestos por liberar: disponibles en la tabla que el plano tiene vendidos o separados (por numero)', () => {
  const base = leerFilas(excel([['A- 284', '9', 'LECHE', 66000, 'VENDIDO', 'PEDRO', 'SALAS ORTIZ', ''], ['A- 290', '9', 'POLLO', 66000, 'VENDIDO', 'ANA', 'RUIZ', '']]));
  const nueva = leerFilas(excel([
    ['A- 284', '9', 'LECHE', 66000, null, null, null, null],   // plano: vendido -> liberar
    ['A- 290', '9', 'POLLO', 66000, null, null, null, null],   // plano: separado (con otro prefijo) -> liberar
    ['A- 300', '9', 'POLLO', 66000, null, null, null, null],   // plano: disponible -> nada
    ['A- 310', '9', 'POLLO', 66000, 'VENDIDO', 'X', 'Y', ''],  // vendido en la tabla -> nada
  ]));
  const plano = [{ codigo: 'A-284', estado: 'vendido' }, { codigo: 'V-290', estado: 'separado' }, { codigo: 'A-300', estado: 'disponible' }, { codigo: 'A-310', estado: 'vendido' }];
  assert.deepEqual(porLiberar(nueva, plano, base), [
    { codigo: 'A-284', codigo_plano: 'A-284', rubro: 'LECHE', estado_plano: 'vendido', titular_anterior: 'PEDRO SALAS ORTIZ' },
    { codigo: 'A-290', codigo_plano: 'V-290', rubro: 'POLLO', estado_plano: 'separado', titular_anterior: 'ANA RUIZ' },
  ]);
});

test('respaldo del .md: carpeta del mes y nombre según la fecha de corte', async () => {
  const { rutaRespaldo, esCarpetaDeMes } = await import('../../src/lib/tablas/respaldo');
  assert.deepEqual(rutaRespaldo('2026-12-28'), { mes: 'DICIEMBRE', archivo: 'TABLA_DE_MERCADO_1028_actualizado_28-12.md' });
  assert.deepEqual(rutaRespaldo('2027-01-05'), { mes: 'ENERO', archivo: 'TABLA_DE_MERCADO_1028_actualizado_05-01.md' });
  assert.equal(rutaRespaldo('2027-09-10').mes, 'SETIEMBRE');
  assert.ok(esCarpetaDeMes('Diciembre') && esCarpetaDeMes('SEPTIEMBRE'));
  assert.ok(!esCarpetaDeMes('trabajo JOHANA mejorado'));
});
