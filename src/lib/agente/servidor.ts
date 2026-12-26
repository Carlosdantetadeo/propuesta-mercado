// Logica del servidor del agente (/api/agent), separada de la ruta para probarla sin red.
// Orden: permiso (en el servidor, nunca en el prompt) -> limite por minuto -> audio a texto -> elegir
// herramienta -> calcular con los datos de quien pregunta -> voz. Si la voz falla, el texto se entrega igual.
import { z } from 'zod';
import { ejecutar, type Contexto, type Respuesta } from './herramientas';
import type { Eleccion, Turno } from './modelo';

export const ENTRADA = z.object({
  pregunta: z.string().trim().max(500).optional(),
  audio: z.object({ datos: z.string().max(4_000_000), tipo: z.string().max(60) }).optional(),
  historial: z.array(z.object({ rol: z.enum(['usuario', 'agente']), texto: z.string().max(1000) })).max(12).default([]),
  voz: z.boolean().default(false),
}).refine(x => !!x.pregunta || !!x.audio, 'Falta la pregunta');
export type Entrada = z.infer<typeof ENTRADA>;

export type Salida = {
  entendi?: string;                  // lo que se transcribio del audio
  respuesta?: Respuesta;             // indicador calculado
  mensaje?: string;                  // aclaracion o fuera de alcance (sin cifras)
  audio?: string;                    // MP3 en base64
  aviso?: string;                    // la voz fallo: el texto se entrega igual
  datosAl: Record<string, string>;   // fin de la ultima carga desde cada hoja de Drive
  modo: 'ia' | 'sin_ia';
};

export type Deps = {
  permitido: () => Promise<boolean>;
  limite: () => boolean;                                        // true = puede preguntar
  transcribir?: (audio: Uint8Array, tipo: string) => Promise<string>;
  elegir: (pregunta: string, historial: Turno[], hoy: string) => Promise<Eleccion>;
  modo: Salida['modo'];
  datos: () => Promise<Omit<Contexto, 'hoy'>>;
  ultimaCarga: () => Promise<Record<string, string>>;
  hablar?: (texto: string) => Promise<string>;
  hoy: string;
};

export class ErrorAgente extends Error {
  constructor(public estado: number, mensaje: string) { super(mensaje); }
}

const MAX_AUDIO = 2_500_000;   // ~30 s de voz
const desdeBase64 = (b64: string) => { try { return Uint8Array.from(atob(b64), c => c.charCodeAt(0)); } catch { return new Uint8Array(); } };

export async function responder(entrada: Entrada, d: Deps): Promise<Salida> {
  if (!(await d.permitido())) throw new ErrorAgente(403, 'Tu cuenta no tiene acceso al agente de indicadores.');
  if (!d.limite()) throw new ErrorAgente(429, 'Hiciste muchas preguntas seguidas. Espera un minuto y vuelve a intentar.');

  let pregunta = entrada.pregunta ?? '';
  let entendi: string | undefined;
  if (entrada.audio) {
    if (!d.transcribir) throw new ErrorAgente(503, 'La voz todavía no está configurada. Escribe la pregunta.');
    const bytes = desdeBase64(entrada.audio.datos);
    if (!bytes.length || bytes.length > MAX_AUDIO) throw new ErrorAgente(413, 'El audio es muy largo. Habla máximo 30 segundos.');
    try { pregunta = await d.transcribir(bytes, entrada.audio.tipo); }
    catch { throw new ErrorAgente(502, 'No pude entender el audio (falló la transcripción). Vuelve a intentar o escribe la pregunta.'); }
    entendi = pregunta;
    if (!pregunta) throw new ErrorAgente(422, 'No escuché nada. Mantén pulsado el botón mientras hablas.');
  }

  let eleccion: Eleccion;
  try { eleccion = await d.elegir(pregunta.slice(0, 500), entrada.historial, d.hoy); }
  catch { throw new ErrorAgente(502, 'El agente no está disponible en este momento (falló el modelo). Vuelve a intentar en un rato.'); }

  const [datosAl, ctx] = await Promise.all([
    d.ultimaCarga().catch(() => ({})),
    eleccion.tipo === 'herramienta' ? d.datos() : Promise.resolve(null),
  ]);
  const salida: Salida = { entendi, datosAl, modo: d.modo };
  if (eleccion.tipo === 'herramienta') salida.respuesta = ejecutar(eleccion.nombre, eleccion.params, { ...ctx!, hoy: d.hoy });
  else salida.mensaje = eleccion.texto;

  if (entrada.voz && d.hablar) {
    try { salida.audio = await d.hablar(salida.respuesta?.voz ?? salida.mensaje ?? ''); }
    catch { salida.aviso = 'No se pudo generar la voz; la respuesta va en texto.'; }
  }
  return salida;
}

/** Limite simple por usuario y minuto (en memoria de cada instancia del servidor). */
export function limitador(maxPorMinuto: number, ahora = () => Date.now()) {
  const marcas = new Map<string, number[]>();
  return (usuario: string) => {
    const t = ahora(), l = (marcas.get(usuario) ?? []).filter(x => t - x < 60_000);
    if (l.length >= maxPorMinuto) { marcas.set(usuario, l); return false; }
    l.push(t); marcas.set(usuario, l);
    return true;
  };
}
