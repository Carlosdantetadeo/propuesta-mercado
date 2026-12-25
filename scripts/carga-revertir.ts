// Revierte una carga real: cada campo vuelve a su valor anterior y los pagos que agregó se anulan con motivo.
// Uso: npx tsx scripts/carga-revertir.ts <número de carga> --confirmar
import { revertir } from '../src/lib/carga/escribir';
import { conectar, tiene } from './carga-comun';

const n = Number(process.argv[2]);
if (!Number.isInteger(n) || n <= 0) { console.error('Uso: npx tsx scripts/carga-revertir.ts <número de carga> --confirmar'); process.exit(1); }
const conexion = conectar();
if (!conexion) { console.error('Falta INGESTION_DATABASE_URL en .env'); process.exit(1); }
try {
  const [run] = await conexion.db.q('select hoja, estado, inicio, revertida_en from ingestion.sync_runs where id = $1', [n]);
  if (!run) throw new Error(`No existe la carga ${n}`);
  const [c] = await conexion.db.q('select count(*)::int as n, count(distinct socio_id)::int as fichas from ingestion.sync_changes where ejecucion = $1', [n]);
  console.log(`Carga ${n} (${run.hoja}, ${run.estado}): ${c.n} cambios en ${c.fichas} fichas.`);
  if (!tiene('confirmar')) { console.log('No se revirtió nada. Agrega --confirmar.'); process.exit(0); }
  const r = await revertir(conexion.db, n);
  console.log(`Revertida: ${r.campos} campos, ${r.pagos} pagos anulados.${r.creadas.length ? ` Fichas creadas por la carga (no se borran): ${r.creadas.length}.` : ''}`);
} finally { await conexion.cerrar(); }
