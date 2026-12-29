import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MENU, OPCIONES, activa, esAdministrador, esGrupo, inicio, type Perfil } from '../../src/lib/shell/menu';

const visibles = (p: Perfil) => MENU.flatMap(s => s.entradas.flatMap(e => esGrupo(e) ? e.opciones : [e])).filter(o => o.puede(p)).map(o => o.id);

test('inicio: la pantalla principal de cada cuenta', () => {
  assert.equal(inicio({ rol: 'admin', ver_indicadores: true, acceso_gestion: 'superadmin', subir_tablas: true }), '/admin/indicadores'); // ctadeo
  assert.equal(inicio({ rol: 'admin' }), '/admin/puestos');
  assert.equal(inicio({ rol: 'asesor', acceso_gestion: 'comercial' }), '/gestion/documentos');
  assert.equal(inicio({ acceso_gestion: 'superadmin' }), '/gestion/matriz');
  assert.equal(inicio({ subir_tablas: true }), '/admin/tablas');
  assert.equal(inicio({}), '/plano');
});

test('cada cuenta ve solo las opciones que ya podía abrir', () => {
  assert.deepEqual(visibles({ rol: 'asesor', acceso_gestion: 'comercial' }), ['plano', 'documentos', 'firmas']);
  assert.deepEqual(visibles({ rol: 'admin' }), ['plano', 'puestos']);
  assert.deepEqual(visibles({ usar_agente: true }), ['plano', 'agente']);
  assert.equal(visibles({ rol: 'admin', ver_indicadores: true, acceso_gestion: 'superadmin', subir_tablas: true }).length, Object.keys(OPCIONES).length);
});

test('opción activa según la ruta', () => {
  assert.equal(activa('/gestion/matriz'), 'matriz');
  assert.equal(activa('/gestion/matriz/?volver=/gestion/firmas'), 'matriz');
  assert.equal(activa('/agente/uso'), 'uso');
  assert.equal(activa('/'), 'plano');
  assert.equal(activa('/recursos'), null);
});

test('en el Plano la barra sale solo a administradores', () => {
  assert.ok(esAdministrador({ rol: 'admin' }));
  assert.ok(esAdministrador({ acceso_gestion: 'superadmin' }));
  assert.ok(esAdministrador({ rol: 'asesor', ver_indicadores: true }));   // ctadeo
  assert.ok(!esAdministrador({ rol: 'asesor', acceso_gestion: 'comercial' }));
  assert.ok(!esAdministrador({ rol: 'lector' }));
  assert.ok(!esAdministrador({ usar_agente: true }));
});
