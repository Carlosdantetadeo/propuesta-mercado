// Voz del agente (solo en el servidor; las claves nunca llegan al navegador).
// Groq transcribe el audio (no se guarda: se envia y se descarta). Google Text-to-Speech lee la respuesta
// en MP3 (lo reproducen Chrome de Android y Safari de iPhone), con la cuenta de servicio del proyecto.
import { GoogleAuth } from 'google-auth-library';

/** Nombres y terminos del negocio para que la transcripcion los escriba bien. */
const VOCABULARIO = 'Mercado Mayorista Naranjal, PROMMASA, puestos, ocupados, disponibles, bloqueados, rubro, abarrotes, frutas, verduras, ' +
  'socios A, socios B, socios C, compradores, Anexo I, contrato, firmas, cobranza, cuotas, saldo, Johana';

export async function transcribir(audio: Uint8Array, tipo: string, cfg: { apiKey: string; model: string }): Promise<string> {
  const ext = /mp4|m4a|aac/.test(tipo) ? 'm4a' : /ogg/.test(tipo) ? 'ogg' : /wav/.test(tipo) ? 'wav' : 'webm';
  const form = new FormData();
  form.append('file', new Blob([audio as BlobPart], { type: tipo || 'audio/webm' }), `pregunta.${ext}`);
  form.append('model', cfg.model);
  form.append('language', 'es');
  form.append('prompt', VOCABULARIO);
  form.append('response_format', 'json');
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${cfg.apiKey}` }, body: form, signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`Groq ${r.status}`);
  const j = (await r.json()) as { text?: string };
  return (j.text ?? '').trim();
}

/** Token de Google para Text-to-Speech. En Vercel, el JSON de la cuenta de servicio va en la variable
 *  GOOGLE_CREDENTIALS_JSON; en local, la ruta en GOOGLE_APPLICATION_CREDENTIALS. Nunca se registra. */
let auth: GoogleAuth | null = null;
export function tokenVoz(credencialesJson?: string): Promise<string> {
  auth ??= new GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    ...(credencialesJson ? { credentials: JSON.parse(credencialesJson) } : {}),
  });
  return auth.getAccessToken().then(t => { if (!t) throw new Error('sin token'); return t; });
}

export async function hablar(texto: string, cfg: { token: () => Promise<string>; voz: string }): Promise<string> {
  const idioma = /^[a-z]{2}-[A-Z]{2}/.exec(cfg.voz)?.[0] ?? 'es-US';
  const r = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await cfg.token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input: { text: texto.slice(0, 600) },
      voice: { languageCode: idioma, name: cfg.voz },
      audioConfig: { audioEncoding: 'MP3', speakingRate: 1.0 },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`Text-to-Speech ${r.status}`);
  const j = (await r.json()) as { audioContent?: string };
  if (!j.audioContent) throw new Error('Text-to-Speech sin audio');
  return j.audioContent;   // MP3 en base64
}
