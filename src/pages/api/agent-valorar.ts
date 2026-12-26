// 👍 / 👎 del gerente sobre una respuesta del agente. Usa la sesión de quien marca (RLS): solo puede
// valorar sus propias preguntas de las últimas 24 horas, y solo si su cuenta ve los indicadores.
import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

export const prerender = false;

const env = (k: string): string | undefined => process.env[k]?.trim() || undefined;
const ENTRADA = z.object({
  consulta: z.number().int().positive(),
  valoracion: z.union([z.literal(1), z.literal(-1)]),
  comentario: z.string().trim().max(300).optional(),
});
const json = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), {
  status: estado, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

export const POST: APIRoute = async ({ request }) => {
  const url = import.meta.env.PUBLIC_SUPABASE_URL?.trim() || env('PUBLIC_SUPABASE_URL'), anon = import.meta.env.PUBLIC_SUPABASE_ANON_KEY?.trim() || env('PUBLIC_SUPABASE_ANON_KEY');
  if (!url || !anon) return json({ error: 'El servidor no tiene configurada la conexión a la base de datos.' }, 500);
  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return json({ error: 'Inicia sesión para usar el agente.' }, 401);
  let entrada;
  try { entrada = ENTRADA.parse(await request.json()); }
  catch { return json({ error: 'La valoración no es válida.' }, 400); }
  const sb = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await sb.rpc('agente_valorar', { p_id: entrada.consulta, p_valoracion: entrada.valoracion, p_comentario: entrada.comentario ?? null });
  if (error) return json({ error: error.code === '42501' ? 'Tu cuenta no tiene acceso al agente.' : 'No se pudo guardar la valoración.' }, error.code === '42501' ? 403 : 400);
  return json({ ok: true });
};

export const ALL: APIRoute = () => json({ error: 'Usa POST.' }, 405);
