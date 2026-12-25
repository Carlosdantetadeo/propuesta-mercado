// Agente de datos, Fase 3: escribe en la matriz el resultado de comparar() (docs/FASE3_PLAN.md).
// Corre con la cuenta carga_hoja. Cada ficha va en su propia transaccion: si falla, queda como estaba y las
// demas siguen. Nunca borra socios ni pagos; nunca toca las hojas de Drive.
// No depende de un cliente concreto: recibe un Db (postgres.js en el script, PGlite en las pruebas).
import { CAMPOS_FIRMAS, CAMPOS_SOCIO, iguales, NO_ESTAN, type Actual, type Cambio, type Resultado } from './comparar';
import type { Ficha, Hoja, Lectura, Local, Problema } from './hoja';

export type Fila = Record<string, unknown>;
export type Tx = { q: (sql: string, params?: unknown[]) => Promise<Fila[]> };
export type Db = Tx & { transaccion: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> };

export type ResumenHoja = {
  hoja: Hoja; ejecucion: number | null; estado: string; error: string | null;
  cargadas: number; sin_cambios: number; revision: number; conflictos: number; con_error: number; pagos: number;
};

const SEGUNDA = ['conyuge_nombre', 'conyuge_dni', 'conyuge_cotitular', 'cocomprador_nombre', 'cocomprador_dni'];
const COLUMNAS_SOCIO = new Set<string>([...CAMPOS_SOCIO, ...SEGUNDA]);
const COLUMNAS_FIRMAS = new Set<string>(CAMPOS_FIRMAS);
const SI_NO = new Set(['anexo_enviado', 'anexo_firmado', 'programado', 'contrato_firmado', 'copia_dni', 'dni_no_caduca', 'conyuge_cotitular']);
const MAX_FALTANTES = 0.1;   // si falta mas del 10 % de las fichas de golpe, la hoja no se carga
const txtLocales = (v: unknown) => (Array.isArray(v) ? (v as Local[]).map(x => `${x.orden}:${x.puesto_codigo}:${Number(x.precio).toFixed(2)}`).join(' ') : '');
const igualCampo = (k: string, a: unknown, b: unknown) => (k === 'socio_locales.locales' ? txtLocales(a) === txtLocales(b) : iguales(a, b));
const json = (v: unknown) => (v === undefined ? null : JSON.stringify(v));

/** Valores que la hoja deja en cada campo de la ficha (para detectar despues cambios hechos a mano). */
export function valoresDe(f: Ficha, actual: Actual | null, conservados: string[]): Record<string, unknown> {
  const v: Record<string, unknown> = {};
  for (const c of CAMPOS_SOCIO) if (!NO_ESTAN[f.hoja].has(c)) v[`socios.${c}`] = conservados.includes(c) ? actual?.[c] ?? null : f.socio[c];
  for (const c of CAMPOS_FIRMAS) if (!NO_ESTAN[f.hoja].has(c)) v[`socio_firmas.${c}`] = f.firmas[c];
  v['socio_locales.locales'] = f.locales;
  if (f.segunda?.rol === 'CONYUGE') Object.assign(v, { 'socios.conyuge_nombre': f.segunda.nombre, 'socios.conyuge_dni': f.segunda.dni, 'socios.conyuge_cotitular': true });
  if (f.segunda?.rol === 'SEGUNDO_TITULAR') Object.assign(v, { 'socios.cocomprador_nombre': f.segunda.nombre, 'socios.cocomprador_dni': f.segunda.dni });
  return v;
}

async function issue(tx: Tx, run: number, p: Pick<Problema, 'hoja' | 'n_orden' | 'fila' | 'columna' | 'valor' | 'motivo'> & { gravedad: string }) {
  await tx.q(`insert into ingestion.sync_issues (ejecucion, hoja, n_orden, fila, columna, valor, motivo, gravedad)
    values ($1,$2,$3,$4,$5,$6,$7,$8)`, [run, p.hoja, p.n_orden, p.fila, p.columna?.slice(0, 80) ?? null, p.valor?.slice(0, 500) ?? null, p.motivo.slice(0, 300), p.gravedad]);
}
async function fila(tx: Tx, hoja: Hoja, n: number, run: number, datos: { hash: string; socio_id: string | null; estado: string; mensaje: string | null; valores?: unknown }) {
  await tx.q(`insert into ingestion.sync_rows (hoja, n_orden, hash, socio_id, estado, mensaje, valores, ultima_carga, ultima_ejecucion)
    values ($1,$2,$3,$4,$5,$6,$7::jsonb, case when $5 in ('CARGADA','SIN_CAMBIOS') then now() end, $8)
    on conflict (hoja, n_orden) do update set hash = excluded.hash, socio_id = coalesce(excluded.socio_id, ingestion.sync_rows.socio_id),
      estado = excluded.estado, mensaje = excluded.mensaje, valores = coalesce(excluded.valores, ingestion.sync_rows.valores),
      ultima_carga = coalesce(excluded.ultima_carga, ingestion.sync_rows.ultima_carga), ultima_ejecucion = excluded.ultima_ejecucion`,
    [hoja, n, datos.hash, datos.socio_id, datos.estado, datos.mensaje?.slice(0, 300) ?? null, json(datos.valores ?? null), run]);
}

/** Aplica a una ficha los cambios aceptados (sin conflicto) y registra cada uno. Devuelve el id del socio. */
async function aplicar(tx: Tx, run: number, r: Resultado, f: Ficha, actual: Actual | null, cambios: Cambio[]): Promise<string> {
  let id = actual?.id ?? null;
  const cambio = (tabla: string, campo: string, antes: unknown, despues: unknown) =>
    tx.q(`insert into ingestion.sync_changes (ejecucion, socio_id, tabla, campo, antes, despues) values ($1,$2,$3,$4,$5,$6)`,
      [run, id, tabla, campo, json(antes), json(despues)]);
  if (!id) {
    // ficha nueva: todos los campos de la hoja (y la segunda persona si la hay)
    const datos: Record<string, unknown> = {};
    for (const c of CAMPOS_SOCIO) if (!NO_ESTAN[f.hoja].has(c)) datos[c] = f.socio[c];
    datos.n_orden = f.socio.n_orden;
    if (f.hoja === 'COMPRADORES') datos.tipo_socio = 'COMPRADOR';
    for (const [k, v] of Object.entries(valoresDe(f, null, []))) if (k.startsWith('socios.') && SEGUNDA.includes(k.slice(7))) datos[k.slice(7)] = v;
    const cols = Object.keys(datos);
    const [nuevo] = await tx.q(`insert into public.socios (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, cols.map(c => datos[c]));
    id = String(nuevo.id);
    await cambio('socios', 'ficha', null, 'creada por la carga');
    const fc = CAMPOS_FIRMAS.filter(c => !NO_ESTAN[f.hoja].has(c));
    await tx.q(`insert into public.socio_firmas (socio_id, ${fc.join(', ')}) values ($1, ${fc.map((_, i) => `$${i + 2}`).join(', ')})`, [id, ...fc.map(c => f.firmas[c])]);
    cambios = cambios.filter(c => c.tabla === 'socio_locales');
    if (f.locales.length) cambios.push({ tabla: 'socio_locales', campo: 'locales', antes: [], despues: f.locales });
  }
  const deSocios = cambios.filter(c => c.tabla === 'socios' && COLUMNAS_SOCIO.has(c.campo));
  if (deSocios.length) {
    await tx.q(`update public.socios set ${deSocios.map((c, i) => `${c.campo} = $${i + 2}`).join(', ')} where id = $1`, [id, ...deSocios.map(c => c.despues)]);
    for (const c of deSocios) await cambio('socios', c.campo, c.antes, c.despues);
  }
  const deFirmas = cambios.filter(c => c.tabla === 'socio_firmas' && COLUMNAS_FIRMAS.has(c.campo));
  if (deFirmas.length) {
    if (actual && !actual.firmas) await tx.q('insert into public.socio_firmas (socio_id) values ($1) on conflict do nothing', [id]);
    await tx.q(`update public.socio_firmas set ${deFirmas.map((c, i) => `${c.campo} = $${i + 2}`).join(', ')}, actualizado_en = now() where socio_id = $1`, [id, ...deFirmas.map(c => c.despues)]);
    for (const c of deFirmas) await cambio('socio_firmas', c.campo, c.antes, c.despues);
  }
  const locales = cambios.find(c => c.tabla === 'socio_locales');
  if (locales) {
    // la hoja no trae la ubicacion (esquina/centro): se conserva la de cada puesto que sigue en la ficha
    const ubic = new Map((await tx.q('select puesto_codigo, ubicacion from public.socio_locales where socio_id = $1', [id])).map(x => [String(x.puesto_codigo), x.ubicacion]));
    await tx.q('delete from public.socio_locales where socio_id = $1', [id]);
    for (const l of f.locales) await tx.q('insert into public.socio_locales (socio_id, orden, puesto_codigo, precio, ubicacion) values ($1,$2,$3,$4,$5)',
      [id, l.orden, l.puesto_codigo, l.precio, ubic.get(l.puesto_codigo) ?? null]);
    await cambio('socio_locales', 'locales', locales.antes, f.locales);
  }
  for (const p of r.pagos_nuevos) {
    await tx.q(`insert into public.socio_pagos (socio_id, fecha, concepto, monto, medio, nota) values ($1,$2,$3,$4,'DEPOSITO',$5)`, [id, p.fecha, p.concepto, p.monto, p.nota]);
    await cambio('socio_pagos', p.concepto, null, { monto: p.monto, fecha: p.fecha });
  }
  return id;
}

/**
 * Carga real. `solo`: claves "SOCIOS:19" / "COMPRADORES:2" para limitar la carga (primera prueba).
 * Las fichas en revision no se escriben; las que fallan se reintentan una vez al final (p. ej. un puesto que
 * pasa de una ficha a otra en la misma carga).
 */
export async function cargar(db: Db, lecturas: Lectura[], resultados: Resultado[], actuales: Actual[], solo?: Set<string>): Promise<ResumenHoja[]> {
  const resumen: ResumenHoja[] = [];
  const actualDe = new Map(actuales.map(a => [a.id, a]));
  for (const l of lecturas) {
    const res: ResumenHoja = { hoja: l.hoja, ejecucion: null, estado: 'OK', error: null, cargadas: 0, sin_cambios: 0, revision: 0, conflictos: 0, con_error: 0, pagos: 0 };
    resumen.push(res);
    const terminar = (estado: string, error: string | null) => db.q(`update ingestion.sync_runs set estado = $2, fin = now(), error = $3, leidas = $4,
      nuevas = $5, modificadas = $6, sin_cambios = $7, en_revision = $8, con_error = $9 where id = $1`,
      [res.ejecucion, estado, error, l.leidas, resultados.filter(r => r.hoja === l.hoja && r.estado === 'NUEVA').length, res.cargadas, res.sin_cambios, res.revision + res.conflictos, res.con_error]);
    try {
      const [run] = await db.q(`insert into ingestion.sync_runs (hoja, modo) values ($1, 'REAL') returning id`, [l.hoja]);
      res.ejecucion = Number(run.id);
    } catch {
      Object.assign(res, { estado: 'CANCELADA', error: 'Ya hay una carga en curso de esta hoja' });
      continue;
    }
    if (l.error) { Object.assign(res, { estado: 'CANCELADA', error: l.error }); await terminar('CANCELADA', l.error); continue; }
    const deHoja = resultados.filter(r => r.hoja === l.hoja);
    const faltan = deHoja.filter(r => r.estado === 'NO_ESTA_EN_HOJA').length;
    const enMatriz = deHoja.filter(r => r.socio_id).length;
    if (enMatriz && faltan / enMatriz > MAX_FALTANTES) {
      const e = `Faltan ${faltan} de ${enMatriz} fichas en la hoja (más del 10 %): no se cargó nada. ¿Se borraron o filtraron filas?`;
      Object.assign(res, { estado: 'CANCELADA', error: e }); await terminar('CANCELADA', e); continue;
    }
    const previas = new Map((await db.q('select n_orden, valores from ingestion.sync_rows where hoja = $1', [l.hoja])).map(x => [Number(x.n_orden), x.valores as Record<string, unknown> | null]));
    const fichaDe = new Map(l.fichas.map(f => [f.socio.n_orden, f]));
    const run = res.ejecucion!;
    const pendientes: Resultado[] = [];

    const procesar = async (r: Resultado, ultimoIntento: boolean) => {
      const f = fichaDe.get(r.n_orden);
      const actual = r.socio_id ? actualDe.get(r.socio_id) ?? null : null;
      const avisos = r.problemas.filter(p => !p.bloquea);
      if (r.estado === 'NO_ESTA_EN_HOJA' || !f) {
        await db.transaccion(tx => fila(tx, l.hoja, r.n_orden, run, { hash: '0'.repeat(64), socio_id: r.socio_id, estado: 'NO_ESTA_EN_HOJA', mensaje: 'La ficha está en la matriz pero ya no en la hoja' }));
        return;
      }
      if (r.estado === 'REVISION') {
        res.revision++;
        await db.transaccion(async tx => {
          await fila(tx, l.hoja, r.n_orden, run, { hash: f.hash, socio_id: r.socio_id, estado: 'REVISION', mensaje: r.problemas.find(p => p.bloquea)?.motivo ?? 'Revisar' });
          for (const p of r.problemas) await issue(tx, run, p);
        });
        return;
      }
      // conflictos: el campo de la matriz ya no es el que dejo la ultima carga (se cambio en la aplicacion)
      const previo = previas.get(r.n_orden) ?? null;
      const aceptados: Cambio[] = [], conflictos: Cambio[] = [];
      for (const c of r.cambios) {
        const k = `${c.tabla}.${c.campo}`;
        if (previo && k in previo && !igualCampo(k, c.antes, previo[k])) conflictos.push(c); else aceptados.push(c);
      }
      const valores = valoresDe(f, actual, r.conservados);
      for (const c of conflictos) valores[`${c.tabla}.${c.campo}`] = previo![`${c.tabla}.${c.campo}`];   // se sigue avisando
      try {
        await db.transaccion(async tx => {
          const hayAlgo = aceptados.length || r.pagos_nuevos.length || !actual;
          const id = hayAlgo ? await aplicar(tx, run, r, f, actual, aceptados) : actual!.id;
          await fila(tx, l.hoja, r.n_orden, run, { hash: f.hash, socio_id: id, estado: hayAlgo ? 'CARGADA' : 'SIN_CAMBIOS',
            mensaje: conflictos.length ? 'Cargada con conflictos: revisar' : hayAlgo ? 'Cargada' : 'Sin cambios', valores });
          for (const p of avisos) await issue(tx, run, p);
          for (const c of conflictos) await issue(tx, run, { hoja: l.hoja, n_orden: r.n_orden, fila: f.fila, columna: `${c.tabla}.${c.campo}`, gravedad: 'REVISION',
            valor: null, motivo: 'Conflicto: se cambió en la aplicación y la hoja dice otra cosa. No se sobrescribió.' });
          if (hayAlgo) { res.cargadas++; res.pagos += r.pagos_nuevos.length; } else res.sin_cambios++;
          res.conflictos += conflictos.length ? 1 : 0;
        });
      } catch (e) {
        if (!ultimoIntento) { pendientes.push(r); return; }
        res.con_error++;
        const motivo = /socio_locales_puesto_unico|duplicate key/i.test(String(e)) ? 'Un puesto de esta ficha sigue asignado a otra ficha de la matriz'
          : 'No se pudo guardar: se reintenta en la próxima carga';
        await db.transaccion(async tx => {
          await fila(tx, l.hoja, r.n_orden, run, { hash: f.hash, socio_id: r.socio_id, estado: 'ERROR', mensaje: motivo });
          await issue(tx, run, { hoja: l.hoja, n_orden: r.n_orden, fila: f.fila, columna: 'FICHA', valor: null, motivo, gravedad: 'REVISION' });
        });
      }
    };
    for (const r of deHoja) if (!solo || solo.has(`${r.hoja}:${r.n_orden}`)) await procesar(r, false);
    for (const r of pendientes) await procesar(r, true);
    res.estado = res.revision || res.conflictos || res.con_error ? 'CON_REVISION' : 'OK';
    await terminar(res.estado, null);
  }
  return resumen;
}

/**
 * Revierte una carga: cada campo vuelve a su valor anterior (en orden inverso) y los pagos que agrego se anulan.
 * Las fichas que la carga creo no se borran (la cuenta de la carga no puede borrar socios): se informan.
 */
export async function revertir(db: Db, ejecucion: number): Promise<{ campos: number; pagos: number; creadas: string[] }> {
  const [run] = await db.q('select id, revertida_en from ingestion.sync_runs where id = $1', [ejecucion]);
  if (!run) throw new Error(`No existe la carga ${ejecucion}`);
  if (run.revertida_en) throw new Error(`La carga ${ejecucion} ya fue revertida`);
  const cambios = await db.q('select socio_id, tabla, campo, antes, despues from ingestion.sync_changes where ejecucion = $1 order by id desc', [ejecucion]);
  const out = { campos: 0, pagos: 0, creadas: [] as string[] };
  const porSocio = new Map<string, Fila[]>();
  cambios.forEach(c => porSocio.set(String(c.socio_id), [...(porSocio.get(String(c.socio_id)) ?? []), c]));
  const leer = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);
  for (const [id, cs] of porSocio) {
    await db.transaccion(async tx => {
      for (const c of cs) {
        const campo = String(c.campo);
        // los si/no de la ficha nunca quedan vacios: si no habia valor (ficha de firmas nueva) vuelven a "no"
        const antes = leer(c.antes) ?? (SI_NO.has(campo) ? false : null);
        if (c.tabla === 'socios' && campo === 'ficha') { out.creadas.push(id); continue; }
        if (c.tabla === 'socios' || c.tabla === 'socio_firmas') {
          if (!(c.tabla === 'socios' ? COLUMNAS_SOCIO : COLUMNAS_FIRMAS).has(campo)) throw new Error(`Campo no permitido: ${campo}`);
          const llave = c.tabla === 'socios' ? 'id' : 'socio_id';
          await tx.q(`update public.${c.tabla} set ${campo} = (jsonb_populate_record(null::public.${c.tabla}, jsonb_build_object($2::text, $3::jsonb))).${campo} where ${llave} = $1`,
            [id, campo, JSON.stringify(antes)]);
          out.campos++;
        } else if (c.tabla === 'socio_locales') {
          await tx.q('delete from public.socio_locales where socio_id = $1', [id]);
          for (const l of (antes ?? []) as (Local & { ubicacion?: string | null })[])
            await tx.q('insert into public.socio_locales (socio_id, orden, puesto_codigo, precio, ubicacion) values ($1,$2,$3,$4,$5)', [id, l.orden, l.puesto_codigo, l.precio, l.ubicacion ?? null]);
          out.campos++;
        } else if (c.tabla === 'socio_pagos') {
          const d = leer(c.despues) as { monto: number; fecha: string };
          const anulados = await tx.q(`update public.socio_pagos set anulado = true, anulado_motivo = $5
            where id = (select id from public.socio_pagos where socio_id = $1 and concepto = $2 and monto = $3 and fecha = $4 and not anulado
                        and nota like 'Carga desde hoja:%' order by creado_en desc limit 1) returning id`,
            [id, campo, d.monto, d.fecha, `Reversa de la carga ${ejecucion}`]);
          out.pagos += anulados.length;
        }
      }
      // la proxima carga vuelve a tratar la ficha como primera vez
      await tx.q('update ingestion.sync_rows set valores = null where socio_id = $1', [id]);
    });
  }
  await db.q('update ingestion.sync_runs set revertida_en = now() where id = $1', [ejecucion]);
  return out;
}
