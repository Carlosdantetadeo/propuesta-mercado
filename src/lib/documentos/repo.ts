// Acceso a datos del panel de documentos. Supabase: solo via las funciones
// documentos_buscar (enmascarada) y documento_datos (un socio, queda registrado).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Parametros, Socio } from '../matriz/calculo';
import { DemoRepo, numParams, socioDesdeVista } from '../matriz/repo';
import { codigoOrden, segundoTitular } from '../matriz/calculo';
import type { Director, TipoDoc } from './datos';
import { accesoGestion, pedir2FA } from '../gestion/acceso';

export type FilaSocio = {
  id: string; n_orden: number; tipo_socio: string | null; nombre: string; dni: string | null; telefono: string | null;
  distrito: string | null; locales: string[]; estado_civil: string | null; tiene_conyuge: boolean;
  anexo_firmado: boolean; contrato_firmado: boolean; cita_contrato: string | null;
};
export type FilaConstancia = { id: string; n_orden: number; tipo_socio: string; item: string | null; nombre: string; dni: string | null; estado_civil: string | null;
  /** Segundo titular (o conyuge que tambien es titular); segundo_conyuge: es el conyuge. */
  nombre2: string | null; dni2: string | null; segundo_conyuge: boolean };
export type Perfil ={ rol: 'admin' | 'asesor'; nombre: string; editor: boolean };
export type Plantilla = { archivo: string; actualizado: string | null };

export interface DocsRepo {
  modo: 'demo' | 'supabase';
  perfil(): Promise<Perfil | null>;
  buscar(q: string): Promise<FilaSocio[]>;
  /** Datos completos de un socio (la consulta queda registrada). */
  datos(id: string): Promise<{ socio: Socio; params: Parametros }>;
  /** Registra la emision; falla si un comercial pide Word. */
  registrar(id: string, docs: TipoDoc[], formato: 'pdf' | 'word', fechaFirma: string, directorId: string): Promise<void>;
  /** Socios N° 2 a 8, que pueden firmar como director (cargo null si falta el estado civil). */
  directores(): Promise<(Omit<Director, 'cargo'> & { n_orden: number; cargo: Director['cargo'] | null })[]>;
  /** Constancias de accionista en bloque: datos completos de los socios A/B/C elegidos (queda registrado). */
  constancias(ids: string[], fecha: string): Promise<FilaConstancia[]>;
  plantilla(archivo: string): Promise<ArrayBuffer>;
  plantillas(): Promise<Plantilla[]>;
  subirPlantilla(archivo: string, f: File): Promise<void>;
}

const mask = (v: string | null, n = 4) => (!v ? null : v.length <= n ? '•'.repeat(v.length) : '•'.repeat(v.length - n) + v.slice(-n));

export class SupabaseDocsRepo implements DocsRepo {
  modo = 'supabase' as const;
  private cache = new Map<string, ArrayBuffer>();
  constructor(private sb: SupabaseClient) {}

  async perfil() {
    const a = await accesoGestion(this.sb);
    if (!a) return null;
    if (a.acceso === 'superadmin' && !a.con2fa) { pedir2FA(); return new Promise<never>(() => {}); }
    return { rol: a.acceso === 'superadmin' ? 'admin' as const : 'asesor' as const, nombre: a.nombre, editor: a.acceso === 'superadmin' };
  }
  async buscar(q: string) {
    const { data, error } = await this.sb.rpc('documentos_buscar', { p_q: q || null });
    if (error) throw new Error(error.message);
    return (data || []) as FilaSocio[];
  }
  async datos(id: string) {
    const { data, error } = await this.sb.rpc('documento_datos', { p_socio: id });
    if (error) throw new Error(error.message);
    return { socio: socioDesdeVista((data as any).socio), params: numParams((data as any).parametros) };
  }
  async registrar(id: string, docs: TipoDoc[], formato: 'pdf' | 'word', fechaFirma: string, directorId: string) {
    const { error } = await this.sb.rpc('documento_registrar', { p_socio: id, p_documentos: docs, p_formato: formato,
      p_fecha_firma: fechaFirma, p_director: directorId });
    if (error) throw new Error(error.message);
  }
  async directores() {
    const { data, error } = await this.sb.rpc('documentos_directores');
    if (error) throw new Error(error.message);
    return (data || []) as any[];
  }
  async constancias(ids: string[], fecha: string) {
    const { data, error } = await this.sb.rpc('constancias_accionista', { p_socios: ids, p_fecha: fecha });
    if (error) throw new Error(/constancias_accionista/.test(error.message)
      ? 'Falta aplicar en Supabase la migración 202612210004_dos_titulares.sql.' : error.message);
    const filas = (data || []) as FilaConstancia[];
    if (filas.length && !('nombre2' in filas[0])) throw new Error('Falta aplicar en Supabase la migración 202612210004_dos_titulares.sql (dos titulares).');
    return filas;
  }
  async plantilla(archivo: string) {
    if (!this.cache.has(archivo)) {
      const { data, error } = await this.sb.storage.from('plantillas').download(archivo);
      if (error || !data) throw new Error(`No se encontró la plantilla "${archivo}". El superadministrador debe subirla en Plantillas.`);
      this.cache.set(archivo, await data.arrayBuffer());
    }
    return this.cache.get(archivo)!;
  }
  async plantillas() {
    const { data, error } = await this.sb.storage.from('plantillas').list('', { limit: 50 });
    if (error) throw new Error(error.message);
    return (data || []).map(f => ({ archivo: f.name, actualizado: f.updated_at ?? f.created_at ?? null }));
  }
  async subirPlantilla(archivo: string, f: File) {
    const { error } = await this.sb.storage.from('plantillas').upload(archivo, f, { upsert: true, contentType: f.type || undefined });
    if (error) throw new Error(/row-level|policy|Unauthorized/i.test(error.message)
      ? 'Solo el superadministrador, con 2FA activo, puede subir plantillas.'
      : error.message);
    this.cache.delete(archivo);
  }
}

/** Demostracion: socios ficticios de la matriz demo y plantillas de la carpeta local (solo astro dev). */
export class DemoDocsRepo implements DocsRepo {
  modo = 'demo' as const;
  private base = new DemoRepo();
  private subidas = new Map<string, ArrayBuffer>();
  async perfil() { return { rol: 'admin' as const, nombre: 'Demostración', editor: true }; }
  async buscar(q: string) {
    const { socios } = await this.base.cargar();
    const Q = q.trim().toUpperCase();
    return socios.filter(s => !Q || s.nombre.includes(Q) || (segundoTitular(s)?.nombre || '').includes(Q) || codigoOrden(s) === Q
        || s.dni === Q || segundoTitular(s)?.dni === Q || s.locales.some(l => l.codigo === Q))
      .map(s => ({
        id: s.id, n_orden: s.n_orden, tipo_socio: s.tipo_socio, nombre: s.nombre + (segundoTitular(s) ? ` Y ${segundoTitular(s)!.nombre}` : ''),
        dni: mask(s.dni) + (segundoTitular(s) ? ` y ${mask(segundoTitular(s)!.dni)}` : ''), telefono: mask(s.telefono, 3),
        distrito: s.distrito, locales: s.locales.map(l => l.codigo), estado_civil: s.estado_civil, tiene_conyuge: !!(s.conyuge_nombre || s.cocomprador_nombre),
        anexo_firmado: s.firmas.anexo_firmado, contrato_firmado: s.firmas.contrato_firmado, cita_contrato: s.firmas.cita_contrato,
      }));
  }
  async datos(id: string) {
    const c = await this.base.cargar();
    return { socio: c.socios.find(s => s.id === id)!, params: c.params };
  }
  async registrar() { /* en la demo no se registra */ }
  async directores() {
    const { socios } = await this.base.cargar();
    return socios.filter(s => s.n_orden >= 2 && s.n_orden <= 8 && s.tipo_socio !== 'COMPRADOR').map(s => ({
      id: s.id, n_orden: s.n_orden, nombre: s.nombre, dni: s.dni || '',
      cargo: /A$/.test(s.estado_civil || '') ? 'Directora' as const : /O$/.test(s.estado_civil || '') ? 'Director' as const : null,
    }));
  }
  async constancias(ids: string[]) {
    const { socios } = await this.base.cargar();
    return socios.filter(s => ids.includes(s.id) && ['A', 'B', 'C'].includes(s.tipo_socio || ''))
      .sort((a, b) => a.n_orden - b.n_orden)
      .map(s => {
        const t2 = segundoTitular(s);
        return { id: s.id, n_orden: s.n_orden, tipo_socio: s.tipo_socio!, item: s.item, nombre: s.nombre, dni: s.dni, estado_civil: s.estado_civil,
          nombre2: t2?.nombre ?? null, dni2: t2?.dni ?? null, segundo_conyuge: !!t2?.conyuge };
      });
  }
  async plantilla(archivo: string) {
    if (this.subidas.has(archivo)) return this.subidas.get(archivo)!;
    if (!import.meta.env.DEV) throw new Error('Plantillas no disponibles en modo demostración.');
    const r = await fetch(`/__plantillas/${archivo}`);
    if (!r.ok) throw new Error(`No está la plantilla local ${archivo}. Ejecuta: python scripts/crear-plantillas.py`);
    return r.arrayBuffer();
  }
  async plantillas() {
    const out: Plantilla[] = [];
    for (const a of ['contrato.docx', 'anexo-i.docx', 'constancia.docx', 'reglamento.docx']) {
      try { await this.plantilla(a); out.push({ archivo: a, actualizado: null }); } catch { /* falta */ }
    }
    return out;
  }
  async subirPlantilla(archivo: string, f: File) { this.subidas.set(archivo, await f.arrayBuffer()); }
}
