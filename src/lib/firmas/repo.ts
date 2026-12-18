// Datos del modulo Firmas. Supabase: solo via funciones (firmas_bandeja, firma_actualizar,
// firma_registrar_escaneo, firma_anular_escaneo) y el bucket privado "firmas".
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Firmas } from '../matriz/calculo';
import { DemoRepo } from '../matriz/repo';
import { accesoGestion, pedir2FA } from '../gestion/acceso';

export type DocEscaneo = 'anexo-i' | 'contrato' | 'constancia' | 'reglamento' | 'otro';
export const DOC_ESCANEO: Record<DocEscaneo, string> = {
  'anexo-i': 'Anexo I firmado', contrato: 'Contrato firmado', constancia: 'Constancia de separación', reglamento: 'Reglamento (recepción)', otro: 'Otro documento',
};
export type Escaneo = {
  id: string; documento: DocEscaneo; ruta: string; nombre_archivo: string; tamano: number; subido_en: string;
  subido_por: string | null; anulado: boolean; anulado_motivo: string | null;
};
export type FilaFirma = Firmas & {
  id: string; n_orden: number; tipo_socio: string | null; nombre: string; telefono: string | null; distrito: string | null;
  locales: string[]; actualizado_en: string | null; actualizado_por: string | null; escaneos: Escaneo[];
};
export type CambiosFirma = Partial<Pick<Firmas, 'anexo_enviado' | 'anexo_firmado' | 'programado' | 'cita_contrato' | 'cita_nota' | 'contrato_firmado' | 'letras_pendientes'>>;
export type Perfil = { rol: 'admin' | 'asesor'; nombre: string };

export class ConflictoFirma extends Error {}

export interface FirmasRepo {
  modo: 'demo' | 'supabase';
  perfil(): Promise<Perfil | null>;
  bandeja(): Promise<FilaFirma[]>;
  actualizar(id: string, cambios: CambiosFirma, actualizadoEn: string | null): Promise<void>;
  subirEscaneo(id: string, doc: DocEscaneo, archivo: File): Promise<void>;
  verEscaneo(e: Escaneo): Promise<string>;
  anularEscaneo(id: string, motivo: string): Promise<void>;
}

export const TIPOS_ARCHIVO = ['application/pdf', 'image/jpeg', 'image/png'];
export const MAX_ARCHIVO = 20 * 1024 * 1024;

export function validarArchivo(f: File) {
  if (!TIPOS_ARCHIVO.includes(f.type)) return 'Solo se aceptan PDF, JPG o PNG.';
  if (f.size > MAX_ARCHIVO) return 'El archivo pesa más de 20 MB. Escanéalo en menor resolución.';
  if (!f.size) return 'El archivo está vacío.';
  return null;
}

const ext = (f: File) => (f.type === 'application/pdf' ? 'pdf' : f.type === 'image/png' ? 'png' : 'jpg');

export class SupabaseFirmasRepo implements FirmasRepo {
  modo = 'supabase' as const;
  constructor(private sb: SupabaseClient) {}
  async perfil() {
    const a = await accesoGestion(this.sb);
    if (!a) return null;
    if (a.acceso === 'superadmin' && !a.con2fa) { pedir2FA(); return new Promise<never>(() => {}); }
    return { rol: a.acceso === 'superadmin' ? 'admin' as const : 'asesor' as const, nombre: a.nombre };
  }
  async bandeja() {
    const { data, error } = await this.sb.rpc('firmas_bandeja');
    if (error) throw new Error(error.message);
    return (data || []) as FilaFirma[];
  }
  async actualizar(id: string, cambios: CambiosFirma, actualizadoEn: string | null) {
    const { error } = await this.sb.rpc('firma_actualizar', { p_socio: id, p_cambios: cambios, p_actualizado_en: actualizadoEn });
    if (error) { if (error.code === '40001') throw new ConflictoFirma(error.message); throw new Error(error.message); }
  }
  async subirEscaneo(id: string, doc: DocEscaneo, archivo: File) {
    const ruta = `${id}/${doc}-${Date.now()}.${ext(archivo)}`;
    const up = await this.sb.storage.from('firmas').upload(ruta, archivo, { upsert: false, contentType: archivo.type });
    if (up.error) throw new Error('No se pudo subir el archivo: ' + up.error.message);
    const { error } = await this.sb.rpc('firma_registrar_escaneo', {
      p_socio: id, p_documento: doc, p_ruta: ruta, p_nombre: archivo.name, p_tamano: archivo.size, p_marcar: true,
    });
    if (error) throw new Error(error.message);
  }
  async verEscaneo(e: Escaneo) {
    const { data, error } = await this.sb.storage.from('firmas').createSignedUrl(e.ruta, 120);
    if (error || !data) throw new Error('No se pudo abrir el archivo.');
    return data.signedUrl;
  }
  async anularEscaneo(id: string, motivo: string) {
    const { error } = await this.sb.rpc('firma_anular_escaneo', { p_escaneo: id, p_motivo: motivo });
    if (error) throw new Error(error.message);
  }
}

/** Demostracion en memoria con los socios ficticios de la matriz demo (mismas reglas que la base). */
export class DemoFirmasRepo implements FirmasRepo {
  modo = 'demo' as const;
  private filas: FilaFirma[] | null = null;
  private archivos = new Map<string, string>();
  async perfil() { return { rol: 'admin' as const, nombre: 'Demostración' }; }
  private async datos() {
    if (!this.filas) {
      const { socios } = await new DemoRepo().cargar();
      this.filas = socios.map(s => ({
        ...s.firmas, id: s.id, n_orden: s.n_orden, tipo_socio: s.tipo_socio, nombre: s.nombre,
        telefono: s.telefono ? '•'.repeat(s.telefono.length - 3) + s.telefono.slice(-3) : null, distrito: s.distrito,
        locales: s.locales.map(l => l.codigo), actualizado_en: null, actualizado_por: null, escaneos: [],
      }));
    }
    return this.filas;
  }
  async bandeja() { return structuredClone(await this.datos()); }
  private async fila(id: string, actualizadoEn: string | null) {
    const f = (await this.datos()).find(x => x.id === id)!;
    if (f.actualizado_en !== actualizadoEn) throw new ConflictoFirma('Otra persona actualizó este socio. Recarga para ver lo último.');
    return f;
  }
  private tocar(f: FilaFirma) { f.actualizado_en = new Date().toISOString(); f.actualizado_por = 'Demostración'; }
  async actualizar(id: string, c: CambiosFirma, actualizadoEn: string | null) {
    const f = await this.fila(id, actualizadoEn);
    for (const k of ['anexo_firmado', 'contrato_firmado'] as const) {
      const doc = k === 'anexo_firmado' ? 'anexo-i' : 'contrato';
      if (c[k] && !f[k] && !f.escaneos.some(e => e.documento === doc && !e.anulado)) throw new Error('Primero sube el escaneo del documento firmado');
    }
    Object.assign(f, c);
    this.tocar(f);
  }
  async subirEscaneo(id: string, doc: DocEscaneo, archivo: File) {
    const f = (await this.datos()).find(x => x.id === id)!;
    const e: Escaneo = { id: crypto.randomUUID(), documento: doc, ruta: `${id}/${doc}-${Date.now()}`, nombre_archivo: archivo.name,
      tamano: archivo.size, subido_en: new Date().toISOString(), subido_por: 'Demostración', anulado: false, anulado_motivo: null };
    this.archivos.set(e.id, URL.createObjectURL(archivo));
    f.escaneos.unshift(e);
    if (doc === 'anexo-i') { f.anexo_enviado = true; f.anexo_firmado = true; }
    if (doc === 'contrato') f.contrato_firmado = true;
    this.tocar(f);
  }
  async verEscaneo(e: Escaneo) {
    const u = this.archivos.get(e.id);
    if (!u) throw new Error('Archivo no disponible en la demostración.');
    return u;
  }
  async anularEscaneo(id: string, motivo: string) {
    if (motivo.trim().length < 5) throw new Error('Escribe el motivo (mínimo 5 caracteres).');
    const f = (await this.datos()).find(x => x.escaneos.some(e => e.id === id))!;
    const e = f.escaneos.find(x => x.id === id)!;
    e.anulado = true; e.anulado_motivo = motivo.trim();
    if (!f.escaneos.some(x => x.documento === e.documento && !x.anulado)) {
      if (e.documento === 'anexo-i') f.anexo_firmado = false;
      if (e.documento === 'contrato') f.contrato_firmado = false;
    }
    this.tocar(f);
  }
}
