// Agente de datos, Fase 3: carga REAL desde las hojas de Drive a la matriz (docs/FASE3_PLAN.md).
// Antes de escribir guarda una copia de lo que puede tocar en supabase/privado/copias/ (fuera de git); si la copia
// falla, no carga. Escribe con la cuenta carga_hoja. Las hojas solo se leen.
//
// Uso:
//   npx tsx scripts/carga-real.ts --confirmar                      todas las fichas válidas
//   npx tsx scripts/carga-real.ts --confirmar --solo 19,20,2-C     solo esas fichas (primera prueba)
// Sin --confirmar no escribe: solo dice qué haría.
import { mkdirSync, writeFileSync } from 'node:fs';
import { comparar } from '../src/lib/carga/comparar';
import { cargar } from '../src/lib/carga/escribir';
import { ahoraLima, arg, conectar, leerHojas, origenHojas, tiene, usaCopia } from './carga-comun';

if (usaCopia) { console.error('La copia de prueba no se carga a la matriz: úsala solo con carga-prueba.ts.'); process.exit(1); }

const conexion = conectar();
if (!conexion) { console.error('Falta INGESTION_DATABASE_URL en .env'); process.exit(1); }
const solo = arg('solo') ? new Set(arg('solo')!.split(',').map(x => x.trim()).filter(Boolean)
  .map(x => (/^\d+-C$/i.test(x) ? `COMPRADORES:${parseInt(x, 10)}` : `SOCIOS:${parseInt(x, 10)}`))) : undefined;

try {
  console.log(`Leyendo las hojas: ${origenHojas()}`);
  const lecturas = await leerHojas();
  const { actuales, puestos, copia } = await conexion.matriz();
  const resultados = comparar(lecturas, actuales, puestos);
  const elegidos = resultados.filter(r => !solo || solo.has(`${r.hoja}:${r.n_orden}`));
  const cuenta = (e: string) => elegidos.filter(r => r.estado === e).length;
  console.log(`${solo ? `Fichas elegidas: ${elegidos.length}. ` : ''}Nuevas ${cuenta('NUEVA')} · modificadas ${cuenta('MODIFICADA')} · sin cambios ${cuenta('SIN_CAMBIOS')} · revisión ${cuenta('REVISION')} · no están en la hoja ${cuenta('NO_ESTA_EN_HOJA')}`);
  if (!tiene('confirmar')) { console.log('Modo prueba: no se escribió nada. Agrega --confirmar para cargar.'); process.exit(0); }

  mkdirSync('supabase/privado/copias', { recursive: true });
  const archivo = `supabase/privado/copias/matriz-antes-de-carga-${ahoraLima()}.json`;
  writeFileSync(archivo, JSON.stringify(copia));
  console.log(`Copia guardada: ${archivo}`);

  const resumen = await cargar(conexion.db, lecturas, resultados, actuales, solo);
  for (const r of resumen)
    console.log(`${r.hoja}: carga ${r.ejecucion ?? '-'} ${r.estado}${r.error ? ` (${r.error})` : ''} · cargadas ${r.cargadas} · sin cambios ${r.sin_cambios} · revisión ${r.revision} · conflictos ${r.conflictos} · errores ${r.con_error} · pagos ${r.pagos}`);
  if (resumen.some(r => r.estado === 'CANCELADA')) process.exitCode = 1;
  console.log('Para revertir: npx tsx scripts/carga-revertir.ts <número de carga>');
} finally { await conexion.cerrar(); }
