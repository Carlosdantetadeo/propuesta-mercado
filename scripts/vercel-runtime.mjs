// Despues de `astro build`: el adaptador @astrojs/vercel 7 elige Node 18 cuando no reconoce la version local,
// y Vercel ya no admite Node 18. Fija la funcion del agente (/api/agent) en Node 22.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const raiz = '.vercel/output/functions';
let n = 0;
async function recorrer(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) await recorrer(ruta);
    else if (e.name === '.vc-config.json') {
      const cfg = JSON.parse(await readFile(ruta, 'utf8'));
      if (typeof cfg.runtime === 'string' && cfg.runtime.startsWith('nodejs')) { cfg.runtime = 'nodejs22.x'; await writeFile(ruta, JSON.stringify(cfg, null, 2)); n++; }
    }
  }
}
await recorrer(raiz).catch(e => { if (e.code !== 'ENOENT') throw e; });
console.log(`Funciones de Vercel en Node 22: ${n}`);
