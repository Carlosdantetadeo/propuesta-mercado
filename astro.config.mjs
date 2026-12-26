import { defineConfig } from 'astro/config';
import tailwind from '@astrojs/tailwind';
import vercel from '@astrojs/vercel/serverless';
import { readFile } from 'node:fs/promises';
import { join } from "node:path";

// Solo en desarrollo (astro dev): sirve las plantillas Word locales (supabase/privado/plantillas,
// fuera de git) en /__plantillas/ para el modo demostracion de /admin/documentos.
// No existe en el build: en produccion las plantillas salen del bucket privado de Supabase.
const plantillasLocales = {
  name: 'plantillas-locales',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__plantillas/', async (req, res) => {
      const archivo = decodeURIComponent((req.url || '').replace(/^\//, '').split('?')[0]);
      if (!/^[a-z-]+\.docx$/.test(archivo)) { res.statusCode = 400; return res.end(); }
      try {
        const buf = await readFile(join(process.cwd(), "supabase/privado/plantillas", archivo));
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.end(buf);
      } catch { res.statusCode = 404; res.end(); }
    });
  },
};

// Sitio estatico (output 'hybrid': todas las paginas se generan en el build) con DOS funciones de servidor:
// /api/agent (el agente de voz) y /api/agent-valorar (👍/👎), ambas con prerender = false. Las redirecciones viven aqui
// porque con el adaptador de Vercel la configuracion de rutas sale del build, no de vercel.json.
export default defineConfig({
  output: 'hybrid',
  adapter: vercel(),
  redirects: {
    '/directorio': '/',
    '/operaciones': '/',
    '/directorio.html': '/',
    '/operaciones.html': '/',
  },
  devToolbar: { enabled: false },
  integrations: [tailwind()],
  vite: { plugins: [plantillasLocales] },
});
