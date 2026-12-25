// Fase 3 (carga real) contra una base PGlite con las mismas migraciones que tests/db/matriz.test.mjs.
// Corre con la cuenta carga_hoja. Datos INVENTADOS (el repositorio es publico).
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { leerHoja, type Hoja } from '../../src/lib/carga/hoja';
import { comparar, SQL_MATRIZ, type Actual } from '../../src/lib/carga/comparar';
import { cargar, revertir, type Db } from '../../src/lib/carga/escribir';

let pg: PGlite;
const hashear = (t: string) => createHash('sha256').update(t).digest('hex');
const db: Db = {
  q: (sql, params = []) => pg.transaction(async tx => { await tx.exec('set local role carga_hoja'); return (await tx.query(sql, params)).rows as Record<string, unknown>[]; }),
  transaccion: fn => pg.transaction(async tx => {
    await tx.exec('set local role carga_hoja');
    return fn({ q: async (sql, params = []) => (await tx.query(sql, params)).rows as Record<string, unknown>[] });
  }),
};

before(async () => {
  pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    grant usage on schema public,auth to anon,authenticated; grant execute on function auth.uid(), auth.jwt() to anon,authenticated;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select, insert on storage.objects to authenticated;`);
  const lista = (await readFile('tests/db/matriz.test.mjs', 'utf8')).match(/supabase\/migrations\/[\w.]+\.sql/g)!;
  for (const m of new Set([...lista, 'supabase/migrations/202612240001_carga_real.sql', 'supabase/migrations/202612240002_carga_pagos.sql'])) await pg.exec(await readFile(m, 'utf8'));
  // como en Supabase: la cuenta de la carga no puede usar el esquema auth
  await pg.exec('revoke usage on schema auth from carga_hoja; revoke execute on function auth.uid() from carga_hoja;');
  await pg.exec(`insert into puestos(codigo,area) values ('A-1',9),('A-2',9),('A-3',9),('C-50',10);
    -- (la ubicacion no viene de la hoja: debe conservarse)
    insert into socios(n_orden,tipo_socio,nombre,dni,observaciones) values (1,'A','ROSA QUISPE LOPEZ','40000001','NOTA VIEJA'),(2,'B','LUIS CAMPOS VEGA','40000002',null);
    insert into socio_locales(socio_id,orden,puesto_codigo,precio,ubicacion) select id,1,'A-1',66000,'ESQUINA' from socios where n_orden=1;
    insert into socio_locales(socio_id,orden,puesto_codigo,precio) select id,1,'A-2',55000 from socios where n_orden=2;`);
});

// hoja minima con la misma forma que la real (ver tests/unit/carga.test.ts)
function hoja(datos: Record<string, unknown>[]) {
  const enc = ['Nº ORDEN', 'TIPO DE SOCIO', '', '', 'ITEM', 'PENDIENTES LETRA DE CAMBIO', 'NOMBRES Y APELLIDOS', 'DNI', 'COPIA DE DNI',
    'FECHA DE NACIMIENTO', 'FECHA DE CADUCIDAD', 'TELEF', 'SE ENVIO INF ANEXO 1', 'FIRMO ANEXO 1', 'PENDIENTE FIRMA DE CONTRATO FECHA Y HORA',
    'OBSERVACIONES', 'PROGRAMACION', 'FIRMÓ CONTRATO', 'DIRECCIÓN', 'ESTADO CIVIL', 'CIUDAD', 'DISTRITO', 'MERCADO MAYORISTA', 'RUBRO', 'FECHA',
    'STATUS /PAGOS', 'TIPO DE COMPRADOR'];
  const num = enc.length; enc.push('NUMERACIÓN', ...Array(18).fill(''));
  const pre = enc.length; enc.push('PRECIO IGV INCLUIDO $', ...Array(6).fill(''));
  enc.push('DESCUENTOS', 'PAGO ANTICIPADO $', 'CONTRATO 10%', 'PAGÓ 10%', 'PAGÓ PUESTOS AL CONTADO 10%', 'MAX. 3 MESES 10%',
    'PAGÓ 10% MAX. 3 MESES', 'FECHA PAGO. 3 MESES 10%', 'N. CUOTAS', 'INICIO PAGO CUOTAS');
  const sub = enc.map(() => ''); for (let k = 0; k < 6; k++) sub[num + 3 * k] = `LOCAL ${k + 1}`;
  const filas: unknown[][] = [[], ['T'], enc, sub, []];
  for (const d of datos) {
    const r: unknown[] = enc.map(() => null);
    r[1] = 'X';
    for (const [k, v] of Object.entries(d)) {
      const m = /^(LOCAL|PRECIO) (\d)$/.exec(k);
      if (m) r[m[1] === 'LOCAL' ? num + 3 * (Number(m[2]) - 1) : pre + Number(m[2]) - 1] = v; else r[enc.indexOf(k)] = v;
    }
    filas.push(r);
  }
  return filas;
}
const base = { 'TIPO DE COMPRADOR': 'COMERCIANTE', 'N. CUOTAS': 60 };
const filasHoja = (obs1: string) => hoja([
  { ...base, 'Nº ORDEN': 1, 'NOMBRES Y APELLIDOS': 'ROSA QUISPE LOPEZ', DNI: 40000001, OBSERVACIONES: obs1, 'LOCAL 1': 'A-1', 'PRECIO 1': 66000,
    'LOCAL 2': 'A-3', 'PRECIO 2': 55000, 'CONTRATO 10%': 9000, 'PAGÓ 10%': 9000, 'PENDIENTE FIRMA DE CONTRATO FECHA Y HORA': new Date(Date.UTC(2026, 11, 1, 10)) },
  { ...base, 'Nº ORDEN': 2, 'NOMBRES Y APELLIDOS': 'OTRA PERSONA DISTINTA', DNI: 40000009, 'LOCAL 1': 'A-2', 'PRECIO 1': 55000 },
  { ...base, 'Nº ORDEN': 3, 'NOMBRES Y APELLIDOS': 'PEDRO SALAS ORTIZ', DNI: 40000003, 'LOCAL 1': 'C-50', 'PRECIO 1': 71000 },
]);
async function correr(filas: unknown[][], solo?: Set<string>) {
  const l = leerHoja('SOCIOS' as Hoja, filas, hashear, undefined, '2026-12-24');
  const [m] = await db.q(SQL_MATRIZ);
  const actuales = m.socios as Actual[];
  return cargar(db, [l], comparar([l], actuales, new Set(m.puestos as string[])), actuales, solo);
}
const socio = async (n: number) => (await pg.query<Record<string, unknown>>(`select s.*, (select string_agg(puesto_codigo, ',' order by orden) from socio_locales where socio_id=s.id) as puestos,
  (select count(*)::int from socio_pagos where socio_id=s.id and not anulado) as pagos from socios s where n_orden=$1 and tipo_socio is distinct from 'COMPRADOR'`, [n])).rows[0];

test('carga real: limitada a una ficha, escribe con historial, no duplica al repetir, respeta lo editado a mano y se revierte', async () => {
  // 1) solo la ficha 1
  const [r1] = await correr(filasHoja('NOTA DE LA HOJA'), new Set(['SOCIOS:1']));
  assert.equal(r1.estado, 'OK');
  assert.equal(r1.cargadas, 1);
  let s1 = await socio(1);
  assert.equal(s1.observaciones, 'NOTA DE LA HOJA');
  assert.equal(s1.puestos, 'A-1,A-3');
  assert.equal((await pg.query<{ u: string }>(`select ubicacion u from socio_locales where puesto_codigo='A-1'`)).rows[0].u, 'ESQUINA');
  assert.equal(s1.pagos, 1);
  assert.equal(await socio(3), undefined);                  // la 3 no estaba en la lista: no se creo
  const hist = await pg.query<{ origen: string }>(`select origen from matriz_auditoria where registro_id=$1 order by id desc limit 1`, [s1.id]);
  assert.equal(hist.rows[0].origen, 'Carga desde hoja');

  // 2) carga completa: la 2 va a revision (otra persona), la 3 es nueva; la 1 ya no cambia ni duplica el pago
  const [r2] = await correr(filasHoja('NOTA DE LA HOJA'));
  assert.equal(r2.revision, 1);
  assert.equal(r2.cargadas, 1);
  assert.equal(r2.sin_cambios, 1);
  assert.equal((await socio(1)).pagos, 1);
  assert.equal((await socio(2)).nombre, 'LUIS CAMPOS VEGA');
  assert.equal((await socio(3)).puestos, 'C-50');

  // 3) alguien cambia la observacion en la aplicacion y la hoja tambien cambia: conflicto, no se sobrescribe
  await pg.query(`update socios set observaciones='EDITADA A MANO' where n_orden=1 and tipo_socio='A'`);
  const [r3] = await correr(filasHoja('OTRA NOTA EN LA HOJA'));
  assert.equal(r3.conflictos, 1);
  assert.equal((await socio(1)).observaciones, 'EDITADA A MANO');
  const issues = await pg.query<{ columna: string }>(`select columna from ingestion.sync_issues where ejecucion=$1 and motivo like 'Conflicto%'`, [r3.ejecucion]);
  assert.deepEqual(issues.rows.map(x => x.columna), ['socios.observaciones']);

  // 4) revertir la primera carga: vuelven la nota y los locales, el pago se anula (no se borra)
  const rev = await revertir(db, r1.ejecucion!);
  assert.equal(rev.pagos, 1);
  s1 = await socio(1);
  assert.equal(s1.observaciones, 'NOTA VIEJA');
  assert.equal(s1.puestos, 'A-1');
  assert.equal((await pg.query<{ u: string }>(`select ubicacion u from socio_locales where puesto_codigo='A-1'`)).rows[0].u, 'ESQUINA');
  assert.equal(s1.pagos, 0);
  assert.equal((await pg.query<{ n: number }>(`select count(*)::int n from socio_pagos where anulado and anulado_motivo like 'Reversa%'`)).rows[0].n, 1);
  await assert.rejects(revertir(db, r1.ejecucion!), /ya fue revertida/);
});

test('carga real: si falta más del 10 % de las fichas, no se carga nada', async () => {
  const pocas = hoja([{ ...base, 'Nº ORDEN': 1, 'NOMBRES Y APELLIDOS': 'ROSA QUISPE LOPEZ', DNI: 40000001, 'LOCAL 1': 'A-1', 'PRECIO 1': 66000 }]);
  const [r] = await correr(pocas);
  assert.equal(r.estado, 'CANCELADA');
  assert.match(r.error ?? '', /más del 10 %/);
});
