// Agente de datos: carga desde las hojas de Drive EN MODO PRUEBA (Fase 2).
// Lee las dos hojas, aplica las reglas de docs/MAPEO.md, compara con la matriz y escribe un informe en reports/
// (fuera de git). NO escribe nada en Supabase ni en las hojas: la base se consulta en solo lectura.
//
// Uso:
//   npx tsx scripts/carga-prueba.ts                  (descarga las hojas con los ids de .env)
//   npx tsx scripts/carga-prueba.ts --socios <socios.xlsx> --compradores <compradores.xlsx>
import { mkdirSync, writeFileSync } from 'node:fs';
import { comparar, type Actual } from '../src/lib/carga/comparar';
import { informe } from '../src/lib/carga/informe';
import { ahoraLima, conectar, leerHojas, origenHojas } from './carga-comun';

console.log(`Leyendo las hojas: ${origenHojas()}`);
const lecturas = await leerHojas();
let actuales: Actual[] = [], puestos: Set<string> | null = null;
const conexion = conectar();
if (conexion) { try { ({ actuales, puestos } = await conexion.matriz()); } finally { await conexion.cerrar(); } }

const resultados = comparar(lecturas, actuales, puestos ?? new Set(lecturas.flatMap(l => l.fichas.flatMap(f => f.locales.map(x => x.puesto_codigo)))));
const fecha = ahoraLima();
mkdirSync('reports', { recursive: true });
const salida = `reports/carga-prueba-${fecha}.md`;
writeFileSync(salida, informe(lecturas, resultados, { fecha: fecha.replace('_', ' ').replace('h', ':'), conBase: !!puestos }));
const cuenta = (e: string) => resultados.filter(r => r.estado === e).length;
console.log(`Informe: ${salida}`);
console.log(`Nuevas ${cuenta('NUEVA')} · modificadas ${cuenta('MODIFICADA')} · sin cambios ${cuenta('SIN_CAMBIOS')} · revisión ${cuenta('REVISION')} · no están en la hoja ${cuenta('NO_ESTA_EN_HOJA')}${puestos ? '' : ' (sin comparar con la base)'}`);
for (const l of lecturas) if (l.error) { console.error(`${l.hoja}: ${l.error}`); process.exitCode = 1; }
