// Reglas de la matriz de socios: lectura solo admin+2FA, escritura solo el editor
// unico (+2FA), calculos identicos al SIMULADOR, reasignacion de locales atomica.
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

let db;
const U = {
  editor: '40000000-0000-4000-8000-000000000001',
  admin2: '40000000-0000-4000-8000-000000000002',
  asesor: '40000000-0000-4000-8000-000000000003',
};
const S1 = '50000000-0000-4000-8000-000000000001';
const S2 = '50000000-0000-4000-8000-000000000002';

// Ejecuta como usuario autenticado; aal2=true simula sesion con 2FA verificado.
const as = (user, sql, params = [], aal2 = true) => db.transaction(async tx => {
  await tx.exec('set local role authenticated');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [U[user]]);
  await tx.query("select set_config('request.jwt.claims',$1,true)",
    [JSON.stringify({ sub: U[user], aal: aal2 ? 'aal2' : 'aal1' })]);
  return tx.query(sql, params);
});
const rejects = (p, re) => assert.rejects(p, re);

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    grant usage on schema public,auth to anon,authenticated;
    grant execute on function auth.uid(), auth.jwt() to anon,authenticated;
  `);
  await db.exec(await readFile('supabase/migrations/202610200001_base_comercial.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202610200002_sectores_bloqueos.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612180001_matriz_socios.sql', 'utf8'));
  // storage minimo (en Supabase ya existe) para la migracion de documentos
  await db.exec(`create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select, insert on storage.objects to authenticated;`);
  await db.exec(await readFile('supabase/migrations/202612180002_documentos.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612180003_firmas.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612190001_matriz_ajustes.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612200001_compradores.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612210001_pagos.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612210002_firmas_escaneo_opcional.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612210003_constancia_accionista.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612210004_dos_titulares.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612220001_dos_superadmins.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612220002_cambio_titularidad.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612220003_nombres_historial.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612230001_indicadores_ocupacion.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612230002_ocupacion_tablas_johana.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612230003_subir_tabla_mercado.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612230004_indicadores_liberaciones.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612230005_carga_desde_hoja.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612240001_carga_real.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612240002_carga_pagos.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612240003_carga_ultima.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612260001_agente_consultas.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612260002_usar_agente.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612270001_sincronizar_plano_tabla.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612270002_agente_modelo.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612290001_tabla_guardar_delete_where.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/202612290002_superadmin_sin_2fa.sql', 'utf8'));
  U.lector = '40000000-0000-4000-8000-000000000004';
  for (const [k, uid] of Object.entries(U)) {
    await db.query('insert into auth.users values($1)', [uid]);
    await db.query('insert into perfiles(id,nombre,rol) values ($1,$2,$3)', [uid, k, k === 'asesor' || k === 'lector' ? k : 'admin']);
  }
  // Gestion es un acceso aparte del panel de Puestos: admin2 es admin de Puestos SIN acceso a Gestion.
  await db.query("update perfiles set acceso_gestion='superadmin' where id=$1", [U.editor]);
  await db.query("update perfiles set acceso_gestion='comercial' where id=$1", [U.asesor]);
  await db.exec(`insert into puestos(codigo,area) values ('A-811',9),('A-813',9),('A-865',9),('C-1027',10),('C-1028',9);
    insert into matriz_parametros(tea,desgravamen_mensual,portes_mensual,banco,titular_cuenta,cuenta_dolares,
      cci_dolares,cuenta_soles,cci_soles,vendedor_razon_social,vendedor_ruc,vendedor_domicilio,vendedor_partida,
      firmante1_nombre,firmante1_dni,firmante1_cargo)
    values (0.17,0.0005,10,'BANCO','TITULAR','1','2','3','4','VENDEDOR SA','20000000001','DOMICILIO','P-1',
      'FIRMANTE','00000000','Gerente General');
    insert into socios(id,n_orden,tipo_socio,nombre,dni,descuento,pago_anticipado,contrato_10,pago_3_meses,n_cuotas,inicio_cuotas)
    values ('${S1}',135,'C','SOCIO DE PRUEBA UNO','40000001',7500,1500,15350,16850,60,'2028-01-30'),
           ('${S2}',136,'A','SOCIO DE PRUEBA DOS','40000002',0,0,0,0,60,'2028-01-30');
    insert into socio_locales(socio_id,orden,puesto_codigo,precio) values
      ('${S1}',1,'A-811',66000),('${S1}',2,'A-813',55000),('${S1}',3,'A-865',55000),
      ('${S2}',1,'C-1027',30000);`);
});
after(async () => { await db?.close(); });

test('cuota del simulador coincide con la matriz y el contrato', async () => {
  const q = async (m, n) => Number((await db.query('select cuota_simulador($1,$2,0.17,0.0005,10) c', [m, n])).rows[0].c);
  assert.equal(await q(60000, 60), 1492.83);   // fila 1 de la matriz
  assert.equal(await q(134800, 60), 3341.42);  // contrato de ejemplo
  assert.equal(await q(41000, 60), 1023.27);   // hoja del simulador
  assert.equal(await q(42000, 72), 937.52);    // la matriz dice 1047.98: error a reportar
});

test('cronograma igual al del contrato (primera cuota, fechas, saldo final cero)', async () => {
  const r = (await db.query("select * from cronograma_simulador(134800,60,0.17,0.0005,10,'2028-01-30')")).rows;
  assert.equal(r.length, 60);
  assert.deepEqual([r[0].amortizacion, r[0].interes, r[0].desgravamen, r[0].portes, r[0].cuota, r[0].saldo_final].map(Number),
    [1488.76, 1775.26, 67.40, 10, 3341.42, 133311.24]);
  assert.equal(Number(r[1].amortizacion), 1508.36);
  const iso = d => d.toISOString().slice(0, 10);
  assert.deepEqual(r.slice(0, 3).map(x => iso(x.vencimiento)), ['2028-01-30', '2028-02-29', '2028-03-30']);
  assert.equal(Number(r[59].saldo_final), 0);
});

test('vista calcula montos derivados como el Anexo I', async () => {
  const s = (await as('editor', 'select * from matriz_socios where id=$1', [S1])).rows[0];
  assert.deepEqual([s.precio_total, s.precio_final, s.monto_pendiente, s.monto_financiar, s.cuota_mensual].map(Number),
    [176000, 168500, 167000, 134800, 3341.42]);
  assert.equal(s.n_locales, 3);
  // coeficiente automatico por area (reglamento): 9 m2 -> 0.098%
  assert.deepEqual(s.locales.map(l => [l.codigo, Number(l.area), Number(l.coeficiente)]),
    [['A-811', 9, 0.00098], ['A-813', 9, 0.00098], ['A-865', 9, 0.00098]]);
  const s2 = (await as('editor', 'select locales from matriz_socios where id=$1', [S2])).rows[0];
  assert.equal(Number(s2.locales[0].coeficiente), 0.001); // C-1027 de 10 m2 -> 0.100%
});

test('coeficientes: solo el editor los cambia, y no se aceptan valores absurdos', async () => {
  assert.equal((await as('asesor', 'select * from coeficientes_area')).rows.length, 0);
  assert.equal((await as('admin2', 'update coeficientes_area set coeficiente=0.5 where area=9')).affectedRows, 0);
  await rejects(as('editor', 'update coeficientes_area set coeficiente=0.0098 where area=9'), /check/);
});

test('lectura: solo el superadmin con 2FA (el admin de Puestos no entra)', async () => {
  assert.equal((await as('editor', 'select * from socios')).rows.length, 2);
  assert.equal((await as('editor', 'select * from socios', [], false)).rows.length, 0);
  assert.equal((await as('admin2', 'select * from socios')).rows.length, 0);
  assert.equal((await as('asesor', 'select * from socios')).rows.length, 0);
  assert.equal((await as('asesor', 'select * from matriz_socios')).rows.length, 0);
  assert.equal((await as('asesor', 'select * from matriz_parametros')).rows.length, 0);
});

test('escritura: solo el editor unico con 2FA', async () => {
  await as('editor', "update socios set telefono='999888777' where id=$1", [S2]);
  const t = (await db.query('select telefono,version from socios where id=$1', [S2])).rows[0];
  assert.equal(t.telefono, '999888777');
  assert.equal(t.version, 2);
  // otro admin o el editor sin 2FA: la fila no es visible para UPDATE -> 0 filas afectadas
  assert.equal((await as('admin2', "update socios set telefono='1' where id=$1", [S2])).affectedRows, 0);
  assert.equal((await as('editor', "update socios set telefono='1' where id=$1", [S2], false)).affectedRows, 0);
  await rejects(as('admin2', "insert into socios(n_orden,nombre) values (999,'INTRUSO X')"), /row-level security/);
  assert.equal((await as('asesor', 'delete from socio_locales')).affectedRows, 0);
  assert.equal((await db.query('select count(*)::int c from socio_locales')).rows[0].c, 4);
});

test('puede haber dos superadmins; el acceso no se asigna desde la app', async () => {
  // 2026-12-22: se permite un 2.o superadmin (solo desde el SQL Editor)
  assert.equal((await db.query("update perfiles set acceso_gestion='superadmin' where id=$1", [U.admin2])).affectedRows, 1);
  await db.query('update perfiles set acceso_gestion=null where id=$1', [U.admin2]);
  await rejects(db.query("update perfiles set acceso_gestion='jefe' where id=$1", [U.admin2]), /check/);
  // ni el admin de Puestos ni el superadmin pueden darse acceso desde la app
  await rejects(as('admin2', "update perfiles set acceso_gestion='comercial' where id=$1", [U.admin2]), /permission denied/);
  await rejects(as('editor', "update perfiles set acceso_gestion='comercial' where id=$1", [U.admin2]), /permission denied/);
});

test('un puesto no puede estar en dos socios ni no existir en el inventario', async () => {
  await rejects(db.query(`insert into socio_locales(socio_id,orden,puesto_codigo) values ('${S2}',2,'A-811')`), /socio_locales_puesto_unico/);
  await rejects(db.query(`insert into socio_locales(socio_id,orden,puesto_codigo) values ('${S2}',2,'Z-999')`), /foreign key/);
});

test('reasignar locales: atomico, controla version, impide robar puestos ajenos', async () => {
  const v = (await db.query('select version from socios where id=$1', [S2])).rows[0].version;
  await rejects(as('editor', 'select matriz_asignar_locales($1,$2,$3::jsonb)', [S2, v,
    JSON.stringify([{ codigo: 'A-811', precio: 1 }])]), /ya pertenece a otro socio/);
  await rejects(as('admin2', 'select matriz_asignar_locales($1,$2,$3::jsonb)', [S2, v,
    JSON.stringify([{ codigo: 'C-1028' }])]), /Solo el editor/);
  await rejects(as('editor', 'select matriz_asignar_locales($1,$2,$3::jsonb)', [S2, v - 1,
    JSON.stringify([{ codigo: 'C-1028' }])]), /modificado por otra sesión/);
  const nv = (await as('editor', 'select matriz_asignar_locales($1,$2,$3::jsonb) v', [S2, v,
    JSON.stringify([{ codigo: 'c-1028', precio: 30000 }, { codigo: 'C-1027', precio: 5000 }])])).rows[0].v;
  assert.equal(nv, v + 1);
  const l = (await db.query('select orden,puesto_codigo,precio from socio_locales where socio_id=$1 order by orden', [S2])).rows;
  assert.deepEqual(l.map(x => [x.orden, x.puesto_codigo, Number(x.precio)]), [[1, 'C-1028', 30000], [2, 'C-1027', 5000]]);
});

test('auditoria registra quien cambio que, y nadie la puede editar', async () => {
  const a = (await db.query("select actor_id,accion,antes->>'telefono' antes,despues->>'telefono' despues from matriz_auditoria where tabla='socios' and accion='update' order by id limit 1")).rows[0];
  assert.equal(a.actor_id, U.editor);
  assert.equal(a.despues, '999888777');
  await rejects(as('editor', 'delete from matriz_auditoria'), /permission denied/);
  assert.ok((await as('editor', 'select count(*)::int c from matriz_auditoria')).rows[0].c > 0);
  assert.equal((await as('editor', 'select count(*)::int c from matriz_auditoria', [], false)).rows[0].c, 0);
});

// ------------------------------------------------------------------ documentos
test('documentos: el comercial busca con DNI enmascarado; el lector no entra', async () => {
  const r = (await as('asesor', "select * from documentos_buscar('')", [], false)).rows;
  assert.equal(r.length, 2);
  assert.equal(r[0].dni, '••••0001');
  assert.equal(r[0].nombre, 'SOCIO DE PRUEBA UNO');
  assert.deepEqual(r[0].locales, ['A-811', 'A-813', 'A-865']);
  assert.equal((await as('asesor', "select * from documentos_buscar('40000002')")).rows[0].n_orden, 136); // DNI completo
  assert.equal((await as('asesor', "select * from documentos_buscar('a-813')")).rows[0].n_orden, 135);  // por puesto
  await rejects(as('lector', "select * from documentos_buscar('')"), /Sin permiso/);
});

test('documentos: consulta y emision quedan registradas; Word solo admin', async () => {
  const d = (await as('asesor', 'select documento_datos($1) d', [S1], false)).rows[0].d;
  assert.equal(d.socio.dni, '40000001');
  assert.equal(Number(d.socio.monto_financiar), 134800);
  assert.equal(d.parametros.vendedor_ruc, '20000000001');
  await as('asesor', "select documento_registrar($1, array['contrato','anexo-i'], 'pdf', '2026-12-23')", [S1]);
  await rejects(as('asesor', "select documento_registrar($1, array['contrato'], 'word', null)", [S1]), /solo lo descarga el superadministrador/);
  await rejects(as('asesor', "select documento_registrar($1, array['otro'], 'pdf', null)", [S1]), /check/);
  await rejects(as('asesor', "select documento_registrar($1, array[]::text[], 'pdf', null)", [S1]), /check/);
  await rejects(as('lector', 'select documento_datos($1)', [S1]), /Sin permiso/);
  await rejects(as('admin2', 'select documento_datos($1)', [S1]), /Sin permiso/);           // admin de Puestos
  await rejects(as('editor', "select documento_registrar($1, array['reglamento'], 'word', null)", [S1], false), /solo lo descarga/); // sin 2FA
  await as('editor', "select documento_registrar($1, array['reglamento'], 'word', null)", [S1]);
  const log = (await as('editor', 'select actor_id, documentos, formato from documentos_emitidos order by id')).rows;
  assert.deepEqual(log.map(x => [x.actor_id, x.documentos, x.formato]),
    [[U.asesor, [], 'consulta'], [U.asesor, ['contrato', 'anexo-i'], 'pdf'], [U.editor, ['reglamento'], 'word']]);
  assert.equal((await as('asesor', 'select * from documentos_emitidos')).rows.length, 0);
});

// ------------------------------------------------------------------ firmas
const S2_ = '50000000-0000-4000-8000-000000000002';
const subir = (user, ruta) => as(user, "insert into storage.objects(bucket_id,name) values ('firmas',$1)", [ruta], false);
const bandeja = async (user = 'asesor') => (await as(user, 'select * from firmas_bandeja()', [], false)).rows;
const fila = async id => (await bandeja()).find(r => r.id === id);

test('firmas: el comercial avanza el proceso, con control de concurrencia', async () => {
  const b = await bandeja();
  assert.equal(b.length, 2);
  const f = b.find(r => r.id === S2_);
  assert.equal(f.anexo_enviado, false);
  const t1 = (await as('asesor', `select firma_actualizar($1, '{"anexo_enviado":true}', $2) t`, [S2_, f.actualizado_en], false)).rows[0].t;
  await rejects(as('asesor', `select firma_actualizar($1, '{"programado":true}', null)`, [S2_], false), /Otra persona/);
  await as('asesor', `select firma_actualizar($1, '{"programado":true,"cita_contrato":"2026-12-23T15:00:00-05:00","cita_nota":" Trae DNI "}', $2)`, [S2_, t1], false);
  const g = await fila(S2_);
  assert.equal(g.programado, true);
  assert.equal(g.cita_nota, 'Trae DNI');
  assert.equal(g.actualizado_por, 'asesor');
  await rejects(as('asesor', `select firma_actualizar($1, '{"nombre":"X"}', $2)`, [S2_, g.actualizado_en], false), /Campo no permitido/);
  await rejects(as('asesor', `select firma_actualizar($1, '{"programado":false}', $2)`, [S2_, g.actualizado_en], false), /Solo el superadministrador/);
  await rejects(as('lector', 'select * from firmas_bandeja()'), /Sin permiso/);
  await rejects(as('admin2', 'select * from firmas_bandeja()'), /Sin permiso/);
  // el comercial sigue sin poder escribir la tabla directamente
  await as('asesor', "update socio_firmas set contrato_firmado = true where socio_id = $1", [S2_], false);
  assert.equal((await fila(S2_)).contrato_firmado, false);
});

// 2026-12-21 (202612210002): marcar firmado ya NO exige escaneo; el escaneo es opcional.
test('firmas: subir el escaneo marca el paso; anular lo revierte', async () => {
  // registrar sin haber subido el archivo
  await rejects(as('asesor', "select firma_registrar_escaneo($1,'contrato',$2,'c.pdf',100)", [S2_, `${S2_}/no-existe.pdf`], false), /no se subió/);
  // ruta de otro socio
  await rejects(as('asesor', "select firma_registrar_escaneo($1,'contrato',$2,'c.pdf',100)", [S2_, `${S1}/x.pdf`], false), /Ruta de archivo inválida/);
  // storage: solo en la carpeta de un socio existente
  await rejects(subir('asesor', 'cualquier/cosa.pdf'), /row-level security/);
  await rejects(subir('lector', `${S2_}/x.pdf`), /row-level security/);
  await subir('asesor', `${S2_}/contrato-1.pdf`);
  const id = (await as('asesor', "select firma_registrar_escaneo($1,'contrato',$2,'Contrato firmado.pdf',2048) id", [S2_, `${S2_}/contrato-1.pdf`], false)).rows[0].id;
  let g = await fila(S2_);
  assert.equal(g.contrato_firmado, true);
  assert.equal(g.escaneos.length, 1);
  assert.equal(g.escaneos[0].subido_por, 'asesor');
  await rejects(as('asesor', "select firma_anular_escaneo($1,'archivo equivocado')", [id], false), /Solo el superadministrador/);
  await rejects(as('editor', "select firma_anular_escaneo($1,'archivo equivocado')", [id], false), /Solo el superadministrador/); // sin 2FA
  await rejects(as('editor', "select firma_anular_escaneo($1,'x')", [id]), /check/);
  await as('editor', "select firma_anular_escaneo($1,'archivo equivocado')", [id]);
  g = await fila(S2_);
  assert.equal(g.contrato_firmado, false);
  assert.equal(g.escaneos[0].anulado, true);
  const aud = (await as('editor', "select count(*)::int n from matriz_auditoria where tabla = 'firma_escaneos'")).rows[0].n;
  assert.equal(aud, 2);
});

// ------------------------------------------------------------------ ajustes 2026-12-19
const S3 = '50000000-0000-4000-8000-000000000003';
const D2 = '50000000-0000-4000-8000-000000000012';

test('compradores: 4a categoria; el correo ya no existe en la matriz', async () => {
  await as('editor', `insert into socios(id,n_orden,tipo_socio,nombre,dni) values ('${S3}',200,'COMPRADOR','COMPRADOR DE PRUEBA','40000003')`);
  assert.equal((await as('editor', 'select tipo_socio from matriz_socios where id=$1', [S3])).rows[0].tipo_socio, 'COMPRADOR');
  await rejects(as('editor', "insert into socios(n_orden,tipo_socio,nombre) values (201,'D','OTRO TIPO')"), /check/);
  await rejects(as('editor', "select email from socios"), /column "email" does not exist/);
});

test('director: solo socios N° 2 a 8, cargo por estado civil, y queda registrado', async () => {
  await db.query(`insert into socios(id,n_orden,tipo_socio,nombre,dni,estado_civil) values
    ('${D2}',2,'A','DIRECTORA DE PRUEBA','40000012','CASADA'),
    ('50000000-0000-4000-8000-000000000019',9,'A','NO ES DIRECTOR','40000019','SOLTERO')`);
  const r = (await as('asesor', 'select * from documentos_directores()', [], false)).rows;
  assert.deepEqual(r.map(x => [x.n_orden, x.cargo, x.dni]), [[2, 'Directora', '40000012']]);
  await rejects(as('lector', 'select * from documentos_directores()'), /Sin permiso/);
  await as('asesor', "select documento_registrar($1, array['contrato'], 'pdf', '2026-12-23', $2)", [S1, D2], false);
  await rejects(as('asesor', "select documento_registrar($1, array['contrato'], 'pdf', null, $2)", [S1, S2]), /N° 2 a 8/);
  const u = (await as('editor', 'select director_id from documentos_emitidos order by id desc limit 1')).rows[0];
  assert.equal(u.director_id, D2);
});

test('eliminar: solo el editor, con motivo y N° de orden; deja copia completa', async () => {
  const v = (await db.query('select version from socios where id=$1', [S3])).rows[0].version;
  await rejects(as('asesor', "select matriz_eliminar_socio($1,$2,'desistio de la compra','200-C')", [S3, v], false), /Solo el editor/);
  await rejects(as('editor', "select matriz_eliminar_socio($1,$2,'desistio de la compra','200-C')", [S3, v], false), /Solo el editor/); // sin 2FA
  await rejects(as('editor', "select matriz_eliminar_socio($1,$2,'x','200-C')", [S3, v]), /motivo/);
  await rejects(as('editor', "select matriz_eliminar_socio($1,$2,'desistio de la compra','200')", [S3, v]), /no coincide/); // es comprador: 200-C
  await rejects(as('editor', "select matriz_eliminar_socio($1,$2,'desistio de la compra','200-C')", [S3, v - 1]), /otra sesión/);
  await as('editor', "select matriz_eliminar_socio($1,$2,'desistio de la compra','200-c')", [S3, v]);
  assert.equal((await db.query('select count(*)::int c from socios where id=$1', [S3])).rows[0].c, 0);
  const e = (await as('editor', 'select * from socios_eliminados')).rows;
  assert.equal(e.length, 1);
  assert.equal(e[0].n_orden, 200);
  assert.equal(e[0].actor_id, U.editor);
  assert.equal(e[0].copia.dni, '40000003');
  assert.ok(Array.isArray(e[0].copia.escaneos));
  assert.equal((await as('asesor', 'select * from socios_eliminados', [], false)).rows.length, 0);
  await rejects(as('editor', 'delete from socios_eliminados'), /permission denied/);
  await rejects(as('editor', "update socios_eliminados set motivo='otro motivo'"), /permission denied/);
});

// ------------------------------------------------------------------ compradores 2026-12-20
const C1 = '50000000-0000-4000-8000-000000000101';
const C2 = '50000000-0000-4000-8000-000000000102';

test('compradores: numeracion propia (1-C no choca con el socio N° 1), pero no se repite entre compradores', async () => {
  await db.query(`insert into socios(id,n_orden,tipo_socio,nombre,dni) values ('50000000-0000-4000-8000-000000000011',1,'A','SOCIO NUMERO UNO','40000011')`);
  await as('editor', `insert into socios(id,n_orden,tipo_socio,nombre,dni,forma_pago,descuento,contrato_10,pago_3_meses)
    values ('${C1}',1,'COMPRADOR','COMPRADOR CONTADO','46000001','CONTADO',0,0,0)`);
  await rejects(as('editor', "insert into socios(n_orden,tipo_socio,nombre) values (1,'COMPRADOR','OTRO UNO')"), /socios_n_orden_por_grupo/);
  await rejects(as('editor', "insert into socios(n_orden,tipo_socio,nombre) values (1,'B','OTRO SOCIO UNO')"), /socios_n_orden_por_grupo/);
});

test('compradores: co-comprador (no ambos con conyuge) y contado sin cuota', async () => {
  await as('editor', `insert into socios(id,n_orden,tipo_socio,nombre,dni,cocomprador_nombre,cocomprador_dni,n_cuotas)
    values ('${C2}',2,'COMPRADOR','COMPRADORA DOS','46000002','COCOMPRADOR DOS','46000003',60)`);
  await rejects(as('editor', "update socios set conyuge_nombre='CONYUGE X' where id=$1", [C2]), /socios_un_segundo_firmante/);
  await rejects(as('editor', "update socios set cocomprador_dni='12' where id=$1", [C2]), /check/);
  await db.query(`insert into puestos(codigo,area) values ('A-900',9)`);
  await db.query(`insert into socio_locales(socio_id,orden,puesto_codigo,precio) values ('${C1}',1,'A-900',71000)`);
  await as('editor', 'update socios set descuento=10650, pago_anticipado=1000, contrato_10=13200, pago_3_meses=14200 where id=$1', [C1]);
  const v = (await as('editor', 'select forma_pago, monto_financiar, cuota_mensual from matriz_socios where id=$1', [C1])).rows[0];
  assert.deepEqual([v.forma_pago, Number(v.monto_financiar), Number(v.cuota_mensual)], ['CONTADO', 31950, 0]);
  await rejects(as('editor', "update socios set forma_pago='OTRA' where id=$1", [C1]), /check/);
});

test('compradores: busqueda por 1-C, nunca son director', async () => {
  const r = (await as('asesor', "select n_orden, tipo_socio, tiene_conyuge from documentos_buscar('2-C')", [], false)).rows;
  assert.deepEqual(r.map(x => [x.n_orden, x.tipo_socio, x.tiene_conyuge]), [[2, 'COMPRADOR', true]]);
  assert.ok((await as('asesor', "select * from documentos_buscar('COCOMPRADOR DOS')", [], false)).rows.length === 1);
  const todos = (await as('asesor', "select n_orden, tipo_socio from documentos_buscar('')", [], false)).rows;
  assert.equal(todos.at(-1).tipo_socio, 'COMPRADOR'); // compradores al final
  const dirs = (await as('asesor', 'select n_orden from documentos_directores()', [], false)).rows.map(x => x.n_orden);
  assert.deepEqual(dirs, [2]); // el comprador 2-C no aparece
  await rejects(as('asesor', "select documento_registrar($1, array['contrato'], 'pdf', null, $2)", [S1, C2], false), /N° 2 a 8/);
});

// ------------------------------------------------------------------ pagos 2026-12-21
test('pagos: solo el editor con 2FA registra; quien registra lo pone la base', async () => {
  const ins = "insert into socio_pagos(socio_id,fecha,concepto,monto,operacion,registrado_por) values ($1,'2026-12-10','FIRMA',13200,'OP-1',$2) returning id, registrado_por, anulado";
  await rejects(as('asesor', ins, [C2, U.asesor]), /row-level security/);
  await rejects(as('editor', ins, [C2, U.asesor], false), /row-level security/); // sin 2FA
  const r = (await as('editor', ins, [C2, U.asesor])).rows[0];
  assert.equal(r.registrado_por, U.editor); // no se puede suplantar
  assert.equal(r.anulado, false);
  await rejects(as('editor', "insert into socio_pagos(socio_id,fecha,concepto,monto) values ($1,'2026-12-10','CUOTA',100)", [C2]), /socio_pagos_cuota_n/);
  await rejects(as('editor', "insert into socio_pagos(socio_id,fecha,concepto,monto) values ($1,'2026-12-10','FIRMA',0)", [C2]), /check/);
  await rejects(as('editor', "insert into socio_pagos(socio_id,fecha,concepto,monto) values ($1,'2026-12-10','REGALO',10)", [C2]), /check/);
  const nace = (await as('editor', "insert into socio_pagos(socio_id,fecha,concepto,monto,anulado,anulado_motivo) values ($1,'2026-12-10','OTRO',10,true,'ya anulado') returning anulado, anulado_motivo", [C2])).rows[0];
  assert.deepEqual([nace.anulado, nace.anulado_motivo], [false, null]); // un pago nace valido
  assert.equal((await as('editor', 'select count(*)::int n from socio_pagos where socio_id = $1', [C2])).rows[0].n, 2);
  assert.equal((await as('asesor', 'select count(*)::int n from socio_pagos', [])).rows[0].n, 0); // el comercial no ve pagos
});

test('pagos: no se editan ni se borran; solo se anulan una vez y con motivo', async () => {
  const id = (await as('editor', "select id from socio_pagos where operacion = 'OP-1'")).rows[0].id;
  await rejects(as('editor', 'update socio_pagos set monto = 1 where id = $1', [id]), /no se modifica/);
  await rejects(as('editor', 'update socio_pagos set anulado = true, monto = 1, anulado_motivo = $2 where id = $1', [id, 'error de monto']), /no se modifica/);
  await rejects(as('editor', "update socio_pagos set anulado = true, anulado_motivo = 'x' where id = $1", [id]), /socio_pagos_anulacion/);
  await rejects(as('editor', 'delete from socio_pagos where id = $1', [id]), /permission denied/);
  const sin2fa = await as('editor', "update socio_pagos set anulado = true, anulado_motivo = 'monto mal digitado' where id = $1", [id], false);
  assert.equal(sin2fa.affectedRows, 0); // sin 2FA la politica no deja tocar la fila
  assert.equal((await as('editor', 'select anulado from socio_pagos where id = $1', [id])).rows[0].anulado, false);
  const a = (await as('editor', "update socio_pagos set anulado = true, anulado_motivo = '  monto mal digitado ' where id = $1 returning anulado_motivo, anulado_en", [id])).rows[0];
  assert.equal(a.anulado_motivo, 'monto mal digitado');
  assert.ok(a.anulado_en);
  await rejects(as('editor', "update socio_pagos set anulado_motivo = 'otro motivo distinto' where id = $1", [id]), /ya está anulado/);
  const aud = (await db.query("select accion from matriz_auditoria where tabla = 'socio_pagos' and registro_id = $1 order by id", [id])).rows;
  assert.deepEqual(aud.map(x => x.accion), ['insert', 'update']);
});

test('pagos: al eliminar a la persona, sus pagos quedan en la copia del historial', async () => {
  const v = (await db.query('select version from socios where id = $1', [C2])).rows[0].version;
  await as('editor', "select matriz_eliminar_socio($1,$2,'desistio, se devolvio el dinero','2-C')", [C2, v]);
  const copia = (await db.query('select copia from socios_eliminados where socio_id = $1', [C2])).rows[0].copia;
  assert.equal(copia.pagos.length, 2);
  assert.ok(copia.pagos.some(p => p.anulado && p.anulado_motivo === 'monto mal digitado'));
  assert.equal((await db.query('select count(*)::int n from socio_pagos where socio_id = $1', [C2])).rows[0].n, 0);
});

// ------------------------------------------------------------------ cambio de titularidad 2026-12-22
test('cambio de titularidad: conserva locales y pagos, reinicia firmas y guarda el titular anterior', async () => {
  await db.query(`insert into socio_firmas(socio_id,anexo_enviado,anexo_firmado,programado,contrato_firmado,letras_pendientes)
    values ($1,true,true,true,true,'60 LETRAS') on conflict (socio_id) do update set anexo_enviado=true,anexo_firmado=true,
    programado=true,contrato_firmado=true,letras_pendientes='60 LETRAS'`, [S1]);
  await db.query(`insert into firma_escaneos(socio_id,documento,ruta,nombre_archivo,tamano,subido_por)
    values ($1,'contrato',$2,'contrato.pdf',100,$3)`, [S1, `${S1}/tit-contrato.pdf`, U.asesor]);
  await db.query(`insert into socio_pagos(socio_id,fecha,concepto,monto,medio) values ($1,'2026-12-01','FIRMA',1000,'EFECTIVO')`, [S1]);
  const antes = (await db.query('select nombre,dni,version from socios where id=$1', [S1])).rows[0];
  const cuenta = async t => (await db.query(`select count(*)::int n from ${t} where socio_id=$1`, [S1])).rows[0].n;
  const [loc, pag] = [await cuenta('socio_locales'), await cuenta('socio_pagos')];
  const nuevo = JSON.stringify({ nombre: ' nuevo  titular de prueba ', dni: '41234567', estado_civil: 'SOLTERO', telefono: '999 111 222' });
  const sql = 'select matriz_cambiar_titular($1,$2,$3,$4,$5) v';
  await rejects(as('asesor', sql, [S1, antes.version, '2026-12-22', 'Venta del puesto', nuevo], false), /superadministrador/);
  await rejects(as('editor', sql, [S1, antes.version, '2026-12-22', 'Venta del puesto', nuevo], false), /superadministrador/); // sin 2FA
  await rejects(as('editor', sql, [S1, antes.version, '2026-12-22', 'x', nuevo]), /motivo/);
  await rejects(as('editor', sql, [S1, antes.version - 1, '2026-12-22', 'Venta del puesto', nuevo]), /otra sesión/);
  await rejects(as('editor', sql, [S1, antes.version, '2026-12-22', 'Venta del puesto', JSON.stringify({ nombre: antes.nombre, dni: antes.dni })]), /misma persona/);
  await rejects(as('editor', sql, [S1, antes.version, '2026-12-22', 'Venta del puesto', JSON.stringify({ nombre: 'SIN DNI' })]), /DNI/);
  const v = (await as('editor', sql, [S1, antes.version, '2026-12-22', 'Venta del puesto', nuevo])).rows[0].v;

  const s = (await db.query('select nombre,dni,telefono,version from socios where id=$1', [S1])).rows[0];
  assert.deepEqual([s.nombre, s.dni, s.telefono, s.version], ['NUEVO TITULAR DE PRUEBA', '41234567', '999111222', v]);
  assert.equal(await cuenta('socio_locales'), loc);
  assert.equal(await cuenta('socio_pagos'), pag);
  const f = (await db.query('select * from socio_firmas where socio_id=$1', [S1])).rows[0];
  assert.deepEqual([f.anexo_enviado, f.anexo_firmado, f.programado, f.contrato_firmado, f.letras_pendientes], [false, false, false, false, null]);
  const e = (await db.query('select anulado, anulado_motivo from firma_escaneos where socio_id=$1', [S1])).rows;
  assert.ok(e.every(x => x.anulado && /Cambio de titularidad/.test(x.anulado_motivo)));
  const t = (await as('editor', 'select * from socio_titularidades where socio_id=$1', [S1])).rows;
  assert.equal(t.length, 1);
  assert.equal(t[0].anterior.nombre, antes.nombre);
  assert.equal(t[0].nuevo.nombre, 'NUEVO TITULAR DE PRUEBA');
  assert.equal(t[0].firmas_anteriores.contrato_firmado, true);
  assert.equal(t[0].motivo, 'Venta del puesto');
  assert.equal((await as('asesor', 'select count(*)::int n from socio_titularidades', [], false)).rows[0].n, 0); // el comercial no lo ve
  await rejects(as('editor', 'delete from socio_titularidades'), /permission denied/);
});

test('historial: el superadmin con 2FA ve el nombre de quien hizo cada cambio', async () => {
  const ids = [U.editor, U.asesor];
  const r = (await as('editor', 'select id, nombre from matriz_actores($1) order by nombre', [ids])).rows;
  assert.deepEqual(r.map(x => x.nombre), ['asesor', 'editor']);
  await rejects(as('editor', 'select * from matriz_actores($1)', [ids], false), /Sin permiso/); // sin 2FA
  await rejects(as('asesor', 'select * from matriz_actores($1)', [ids], false), /Sin permiso/);
  // cada cambio guarda quien lo hizo
  const a = (await db.query("select actor_id from matriz_auditoria where tabla = 'socios' and actor_id is not null limit 1")).rows[0];
  assert.ok(a?.actor_id);
});

test('ocupabilidad: la foto del dia se actualiza sola al cambiar un puesto; solo la cuenta habilitada la lee', async () => {
  const hoy = async () => (await db.query(`select total,vendidos,disponibles,separados,bloqueados,origen from ocupacion_diaria
    where fecha = (now() at time zone 'America/Lima')::date`)).rows[0];
  // historial del informe de diciembre cargado por la migracion
  // el historial del informe paso a las tablas de Johana (202612230002): ocupacion_diaria queda solo con el plano
  assert.equal((await db.query("select count(*)::int n from ocupacion_diaria where origen='historico'")).rows[0].n, 0);
  const antes = await hoy();
  assert.equal(antes.origen, 'automatico');
  const total = antes.total;
  const { rows: [p] } = await db.query("select id from puestos where estado='disponible' order by codigo limit 1");
  await db.query("update puestos set estado='vendido' where id=$1", [p.id]);
  const desp = await hoy();
  assert.equal(desp.total, total);
  assert.equal(desp.vendidos, antes.vendidos + 1);
  assert.equal(desp.disponibles, antes.disponibles - 1);
  await db.query("insert into puestos(codigo,area,estado) values ('Z-999',9,'disponible')");
  assert.equal((await hoy()).total, total + 1);
  await db.query("delete from puestos where codigo='Z-999'");
  await db.query("update puestos set estado='disponible' where id=$1", [p.id]);
  assert.deepEqual(await hoy(), antes);
  // lectura: SOLO cuentas con ver_indicadores (ni el superadmin de la matriz ni los comerciales)
  assert.equal((await as('editor', 'select * from ocupacion_diaria')).rows.length, 0);
  assert.equal((await as('asesor', 'select * from ocupacion_diaria', [], false)).rows.length, 0);
  await db.query('update perfiles set ver_indicadores=true where id=$1', [U.lector]);
  assert.ok((await as('lector', 'select * from ocupacion_diaria', [], false)).rows.length > 0);
  // nadie escribe a mano ni llama la foto directamente
  await rejects(as('editor', "insert into ocupacion_diaria(fecha,total,vendidos,disponibles,separados,bloqueados) values ('2020-01-01',1,1,0,0,0)"), /permission denied/);
  await rejects(as('editor', 'select public.ocupacion_foto()'), /permission denied/);
});

test('indicadores: datos solo para la cuenta habilitada y sin datos personales', async () => {
  await db.query('update perfiles set ver_indicadores=true where id=$1', [U.lector]);
  await rejects(as('editor', 'select indicadores_datos()'), /no tiene acceso/);
  await rejects(as('asesor', 'select indicadores_datos()', [], false), /no tiene acceso/);
  const d = (await as('lector', 'select indicadores_datos() d', [], false)).rows[0].d;
  assert.ok(d.puestos.length > 0 && d.socios.length >= 1);
  assert.equal(Number(d.params.tea), 0.17);
  const texto = JSON.stringify(d);
  for (const dato of ['SOCIO DE PRUEBA', '40000001', '40000002']) assert.ok(!texto.includes(dato), `se filtro ${dato}`);
  const s1 = d.socios.find(x => x.n_orden === 135);
  assert.equal(s1.dni, '00000000');            // existe y es valido, pero no se ve el real
  assert.equal(s1.locales.length, 3);
  // el lector habilitado no lee la matriz directamente
  assert.equal((await as('lector', 'select * from socios', [], false)).rows.length, 0);
});

test('tablas de Johana: solo la cuenta habilitada las lee y llegan en indicadores_datos', async () => {
  await db.query('update perfiles set ver_indicadores=true where id=$1', [U.lector]);
  await db.exec(`insert into ocupacion_tablas values ('2026-12-21','t21.md',1009,539,403,0,67,19,now()),('2026-12-22','t22.md',1009,523,419,0,67,19,now());
    insert into ocupacion_tabla_puestos values ('2026-12-21','A-811','vendido'),('2026-12-22','A-811','disponible'),('2026-12-22','A-813','vendido');
    insert into ocupacion_tabla_cambios values ('2026-12-22','A-811','liberado');`);
  assert.equal((await as('editor', 'select * from ocupacion_tablas')).rows.length, 0);
  assert.equal((await as('lector', 'select * from ocupacion_tablas', [], false)).rows.length, 2);
  await rejects(as('lector', "insert into ocupacion_tabla_cambios values ('2026-12-22','A-813','vendido')", [], false), /permission denied/);
  const d = (await as('lector', 'select indicadores_datos() d', [], false)).rows[0].d;
  assert.deepEqual(d.tablas.map(t => [t.fecha, t.vendidos]), [['2026-12-21', 539], ['2026-12-22', 523]]);
  assert.equal(d.tabla_puestos.length, 2);              // solo la ultima tabla
  assert.deepEqual(d.cambios, [{ fecha: '2026-12-22', codigo: 'A-811', tipo: 'liberado' }]);
});

test('subir tabla de mercado: solo con permiso, conteos de la base, no se guarda un corte mas antiguo', async () => {
  const fila = (numero, estado, nombres = '') => ({ numero, codigo: `A-${numero}`, original: `A- ${numero}`, m2: '9', rubro: 'CARNE',
    precio: 66000, estado, status: estado === 'disponible' ? '' : estado.toUpperCase(), nombres, apellidos: '', referencia: '' });
  const filas = Array.from({ length: 1028 }, (_, i) => fila(i + 1, i < 19 ? 'eliminado' : i < 600 ? 'vendido' : 'disponible', i < 600 ? 'TITULAR' : ''));
  const guardar = (user, fecha, f = filas, aal2 = false) => as(user, 'select tabla_mercado_guardar($1,$2,$3,$4) r',
    [fecha, 'TABLA 23-12.xlsx', JSON.stringify(f), JSON.stringify([{ codigo: 'A-700', tipo: 'liberado' }, { codigo: 'A-1', tipo: 'invento' }])], aal2);
  await rejects(guardar('lector', '2026-12-23'), /no tiene permiso/);
  await rejects(as('editor', 'select tabla_mercado_base()'), /no tiene permiso/);
  await db.query('update perfiles set subir_tablas=true where id=$1', [U.lector]);
  await db.exec("delete from ocupacion_tablas where fecha > '2026-12-23'");
  const r = (await guardar('lector', '2026-12-23')).rows[0].r;
  assert.deepEqual([r.total, r.vendidos, r.disponibles, r.eliminados], [1009, 581, 428, 19]); // calculado en la base
  assert.deepEqual((await db.query("select codigo,tipo from ocupacion_tabla_cambios where fecha='2026-12-23'")).rows, [{ codigo: 'A-700', tipo: 'liberado' }]);
  assert.equal((await db.query('select count(*)::int n from ocupacion_tabla_puestos')).rows[0].n, 1028);
  const base = (await as('lector', 'select tabla_mercado_base() b', [], false)).rows[0].b;
  assert.equal(base.ultima.fecha, '2026-12-23');
  assert.equal(base.filas.length, 1028);
  assert.equal(base.filas[30].nombres, 'TITULAR');
  // los nombres de la base no los lee quien solo ve el tablero
  assert.equal((await as('editor', 'select * from tabla_mercado_ultima')).rows.length, 0);
  await rejects(guardar('lector', '2026-12-20'), /corte más nuevo/);
  await rejects(guardar('lector', '2026-12-23', filas.slice(0, 100)), /se esperan alrededor de 1028/);
  await rejects(guardar('lector', '2026-12-23', [...filas.slice(0, 1027), fila(5, 'vendido')]), /repetidos/);
  // el mismo dia se puede volver a guardar (reemplaza)
  assert.equal((await guardar('lector', '2026-12-23')).rows[0].r.vendidos, 581);
});

test('liberaciones del plano: vendido o separado a disponible, sin datos del ocupante, solo la cuenta habilitada', async () => {
  await db.query("insert into puestos(codigo,area,estado) values ('L-501',9,'vendido'),('L-502',9,'separado')"); await db.query("insert into puestos(codigo,area,estado,motivo_bloqueo) values ('L-503',9,'bloqueado','prueba')");
  await db.query("update puestos set estado='disponible' where codigo in ('L-501','L-502','L-503')");
  await db.query('update perfiles set ver_indicadores=false where id=$1', [U.editor]);
  await rejects(as('editor', 'select indicadores_liberaciones() r'), /no tiene acceso/);
  await db.query('update perfiles set ver_indicadores=true where id=$1', [U.lector]);
  const r = (await as('lector', 'select indicadores_liberaciones() r', [], false)).rows[0].r.filter(x => x.codigo.startsWith('L-'));
  assert.deepEqual(r.map(x => [x.codigo, x.antes]), [['L-501', 'vendido'], ['L-502', 'separado']]);
  assert.deepEqual(Object.keys(r[0]).sort(), ['antes', 'codigo', 'fecha']);
});

// Ejecuta como la cuenta de la carga desde la hoja (sin sesion de usuario).
const comoCarga = (sql, params = []) => db.transaction(async tx => {
  await tx.exec('set local role carga_hoja');
  return tx.query(sql, params);
});

test('carga desde hoja: escribe en la matriz con historial propio, no borra y su control no se expone', async () => {
  const S3 = '50000000-0000-4000-8000-000000000903';
  await db.exec("insert into puestos(codigo,area) values ('V-901',9)");
  await comoCarga(`insert into socios(id,n_orden,tipo_socio,nombre,dni) values ('${S3}',900,'A','SOCIO DE CARGA','40000009')`);
  await comoCarga(`update socios set rubro='FRUTAS' where id='${S3}'`);
  await comoCarga(`insert into socio_firmas(socio_id,anexo_firmado) values ('${S3}',true)`);
  await comoCarga(`insert into socio_locales(socio_id,orden,puesto_codigo,precio) values ('${S3}',1,'V-901',55000)`);
  await comoCarga(`select public.carga_registrar_pago('${S3}','2026-12-01','FIRMA',5500,'Carga desde hoja: PAGO 10%')`);
  await rejects(comoCarga(`insert into socio_pagos(socio_id,fecha,concepto,monto) values ('${S3}','2026-12-01','OTRO',1)`), /permission denied/);
  await rejects(as('editor', `select public.carga_registrar_pago('${S3}','2026-12-01','OTRO',1,'Carga desde hoja: x')`), /permission denied/);
  const { rows } = await db.query(`select tabla, accion, origen, actor_id from matriz_auditoria
    where registro_id='${S3}' or despues->>'socio_id'='${S3}' order by id`);
  assert.ok(rows.length >= 5);
  assert.ok(rows.every(r => r.origen === 'Carga desde hoja' && r.actor_id === null));
  // los cambios del editor siguen sin ese origen
  await as('editor', `update socios set rubro='POLLO' where id='${S3}'`);
  const ult = await db.query(`select origen, actor_id from matriz_auditoria where tabla='socios' order by id desc limit 1`);
  assert.equal(ult.rows[0].origen, null);
  assert.equal(ult.rows[0].actor_id, U.editor);
  // nunca borra socios ni pagos, ni toca la configuracion
  await rejects(comoCarga(`delete from socios where id='${S3}'`), /permission denied/);
  await rejects(comoCarga(`delete from socio_pagos where socio_id='${S3}'`), /permission denied/);
  await rejects(comoCarga(`update matriz_parametros set tea=0.5`), /permission denied/);
  await rejects(comoCarga(`update puestos set estado='vendido'`), /permission denied/);
  // el control de la carga no lo ve nadie de la aplicacion
  await rejects(as('editor', 'select * from ingestion.sync_runs'), /permission denied/);
  // una sola ejecucion en curso por hoja
  await comoCarga(`insert into ingestion.sync_runs(hoja,modo) values ('SOCIOS','PRUEBA')`);
  await rejects(comoCarga(`insert into ingestion.sync_runs(hoja,modo) values ('SOCIOS','PRUEBA')`), /duplicate|unique/);
  await comoCarga(`insert into ingestion.sync_runs(hoja,modo) values ('COMPRADORES','PRUEBA')`);
  const alias = await comoCarga(`select valor from ingestion.value_aliases where catalogo='tipo_comprador' and texto='INVERSIONISTA'`);
  assert.equal(alias.rows[0].valor, 'INVERSOR');
});

test('carga desde hoja: la consulta de comparación corre con la cuenta de la carga y trae lo que necesita', async () => {
  const fuente = await readFile('src/lib/carga/comparar.ts', 'utf8');
  const sql = /SQL_MATRIZ = `([\s\S]*?)`;/.exec(fuente)[1];
  const { rows } = await comoCarga(sql);
  const { socios, puestos } = rows[0];
  assert.ok(puestos.includes('V-901'));
  const s = socios.find(x => x.n_orden === 900);
  assert.ok(s && Array.isArray(s.locales) && Array.isArray(s.pagos));
  for (const campo of ['id', 'dni', 'tipo_socio', 'contrato_10', 'conyuge_nombre', 'cocomprador_dni', 'firmas']) assert.ok(campo in s, campo);
  assert.ok(!('version' in s));
  assert.equal(s.locales[0].puesto_codigo, 'V-901');
  assert.equal(s.pagos[0].concepto, 'FIRMA');
});

test('carga desde hoja: el estado de la carga solo lo ve la matriz con 2FA', async () => {
  const { rows } = await as('editor', 'select public.carga_estado() as e');
  assert.ok(Array.isArray(rows[0].e.ejecuciones) && rows[0].e.ejecuciones.length >= 1);
  await rejects(as('asesor', 'select public.carga_estado()'), /no tiene acceso/);
  await rejects(as('editor', 'select public.carga_estado()', [], false), /no tiene acceso/);
  await rejects(as('admin2', 'select public.carga_estado()'), /no tiene acceso/);
});

test('agente: la hora de la última carga solo la ven las cuentas de indicadores', async () => {
  await db.query('update perfiles set ver_indicadores=true where id=$1', [U.lector]);
  await comoCarga(`insert into ingestion.sync_runs(hoja,modo,estado,fin) values ('SOCIOS','REAL','OK','2026-12-24T21:21:00Z')`);
  const { rows } = await as('lector', 'select public.carga_ultima() u', [], false);
  assert.equal(Date.parse(rows[0].u.SOCIOS), Date.parse('2026-12-24T21:21:00Z'));
  assert.ok(!('COMPRADORES' in rows[0].u));
  await rejects(as('asesor', 'select public.carga_ultima()', [], false), /no tiene acceso/);
  await rejects(as('editor', 'select public.carga_ultima()'), /no tiene acceso/);
});

test('agente: registro de preguntas solo para la cuenta de indicadores, sin números largos, 👍/👎 propio', async () => {
  await db.query('update perfiles set ver_indicadores=false');
  await db.query('update perfiles set ver_indicadores=true where id=$1', [U.lector]);
  const reg = (u, q) => as(u, "select public.agente_registrar($1,false,'herramienta','cobranza',$2::jsonb,'sin_ia',null,12,null,null,null) as id", [q, JSON.stringify({ categoria: 'B', nota: 'tel 987 654 321' })]);
  // sin permiso: ni el superadmin de la matriz ni los comerciales registran o leen
  await rejects(reg('editor', '¿cuánto nos deben?'), /sin permiso/);
  await rejects(reg('asesor', '¿cuánto nos deben?'), /sin permiso/);
  const { rows: [{ id }] } = await reg('lector', '¿Cuánto debe el DNI 40.123.456 y el 987-654-321?');
  const { rows: [r] } = await as('lector', 'select pregunta, params, usuario from agente_consultas where id=$1', [id]);
  assert.equal(r.pregunta, '¿Cuánto debe el DNI [número] y el [número]?');
  assert.equal(r.params.nota, 'tel [número]');
  assert.equal(r.usuario, U.lector);
  assert.equal((await as('editor', 'select count(*)::int n from agente_consultas')).rows[0].n, 0);
  assert.equal((await as('asesor', 'select count(*)::int n from agente_consultas')).rows[0].n, 0);
  // nadie escribe directo en la tabla
  await rejects(as('lector', "insert into agente_consultas(pregunta,resultado,modo) values ('x','texto','ia')"), /permission denied/);
  await rejects(as('lector', 'update agente_consultas set valoracion=1'), /permission denied/);
  await rejects(as('lector', 'delete from agente_consultas'), /permission denied/);
  // 👎 con comentario sobre una pregunta propia
  await as('lector', "select public.agente_valorar($1, -1::smallint, 'no entendió, mi cel 999888777')", [id]);
  const { rows: [v] } = await as('lector', 'select valoracion, comentario from agente_consultas where id=$1', [id]);
  assert.equal(v.valoracion, -1);
  assert.equal(v.comentario, 'no entendió, mi cel [número]');
  await rejects(as('lector', 'select public.agente_valorar($1, 5::smallint)', [id]), /inválida/);
  // otra cuenta habilitada no puede valorar una pregunta ajena
  await db.query('update perfiles set ver_indicadores=true where id=$1', [U.admin2]);
  await rejects(as('admin2', 'select public.agente_valorar($1, 1::smallint)', [id]), /no encontrada/);
  // lo de más de 90 días se borra al registrar otra pregunta
  await db.query("update agente_consultas set creado = now() - interval '91 days' where id=$1", [id]);
  await reg('lector', 'ocupación');
  assert.equal((await db.query('select count(*)::int n from agente_consultas where id=$1', [id])).rows[0].n, 0);
  await db.query('update perfiles set ver_indicadores=false where id=$1', [U.admin2]);
});

test('usar agente (gerente): usa el agente y lee sus datos, pero no el registro ni el tablero', async () => {
  await db.query('update perfiles set ver_indicadores=false, usar_agente=false');
  await db.query('update perfiles set ver_indicadores=true where id=$1', [U.lector]);
  await db.query('update perfiles set usar_agente=true where id=$1', [U.asesor]);   // el "gerente"
  assert.equal((await as('asesor', 'select public.ver_indicadores() v')).rows[0].v, true);
  assert.equal((await as('asesor', 'select public.ver_registro_agente() v')).rows[0].v, false);
  assert.equal((await as('lector', 'select public.ver_registro_agente() v')).rows[0].v, true);
  // lee los datos que usa el agente
  await as('asesor', 'select public.indicadores_datos()');
  await as('asesor', 'select public.carga_ultima()');
  // su pregunta se registra, puede marcar 👎, pero no ve el registro
  const { rows: [{ id }] } = await as('asesor', "select public.agente_registrar('¿cuánto falta cobrar?',true,'herramienta','cobranza','{}'::jsonb,'sin_ia',null,5,null,null,null) id");
  await as('asesor', 'select public.agente_valorar($1, -1::smallint)', [id]);
  assert.equal((await as('asesor', 'select count(*)::int n from agente_consultas')).rows[0].n, 0);
  assert.equal((await as('lector', 'select count(*)::int n from agente_consultas where id=$1', [id])).rows[0].n, 1);
  // no puede darse permisos a sí mismo
  await rejects(as('asesor', 'update perfiles set ver_indicadores=true where id=$1', [U.asesor]), /permission denied/);
  // la cuenta sin ningún permiso sigue sin acceso
  await rejects(as('editor', "select public.agente_registrar('x',false,'texto',null,null,'sin_ia',null,1,null,null,null)"), /sin permiso/);
  await db.query('update perfiles set usar_agente=false');
});

test('sincronizar plano con la tabla: estados de la tabla, eliminados fuera (guardados), separados y matriz se respetan', async () => {
  await db.query('update perfiles set subir_tablas=false, usar_agente=false, ver_indicadores=false');
  await db.query('update perfiles set subir_tablas=true where id=$1', [U.lector]);
  // plano de prueba: numeros 7, 8, 777, 778, 779 (sin repetir)
  await db.query("insert into puestos(codigo,area,estado) values ('S-7',9,'disponible'),('S-8',9,'vendido'),('S-777',9,'vendido'),('S-778',9,'separado'),('S-779',9,'disponible')");
  await db.query("insert into socio_locales(socio_id,orden,puesto_codigo,precio) values ($1,5,'S-8',1000)", [S1]);
  // tabla: 7 y 8 eliminados, 777 disponible, 778 disponible (pero en el plano esta separado), 779 bloqueado
  const fila = (numero, estado) => ({ numero, codigo: `S-${numero}`, original: `S-${numero}`, m2: '9', rubro: 'CARNE', precio: 1, estado, status: '', nombres: '', apellidos: '', referencia: '' });
  const repetidos = (await db.query('select public.numero_puesto(codigo) n from puestos group by 1 having count(*)>1')).rows.map(r => r.n);
  const usados = new Set((await db.query('select public.numero_puesto(codigo) n from puestos')).rows.map(r => r.n));
  const filas = [fila(7, 'eliminado'), fila(8, 'eliminado'), fila(777, 'disponible'), fila(778, 'disponible'), fila(779, 'bloqueado')];
  for (let n = 1; filas.length < 1000; n++) if (!usados.has(n) && ![7, 8, 777, 778, 779].includes(n)) filas.push(fila(n, 'disponible'));
  assert.deepEqual(repetidos, []);
  await db.exec("delete from ocupacion_tablas where fecha >= '2026-12-26'");
  await as('lector', 'select tabla_mercado_guardar($1,$2,$3,$4)', ['2026-12-26', 'TABLA 26-12.xlsx', JSON.stringify(filas), '[]']);
  // sin permiso
  await rejects(as('asesor', 'select public.sincronizar_plano_tabla()'), /no puede actualizar el plano/);
  const r = (await as('lector', 'select public.sincronizar_plano_tabla() r')).rows[0].r;
  const estado = async c => (await db.query('select estado, motivo_bloqueo from puestos where codigo=$1', [c])).rows[0];
  assert.equal((await estado('S-777')).estado, 'disponible');
  assert.equal((await estado('S-778')).estado, 'separado');          // separacion de la app: no se toca
  assert.deepEqual(await estado('S-779'), { estado: 'bloqueado', motivo_bloqueo: 'Bloqueado en la tabla de mercado del 26-12-2026' });
  assert.equal(await estado('S-7'), undefined);                       // eliminado: fuera del plano
  assert.equal((await estado('S-8')).estado, 'vendido');              // sigue en la matriz: no se borra
  assert.deepEqual(r.omitidos_separados, ['S-778']);
  assert.deepEqual(r.omitidos_en_matriz, ['S-8']);
  assert.equal(r.eliminados, 1);
  const g = (await db.query("select fila->>'estado' estado, tabla_fecha::text f, historial ? 'auditoria' h from puestos_eliminados where codigo='S-7'")).rows[0];
  assert.deepEqual(g, { estado: 'disponible', f: '2026-12-26', h: true });
  // el cambio queda en el historial del puesto
  assert.equal((await db.query("select accion from auditoria a join puestos p on p.id=a.puesto_id where p.codigo='S-777' order by a.id desc limit 1")).rows[0].accion, 'sincronizar_tabla');
  // nadie lee puestos_eliminados desde la app
  await rejects(as('lector', 'select * from puestos_eliminados'), /permission denied/);
  // volver a sincronizar no cambia nada
  assert.equal((await as('lector', 'select public.sincronizar_plano_tabla() r')).rows[0].r.actualizados, 0);
  await db.query("delete from socio_locales where puesto_codigo='S-8'");
  await db.query('update perfiles set subir_tablas=false');
});

test('modelo del agente: lo lee quien usa el agente, lo cambia solo el tablero completo', async () => {
  await db.query('update perfiles set ver_indicadores=false, usar_agente=false');
  await db.query('update perfiles set ver_indicadores=true where id=$1', [U.lector]);
  await db.query('update perfiles set usar_agente=true where id=$1', [U.asesor]);   // gerente
  assert.equal((await as('asesor', 'select public.agente_modelo() m')).rows[0].m, 'claude-haiku-5-5');
  assert.equal((await as('editor', 'select public.agente_modelo() m')).rows[0].m, null);        // sin acceso al agente
  await rejects(as('asesor', "select public.agente_elegir_modelo('claude-opus-5-5')"), /no puede cambiar/);
  await as('lector', "select public.agente_elegir_modelo('sin_ia')");
  assert.equal((await as('asesor', 'select public.agente_modelo() m')).rows[0].m, 'sin_ia');
  await rejects(as('lector', "select public.agente_elegir_modelo('gpt-5')"), /check/);
  await rejects(as('lector', 'select * from agente_config'), /permission denied/);
  await as('lector', "select public.agente_elegir_modelo('claude-haiku-5-5')");
  await db.query('update perfiles set usar_agente=false');
});

test('superadmin sin 2FA: solo la cuenta marcada con sin_2fa entra sin 2FA, y no puede marcarse sola', async () => {
  await rejects(as('admin2', 'update perfiles set sin_2fa=true where id=auth.uid()'), /permission denied/);
  await db.query('update perfiles set sin_2fa=true where id=$1', [U.admin2]);       // sin superadmin no da nada
  assert.equal((await as('admin2', 'select * from socios', [], false)).rows.length, 0);
  await db.query("update perfiles set acceso_gestion='superadmin' where id=$1", [U.admin2]);
  try {
    const conDosPasos = (await as('editor', 'select * from socios')).rows.length;
    assert.ok(conDosPasos > 0);
    assert.equal((await as('admin2', 'select * from socios', [], false)).rows.length, conDosPasos);   // ve lo mismo que un superadmin con 2FA
    assert.equal((await as('editor', 'select * from socios', [], false)).rows.length, 0);   // los demás siguen con 2FA
  } finally {
    await db.query('update perfiles set acceso_gestion=null, sin_2fa=false where id=$1', [U.admin2]);
  }
});
