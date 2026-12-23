// Genera el SQL que carga una tabla de mercado como "ultima tabla guardada" (base del proximo
// comparativo en /admin/tablas). Lleva NOMBRES: se escribe en supabase/privado/ (no va a git).
// Uso: npx tsx scripts/tabla-base-sql.ts "<tabla .md o .xlsx>" <fecha YYYY-MM-DD>
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readSheet } from 'read-excel-file/node';
import { celdasDeMd, contar, leerFilas } from '../src/lib/tablas/mercado';

const [ruta, fecha] = process.argv.slice(2);
if (!ruta || !/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) { console.error('Uso: npx tsx scripts/tabla-base-sql.ts <archivo> <YYYY-MM-DD>'); process.exit(1); }
const t = /\.md$/i.test(ruta) ? leerFilas(celdasDeMd(readFileSync(ruta, 'utf8'))) : leerFilas((await readSheet(ruta)) as unknown[][]);
if (t.filas.length < 900) { console.error(`Solo ${t.filas.length} puestos leidos`); process.exit(1); }
const q = (v: string | number | null) => (v == null ? 'null' : typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);
const salida = `supabase/privado/tabla_mercado_base_${fecha}.sql`;
writeFileSync(salida, [
  `-- Base del comparativo: ${basename(ruta)} (corte ${fecha}). Generado por scripts/tabla-base-sql.ts. CONTIENE NOMBRES.`,
  'begin;', 'delete from public.tabla_mercado_ultima;',
  'insert into public.tabla_mercado_ultima (numero, codigo, original, m2, rubro, precio, estado, status, nombres, apellidos, referencia) values',
  t.filas.map(f => `  (${[f.numero, f.codigo, f.original, f.m2, f.rubro, f.precio, f.estado, f.status, f.nombres, f.apellidos, f.referencia].map(q).join(', ')})`).join(',\n') + ';',
  'commit;', '',
].join('\n'));
console.log(`Escrito ${salida}: ${t.filas.length} puestos`, contar(t), t.avisos);
