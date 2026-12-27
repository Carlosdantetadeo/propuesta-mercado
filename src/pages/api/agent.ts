// Servidor del agente de voz (funcion de Vercel). Recibe la sesion de Supabase de quien pregunta y consulta
// con ella (RLS y ver_indicadores), nunca con una clave de servicio. Las claves de Groq, Google y Claude
// solo existen aqui (variables de entorno del servidor). El agente solo lee: no modifica datos.
import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { diaLima } from '../../lib/documentos/datos';
import { leerIndicadores } from '../../lib/indicadores/datos';
import { hablar, tokenVoz, transcribir } from '../../lib/agente/audio';
import { elegirConClaude, elegirSinIA } from '../../lib/agente/modelo';
import { ENTRADA, ErrorAgente, limitador, responder } from '../../lib/agente/servidor';

export const prerender = false;

// Solo process.env (variables del servidor en Vercel). Nunca import.meta.env con clave dinamica: Vite
// copiaria al paquete las variables del equipo donde se compila.
const env = (k: string): string | undefined => process.env[k]?.trim() || undefined;
const limite = limitador(Number(env('AGENT_MAX_QUESTIONS_PER_MINUTE')) || 10);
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
  catch { return json({ error: 'La pregunta no es válida.' }, 400); }

  const sb = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: usuario } = await sb.auth.getUser(token);
  if (!usuario.user) return json({ error: 'Tu sesión venció. Vuelve a iniciar sesión.' }, 401);

  const clave = env('AGENT_MODEL_API_KEY') ?? env('ANTHROPIC_API_KEY');
  // modelo elegido en "Uso del agente" (agente_config); sin la migracion, el de la variable o Haiku
  const elegido = clave ? await sb.rpc('agente_modelo').then(r => (r.error ? null : (r.data as string | null)), () => null) : null;
  const modelo = elegido ?? env('AGENT_MODEL') ?? 'claude-haiku-5-5';
  const claude = clave && modelo !== 'sin_ia' ? clave : undefined;
  const groq = env('GROQ_API_KEY');
  const google = env('GOOGLE_CREDENTIALS_JSON'), googleLocal = env('GOOGLE_APPLICATION_CREDENTIALS');
  try {
    const salida = await responder(entrada, {
      hoy: diaLima(new Date().toISOString()),
      permitido: async () => { const r = await sb.rpc('ver_indicadores'); return r.data === true; },
      limite: () => limite(usuario.user!.id),
      transcribir: groq ? (a, t) => transcribir(a, t, { apiKey: groq, model: env('GROQ_STT_MODEL') ?? 'whisper-large-v3-turbo' }) : undefined,
      elegir: claude
        ? (p, h, hoy) => elegirConClaude(p, h, hoy, { apiKey: claude, model: modelo })
        : async (p, h, hoy) => elegirSinIA(p, hoy, h),
      modo: claude ? 'ia' : 'sin_ia',
      datos: () => leerIndicadores(sb),
      ultimaCarga: async () => { const r = await sb.rpc('carga_ultima'); return r.error ? {} : (r.data as Record<string, string>); },
      registrar: async r => {
        const { data, error } = await sb.rpc('agente_registrar', {
          p_pregunta: r.pregunta, p_por_voz: r.por_voz, p_resultado: r.resultado, p_herramienta: r.herramienta, p_params: r.params,
          p_modo: r.modo, p_modelo: r.modelo, p_ms: r.ms, p_tokens_entrada: r.tokens_entrada, p_tokens_salida: r.tokens_salida, p_costo_usd: r.costo_usd,
        });
        return error ? null : Number(data);
      },
      hablar: google || googleLocal ? t => hablar(t, { token: () => tokenVoz(google), voz: env('GOOGLE_TTS_VOICE') ?? 'es-US-Neural2-A' }) : undefined,
    });
    return json(salida);
  } catch (e) {
    if (e instanceof ErrorAgente) return json({ error: e.message }, e.estado);
    console.error('agente:', e instanceof Error ? e.name : 'error');
    return json({ error: 'No se pudo responder. Vuelve a intentar.' }, 500);
  }
};

export const ALL: APIRoute = () => json({ error: 'Usa POST.' }, 405);
