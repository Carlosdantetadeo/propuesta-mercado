// Acceso a datos de la matriz. Dos implementaciones con la misma interfaz:
//  - supabase: tablas/vista de 202612180001_matriz_socios.sql (RLS: admin+2FA lee,
//    editor unico+2FA escribe).
//  - demo: en memoria, con socios FICTICIOS, para ver la interfaz sin base de datos.
import type { SupabaseClient } from '@supabase/supabase-js';
import { codigoOrden, firmasVacias, mismoGrupo, type Firmas, type Local, type Parametros, type Socio } from './calculo';
import type { Pago, PagoNuevo } from './pagos';

/** precio = precio de lista del puesto (catalogo, tabla puestos); el pactado con el socio va en socio_locales. */
export type PuestoRef = { codigo: string; area: number | null; precio: number | null; estado: string; rubro: string | null };
/** actor = nombre de quien hizo el cambio; SIN_USUARIO si se hizo directo en Supabase; null si no se pudo saber. */
export type Cambio = { creada_en: string; tabla: string; accion: string; actor: string | null; antes: any; despues: any };
export const SIN_USUARIO = 'Supabase (sin usuario)';
export type Carga = {
  socios: Socio[]; params: Parametros; coefs: Map<number, number>; puestos: PuestoRef[];
  editor: boolean; nombre: string;
};
export type LocalInput = { codigo: string; precio: number; ubicacion: string | null };
export type DatosSocio = Omit<Socio, 'id' | 'version' | 'locales' | 'firmas' | 'pagos'>;
/** Copia de un socio eliminado (historial; no se edita ni se borra). */
export type Eliminado = { eliminado_en: string; n_orden: number; nombre: string; motivo: string; actor: string | null; copia: any };
/** Datos personales del titular que entra en un cambio de titularidad. */
export type NuevoTitular = Pick<Socio, 'nombre' | 'dni' | 'copia_dni' | 'fecha_nacimiento' | 'dni_caducidad' | 'dni_no_caduca'
  | 'telefono' | 'direccion' | 'distrito' | 'ciudad' | 'estado_civil' | 'conyuge_nombre' | 'conyuge_dni' | 'conyuge_cotitular'
  | 'cocomprador_nombre' | 'cocomprador_dni'>;
/** Un cambio de titularidad registrado (historial; no se edita ni se borra). */
export type Titularidad = { creado_en: string; fecha: string; motivo: string; anterior: any; nuevo: any; actor: string | null };

export interface MatrizRepo {
  modo: 'demo' | 'supabase';
  cargar(): Promise<Carga>;
  /** Crea (sin id) o actualiza un socio. Lanza ConflictoError si otra sesion lo cambio. */
  guardarSocio(datos: DatosSocio, id?: string, version?: number): Promise<{ id: string; version: number }>;
  asignarLocales(id: string, version: number, locales: LocalInput[]): Promise<number>;
  guardarFirmas(id: string, f: Firmas): Promise<void>;
  guardarParametros(p: Parametros): Promise<void>;
  guardarCoeficiente(area: number, coeficiente: number): Promise<void>;
  recargarSocio(id: string, coefs: Map<number, number>, puestos: Map<string, PuestoRef>): Promise<Socio>;
  historial(id: string): Promise<Cambio[]>;
  /** Elimina guardando antes una copia completa. confirmacion = N° de orden escrito por el usuario. */
  eliminarSocio(id: string, version: number, motivo: string, confirmacion: string): Promise<void>;
  eliminados(): Promise<Eliminado[]>;
  /** Cambio de titularidad: entra otra persona; conserva locales, cuotas y pagos; reinicia firmas. Devuelve la nueva version. */
  cambiarTitular(id: string, version: number, fecha: string, motivo: string, nuevo: NuevoTitular): Promise<number>;
  titularidades(id: string): Promise<Titularidad[]>;
  /** Registra un pago (no se edita despues: solo se anula con motivo). */
  registrarPago(p: PagoNuevo): Promise<Pago>;
  anularPago(id: string, motivo: string): Promise<Pago>;
  /** Estado de la carga desde las hojas de Drive (202612240001_carga_real.sql). */
  cargaEstado(): Promise<CargaEstado>;
}

export type CargaEjecucion = { id: number; hoja: string; modo: string; estado: string; inicio: string; fin: string | null; leidas: number;
  nuevas: number; modificadas: number; sin_cambios: number; en_revision: number; con_error: number; revertida_en: string | null; con_falla: boolean };
export type CargaProblema = { hoja: string; n_orden: number | null; fila: number | null; columna: string | null; valor: string | null; motivo: string; gravedad: string };
export type CargaEstado = { ejecuciones: CargaEjecucion[]; problemas: CargaProblema[]; filas: Record<string, number> };

export class ConflictoError extends Error {
  constructor() { super('Este socio fue modificado en otra sesión. Se recargaron sus datos: revisa y vuelve a guardar.'); }
}

const n = (v: any) => (v == null || v === '' ? 0 : Number(v));
const nn = (v: any) => (v == null || v === '' ? null : Number(v));
export const pagoDesdeFila = (r: any): Pago => ({ ...r, monto: n(r.monto), cuota_n: nn(r.cuota_n) });
const COLS_PAGO = 'id,socio_id,fecha,concepto,cuota_n,monto,medio,operacion,nota,anulado,anulado_motivo,anulado_en,registrado_por,creado_en';

export function socioDesdeVista(r: any): Socio {
  const locales: Local[] = (r.locales || []).map((l: any) => ({
    orden: l.orden, codigo: l.codigo, area: nn(l.area), coeficiente: nn(l.coeficiente),
    rubro: l.rubro ?? null, ubicacion: l.ubicacion ?? null, precio: n(l.precio),
  }));
  return {
    id: r.id, n_orden: r.n_orden, tipo_socio: r.tipo_socio, item: r.item, nombre: r.nombre, dni: r.dni,
    copia_dni: !!r.copia_dni, fecha_nacimiento: r.fecha_nacimiento, dni_caducidad: r.dni_caducidad,
    dni_no_caduca: !!r.dni_no_caduca, telefono: r.telefono, direccion: r.direccion,
    estado_civil: r.estado_civil, conyuge_nombre: r.conyuge_nombre, conyuge_dni: r.conyuge_dni,
    conyuge_cotitular: !!r.conyuge_cotitular, cocomprador_nombre: r.cocomprador_nombre ?? null, cocomprador_dni: r.cocomprador_dni ?? null,
    forma_pago: r.forma_pago === 'CONTADO' ? 'CONTADO' : 'CUOTAS',
    ciudad: r.ciudad, distrito: r.distrito, rubro: r.rubro, mercado_actual: r.mercado_actual,
    tipo_comprador: r.tipo_comprador, fecha_registro: r.fecha_registro, aporte: n(r.aporte),
    descuento: n(r.descuento), pago_anticipado: n(r.pago_anticipado), contrato_10: n(r.contrato_10),
    pago_3_meses: n(r.pago_3_meses), fecha_pago_3_meses: r.fecha_pago_3_meses, n_cuotas: nn(r.n_cuotas),
    inicio_cuotas: r.inicio_cuotas, separacion_monto: nn(r.separacion_monto), separacion_fecha: r.separacion_fecha,
    observaciones: r.observaciones, version: r.version, locales,
    firmas: {
      anexo_enviado: !!r.anexo_enviado, anexo_firmado: !!r.anexo_firmado, programado: !!r.programado,
      cita_contrato: r.cita_contrato, cita_nota: r.cita_nota, contrato_firmado: !!r.contrato_firmado,
      letras_pendientes: r.letras_pendientes,
    },
  };
}

export function numParams(p: any): Parametros {
  return { ...p, tea: n(p.tea), desgravamen_mensual: n(p.desgravamen_mensual), portes_mensual: n(p.portes_mensual) };
}

// ======================================================================= Supabase
export class SupabaseRepo implements MatrizRepo {
  modo = 'supabase' as const;
  constructor(private sb: SupabaseClient) {}

  private async todas<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>) {
    const out: T[] = [];
    for (let off = 0; ; off += 1000) {
      const { data, error } = await q(off, off + 999);
      if (error) throw new Error(error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) return out;
    }
  }

  async cargar(): Promise<Carga> {
    const uid = (await this.sb.auth.getUser()).data.user?.id;
    const [perfil, params, coefs, secs] = await Promise.all([
      this.sb.from('perfiles').select('nombre,acceso_gestion').eq('id', uid!).single(),
      this.sb.from('matriz_parametros').select('*').eq('id', 1).maybeSingle(),
      this.sb.from('coeficientes_area').select('area,coeficiente'),
      this.sb.from('sectores').select('id,nombre'),
    ]);
    for (const r of [perfil, params, coefs, secs]) if (r.error) throw new Error(r.error.message);
    if (!params.data) throw new Error('Faltan los parámetros de la matriz (importación inicial no aplicada).');
    const sectores = new Map((secs.data || []).map((s: any) => [s.id, s.nombre]));
    const [socios, puestos, pagos] = await Promise.all([
      this.todas<any>((a, b) => this.sb.from('matriz_socios').select('*').order('n_orden').range(a, b)),
      this.todas<any>((a, b) => this.sb.from('puestos').select('codigo,area,precio,estado,sector_id').order('codigo').range(a, b)),
      this.todas<any>((a, b) => this.sb.from('socio_pagos').select(COLS_PAGO).order('fecha').order('creado_en').order('id').range(a, b)),
    ]);
    const porSocio = new Map<string, Pago[]>();
    for (const r of pagos) { const l = porSocio.get(r.socio_id) ?? []; l.push(pagoDesdeFila(r)); porSocio.set(r.socio_id, l); }
    return {
      socios: socios.map(r => ({ ...socioDesdeVista(r), pagos: porSocio.get(r.id) ?? [] })),
      params: numParams(params.data),
      coefs: new Map((coefs.data || []).map((c: any) => [Number(c.area), Number(c.coeficiente)])),
      puestos: puestos.map(p => ({ codigo: p.codigo, area: nn(p.area), precio: nn(p.precio), estado: p.estado, rubro: sectores.get(p.sector_id) ?? null })),
      editor: perfil.data?.acceso_gestion === 'superadmin',
      nombre: perfil.data?.nombre || 'Administrador',
    };
  }

  async guardarSocio(datos: DatosSocio, id?: string, version?: number) {
    if (!id) {
      const { data, error } = await this.sb.from('socios').insert(datos).select('id,version').single();
      if (error) throw new Error(error.message);
      return data as { id: string; version: number };
    }
    const { data, error } = await this.sb.from('socios').update(datos).eq('id', id).eq('version', version!).select('id,version');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new ConflictoError();
    return data[0] as { id: string; version: number };
  }

  async asignarLocales(id: string, version: number, locales: LocalInput[]) {
    const { data, error } = await this.sb.rpc('matriz_asignar_locales', { p_socio: id, p_version: version, p_locales: locales });
    if (error) {
      if (error.code === '40001') throw new ConflictoError();
      throw new Error(error.message);
    }
    return data as number;
  }

  async guardarFirmas(id: string, f: Firmas) {
    const { error } = await this.sb.from('socio_firmas').upsert({ socio_id: id, ...f, actualizado_en: new Date().toISOString() });
    if (error) throw new Error(error.message);
  }

  async guardarParametros(p: Parametros) {
    const { version, ...resto } = p;
    const { data, error } = await this.sb.from('matriz_parametros').update(resto).eq('id', 1).eq('version', version).select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('Los parámetros fueron cambiados en otra sesión. Recarga la página.');
  }

  async guardarCoeficiente(area: number, coeficiente: number) {
    const { error } = await this.sb.from('coeficientes_area').upsert({ area, coeficiente });
    if (error) throw new Error(error.message);
  }

  async registrarPago(p: PagoNuevo) {
    const { data, error } = await this.sb.from('socio_pagos').insert(p).select(COLS_PAGO).single();
    if (error) throw new Error(error.code === '42501' ? 'Solo el editor de la matriz, con 2FA activo, puede registrar pagos.' : error.message);
    return pagoDesdeFila(data);
  }

  async anularPago(id: string, motivo: string) {
    const { data, error } = await this.sb.from('socio_pagos').update({ anulado: true, anulado_motivo: motivo.trim() }).eq('id', id).select(COLS_PAGO);
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('No se pudo anular: solo el editor de la matriz, con 2FA activo, puede hacerlo.');
    return pagoDesdeFila(data[0]);
  }

  async recargarSocio(id: string) {
    const [v, pg] = await Promise.all([
      this.sb.from('matriz_socios').select('*').eq('id', id).single(),
      this.sb.from('socio_pagos').select(COLS_PAGO).eq('socio_id', id).order('fecha').order('creado_en').order('id'),
    ]);
    if (v.error) throw new Error(v.error.message);
    if (pg.error) throw new Error(pg.error.message);
    return { ...socioDesdeVista(v.data), pagos: (pg.data || []).map(pagoDesdeFila) };
  }

  /** Traduce actor_id a nombre (rpc matriz_actores, 202612220003). Si la funcion no esta aplicada, actor = null. */
  private async conNombres<T extends { actor_id: string | null }>(filas: T[]): Promise<(T & { actor: string | null })[]> {
    const ids = [...new Set(filas.map(f => f.actor_id).filter((x): x is string => !!x))];
    let nombres = new Map<string, string>(), ok = true;
    if (ids.length) {
      const { data, error } = await this.sb.rpc('matriz_actores', { p_ids: ids });
      if (error) ok = false; else nombres = new Map((data || []).map((r: any) => [r.id, r.nombre]));
    }
    return filas.map(f => ({ ...f, actor: !f.actor_id ? SIN_USUARIO : ok ? nombres.get(f.actor_id) ?? 'Usuario eliminado' : null }));
  }

  async historial(id: string): Promise<Cambio[]> {
    const { data, error } = await this.sb.from('matriz_auditoria').select('creada_en,tabla,accion,actor_id,antes,despues')
      .or(`registro_id.eq.${id},despues->>socio_id.eq.${id},antes->>socio_id.eq.${id}`)
      .order('creada_en', { ascending: false }).limit(100);
    if (error) throw new Error(error.message);
    return this.conNombres((data || []) as any[]);
  }

  async eliminarSocio(id: string, version: number, motivo: string, confirmacion: string) {
    const { error } = await this.sb.rpc('matriz_eliminar_socio', { p_socio: id, p_version: version, p_motivo: motivo, p_confirmacion: confirmacion });
    if (error) {
      if (error.code === '40001') throw new ConflictoError();
      throw new Error(error.message);
    }
  }

  async cambiarTitular(id: string, version: number, fecha: string, motivo: string, nuevo: NuevoTitular) {
    const { data, error } = await this.sb.rpc('matriz_cambiar_titular', { p_socio: id, p_version: version, p_fecha: fecha, p_motivo: motivo, p_nuevo: nuevo });
    if (error) {
      if (error.code === '40001') throw new ConflictoError();
      throw new Error(error.message);
    }
    return data as number;
  }

  async titularidades(id: string): Promise<Titularidad[]> {
    const { data, error } = await this.sb.from('socio_titularidades').select('creado_en,fecha,motivo,anterior,nuevo,actor_id')
      .eq('socio_id', id).order('creado_en', { ascending: false });
    if (error) throw new Error(error.message);
    return this.conNombres((data || []) as any[]);
  }

  async cargaEstado(): Promise<CargaEstado> {
    const { data, error } = await this.sb.rpc('carga_estado');
    if (error) throw new Error(error.message);
    return data as CargaEstado;
  }

  async eliminados(): Promise<Eliminado[]> {
    const { data, error } = await this.sb.from('socios_eliminados').select('eliminado_en,n_orden,nombre,motivo,actor_id,copia')
      .order('eliminado_en', { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return this.conNombres((data || []) as any[]);
  }
}

// ======================================================================= Demo
const NOMBRES = ['ROSA', 'JUAN', 'MARIA', 'CARLOS', 'ELENA', 'LUIS', 'CARMEN', 'JORGE', 'ANA', 'PEDRO', 'LUCIA', 'MIGUEL'];
const APELLIDOS = ['DEMO', 'EJEMPLO', 'PRUEBA', 'FICTICIO', 'MUESTRA', 'MODELO'];
const DISTRITOS = ['COMAS', 'CARABAYLLO', 'INDEPENDENCIA', 'LOS OLIVOS', 'PUENTE PIEDRA', 'SAN MARTIN DE PORRES'];
const RUBROS = ['VERDURAS', 'FRUTAS', 'POLLO', 'ABARROTES', 'CARNE', 'PATIO DE COMIDAS'];

export class DemoRepo implements MatrizRepo {
  modo = 'demo' as const;
  private socios: Socio[] = [];
  private cambios: (Cambio & { id: string })[] = [];
  private params: Parametros = {
    tea: 0.17, desgravamen_mensual: 0.0005, portes_mensual: 10, moneda: 'DÓLARES AMERICANOS', banco: 'BANCO DEMO',
    titular_cuenta: 'EMPRESA DEMO S.A.', cuenta_dolares: '000-00-0000000', cci_dolares: '00-000000000000000000',
    cuenta_soles: '000-00-0000001', cci_soles: '00-000000000000000001', vendedor_razon_social: 'EMPRESA DEMO S.A.',
    vendedor_ruc: '20000000000', vendedor_domicilio: 'Dirección de ejemplo 123, Lima', vendedor_partida: '00000000',
    firmante1_nombre: 'FIRMANTE DE EJEMPLO UNO', firmante1_dni: '00000001', firmante1_cargo: 'Gerente General',
    firmante2_nombre: 'FIRMANTE DE EJEMPLO DOS', firmante2_dni: '00000002', firmante2_cargo: 'Directora', version: 1,
  };
  private coefs = new Map<number, number>([[9, 0.00098], [10, 0.001]]);
  private puestos: PuestoRef[] = [
    ...Array.from({ length: 300 }, (_, i) => ({ codigo: `A-${i + 1}`, area: 9, precio: i % 4 ? 66000 : 71000, estado: 'vendido', rubro: RUBROS[i % 5] })),
    ...Array.from({ length: 40 }, (_, i) => ({ codigo: `C-${1001 + i}`, area: i % 3 ? 9 : 10, precio: i % 3 ? 71000 : 77000, estado: 'vendido', rubro: 'PATIO DE COMIDAS' })),
  ];

  constructor() {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
    let siguientePuesto = 1;
    for (let i = 1; i <= 36; i++) {
      const tipo = (['A', 'A', 'B', 'C'] as const)[i % 4];
      const nLoc = [1, 2, 3, 5][i % 4];
      const locales: Local[] = Array.from({ length: nLoc }, (_, k) => {
        const codigo = `A-${siguientePuesto++}`;
        return { orden: k + 1, codigo, area: 9, coeficiente: 0.00098, rubro: null, ubicacion: k === 0 ? 'ESQUINA' : 'CENTRO', precio: k === 0 ? 66000 : 55000 };
      });
      const total = locales.reduce((a, l) => a + l.precio, 0);
      const casado = i % 7 === 0;
      const etapaN = i % 6;
      this.socios.push({
        id: `demo-${i}`, n_orden: i, tipo_socio: i === 5 ? null : tipo, item: null,
        nombre: `${pick(NOMBRES)} ${pick(NOMBRES)} ${pick(APELLIDOS)} ${pick(APELLIDOS)}`,
        dni: i === 9 ? null : String(10000000 + i * 7919).slice(0, 8), copia_dni: i % 5 !== 0,
        fecha_nacimiento: `19${60 + (i % 35)}-0${1 + (i % 9)}-1${i % 9}`, dni_caducidad: i === 11 ? '2025-10-16' : `20${28 + (i % 6)}-05-20`,
        dni_no_caduca: false, telefono: `9${String(10000000 + i * 3571).slice(0, 8)}`,
        direccion: i === 14 ? null : `AV. EJEMPLO ${100 + i} MZ ${String.fromCharCode(65 + (i % 8))} LT ${i}`,
        estado_civil: casado ? 'CASADO' : i % 2 ? 'SOLTERO' : 'SOLTERA',
        conyuge_nombre: casado && i !== 7 ? 'CONYUGE DE EJEMPLO' : null, conyuge_dni: casado && i !== 7 ? '40000000' : null,
        conyuge_cotitular: false, cocomprador_nombre: null, cocomprador_dni: null, forma_pago: 'CUOTAS',
        ciudad: 'LIMA', distrito: pick(DISTRITOS), rubro: pick(RUBROS), mercado_actual: null,
        tipo_comprador: i === 20 ? 'INVERSOR' : 'COMERCIANTE', fecha_registro: '2025-12-05', aporte: 1500,
        descuento: nLoc >= 3 ? 7500 : 0, pago_anticipado: 1500, contrato_10: Math.round(total * 0.1 - 1500),
        pago_3_meses: Math.round(total * 0.1), fecha_pago_3_meses: '2027-02-28', n_cuotas: i % 9 === 0 ? 72 : 60,
        inicio_cuotas: '2028-01-30', separacion_monto: 1500, separacion_fecha: '2026-08-01', observaciones: null,
        version: 1, locales,
        firmas: {
          anexo_enviado: etapaN >= 1, anexo_firmado: etapaN >= 2, programado: etapaN >= 3,
          cita_contrato: etapaN === 3 ? `2026-12-2${i % 8}T15:00:00-05:00` : null, cita_nota: null,
          contrato_firmado: etapaN >= 4, letras_pendientes: etapaN === 4 ? '60 LETRAS' : null,
        },
      });
    }
    // compradores de ejemplo (numeracion propia 1-C, 2-C, 3-C): cuotas, co-compradores y contado
    const comp = (n: number, nombre: string, extra: Partial<Socio>, precios: number[]): Socio => {
      const locales: Local[] = precios.map((precio, k) => ({ orden: k + 1, codigo: `A-${siguientePuesto++}`, area: 9, coeficiente: 0.00098, rubro: null, ubicacion: 'CENTRO', precio }));
      const total = precios.reduce((a, b) => a + b, 0);
      return { ...structuredClone(this.socios[1]), id: `demo-c${n}`, n_orden: n, tipo_socio: 'COMPRADOR', nombre, dni: String(46000000 + n * 1111),
        conyuge_nombre: null, conyuge_dni: null, conyuge_cotitular: false, cocomprador_nombre: null, cocomprador_dni: null, estado_civil: 'SOLTERO',
        aporte: 1000, pago_anticipado: 1000, descuento: 0, contrato_10: total * 0.2 - 1000, pago_3_meses: total * 0.2,
        n_cuotas: 60, inicio_cuotas: '2028-01-30', forma_pago: 'CUOTAS', locales, firmas: firmasVacias(), ...extra };
    };
    this.socios.push(
      comp(1, 'COMPRADOR CONTADO EJEMPLO', { forma_pago: 'CONTADO', descuento: 10650, n_cuotas: null, inicio_cuotas: null }, [71000]),
      comp(2, 'COMPRADORA UNO EJEMPLO', { estado_civil: 'SOLTERA', cocomprador_nombre: 'COCOMPRADOR DOS EJEMPLO', cocomprador_dni: '47000002' }, [66000, 71000]),
      comp(3, 'COMPRADOR TRES EJEMPLO', {}, [71000]),
    );
    for (const s of this.socios) for (const l of s.locales) this.puestos.find(p => p.codigo === l.codigo)!.rubro = s.rubro;
    // pagos de ejemplo: quien firmo pago la firma; algunos tambien el 2.o pago (uno de ellos anulado y vuelto a registrar)
    for (const s of this.socios) {
      s.pagos = [];
      if (!s.firmas.contrato_firmado) continue;
      const pago = (fecha: string, concepto: Pago['concepto'], monto: number, extra: Partial<Pago> = {}): Pago => ({
        id: `pago-${++this.nPago}`, socio_id: s.id, fecha, concepto, cuota_n: null, monto, medio: 'DEPOSITO',
        operacion: String(100000 + this.nPago * 37), nota: null, anulado: false, anulado_motivo: null, anulado_en: null,
        registrado_por: null, creado_en: `${fecha}T15:00:00Z`, ...extra });
      s.pagos.push(pago('2026-09-15', 'FIRMA', s.contrato_10));
      if (s.n_orden % 3 === 0) s.pagos.push(pago('2026-11-20', 'SEGUNDO', s.pago_3_meses));
      if (s.n_orden === 4) s.pagos.unshift(pago('2026-09-14', 'FIRMA', s.contrato_10 * 10,
        { anulado: true, anulado_motivo: 'Monto mal digitado (un cero de más)', anulado_en: '2026-09-15T09:00:00Z' }));
    }
  }
  private nPago = 0;

  private log(id: string, tabla: string, accion: string, antes: any, despues: any) {
    this.cambios.unshift({ id, tabla, accion, antes, despues, actor: 'Editor (demo)', creada_en: new Date().toISOString() });
  }
  private clone<T>(v: T): T { return structuredClone(v); }

  async cargar(): Promise<Carga> {
    return { socios: this.clone(this.socios), params: this.clone(this.params), coefs: new Map(this.coefs),
      puestos: this.clone(this.puestos), editor: true, nombre: 'Demostración' };
  }

  async guardarSocio(datos: DatosSocio, id?: string, version?: number) {
    if (!id) {
      if (this.socios.some(s => s.n_orden === datos.n_orden && mismoGrupo(s.tipo_socio, datos.tipo_socio))) throw new Error(`Ya existe el N° de orden ${codigoOrden(datos)}`);
      const s: Socio = { ...this.clone(datos), id: `demo-${Date.now()}`, version: 1, locales: [], firmas: firmasVacias() };
      this.socios.push(s); this.log(s.id, 'socios', 'insert', null, datos);
      return { id: s.id, version: 1 };
    }
    const s = this.socios.find(x => x.id === id)!;
    if (s.version !== version) throw new ConflictoError();
    const antes: any = {}; for (const k of Object.keys(datos)) antes[k] = (s as any)[k];
    Object.assign(s, this.clone(datos)); s.version++;
    this.log(id, 'socios', 'update', antes, datos);
    return { id, version: s.version };
  }

  async asignarLocales(id: string, version: number, locales: LocalInput[]) {
    const s = this.socios.find(x => x.id === id)!;
    if (s.version !== version) throw new ConflictoError();
    if (locales.length > 6) throw new Error('Máximo 6 locales por socio');
    const codigos = locales.map(l => l.codigo.trim().toUpperCase());
    if (new Set(codigos).size !== codigos.length) throw new Error('Hay puestos repetidos en la lista');
    for (const c of codigos) {
      if (!this.puestos.some(p => p.codigo === c)) throw new Error(`El puesto ${c} no existe en el inventario`);
      const dueno = this.socios.find(o => o.id !== id && o.locales.some(l => l.codigo === c));
      if (dueno) throw new Error(`El puesto ${c} ya pertenece a otro socio (N° ${codigoOrden(dueno)})`);
    }
    const antes = s.locales.map(l => l.codigo);
    s.locales = locales.map((l, i) => {
      const p = this.puestos.find(x => x.codigo === codigos[i])!;
      return { orden: i + 1, codigo: codigos[i], area: p.area, coeficiente: p.area != null ? this.coefs.get(p.area) ?? null : null,
        rubro: p.rubro, ubicacion: l.ubicacion, precio: l.precio };
    });
    s.version++;
    this.log(id, 'socio_locales', 'update', { locales: antes.join(', ') }, { locales: codigos.join(', ') });
    return s.version;
  }

  async guardarFirmas(id: string, f: Firmas) {
    const s = this.socios.find(x => x.id === id)!;
    this.log(id, 'socio_firmas', 'update', s.firmas, f);
    s.firmas = this.clone(f);
  }
  async guardarParametros(p: Parametros) {
    if (p.version !== this.params.version) throw new Error('Los parámetros fueron cambiados en otra sesión.');
    this.params = { ...this.clone(p), version: p.version + 1 };
  }
  async guardarCoeficiente(area: number, coeficiente: number) {
    if (!(coeficiente > 0 && coeficiente < 0.005)) throw new Error('Coeficiente fuera de rango (debe ser menor a 0.5%)');
    this.coefs.set(area, coeficiente);
    for (const s of this.socios) for (const l of s.locales) if (l.area === area) l.coeficiente = coeficiente;
  }
  async recargarSocio(id: string) { return this.clone(this.socios.find(x => x.id === id)!); }
  async historial(id: string) { return this.clone(this.cambios.filter(c => c.id === id)); }

  private borrados: Eliminado[] = [];
  async eliminarSocio(id: string, version: number, motivo: string, confirmacion: string) {
    const i = this.socios.findIndex(x => x.id === id);
    if (i < 0) throw new Error('Socio no encontrado');
    const s = this.socios[i];
    if (s.version !== version) throw new ConflictoError();
    if (motivo.trim().length < 5) throw new Error('Escribe el motivo de la eliminación.');
    if (confirmacion.trim().toUpperCase() !== codigoOrden(s)) throw new Error('El N° de orden escrito no coincide.');
    this.borrados.unshift({ eliminado_en: new Date().toISOString(), n_orden: s.n_orden, nombre: s.nombre, motivo: motivo.trim(),
      actor: 'Editor (demo)', copia: this.clone(s) });
    this.socios.splice(i, 1);
    this.log(id, 'socios', 'delete', { nombre: s.nombre, n_orden: s.n_orden }, null);
  }
  async eliminados() { return this.clone(this.borrados); }
  async cargaEstado(): Promise<CargaEstado> {
    const hace = (min: number) => new Date(Date.now() - min * 60000).toISOString();
    return {
      ejecuciones: [
        { id: 2, hoja: 'SOCIOS', modo: 'REAL', estado: 'CON_REVISION', inicio: hace(32), fin: hace(31), leidas: 183, nuevas: 0, modificadas: 4,
          sin_cambios: 165, en_revision: 2, con_error: 0, revertida_en: null, con_falla: false },
        { id: 3, hoja: 'COMPRADORES', modo: 'REAL', estado: 'OK', inicio: hace(31), fin: hace(31), leidas: 12, nuevas: 0, modificadas: 1,
          sin_cambios: 11, en_revision: 0, con_error: 0, revertida_en: null, con_falla: false },
      ],
      problemas: [
        { hoja: 'SOCIOS', n_orden: 10, fila: 15, columna: 'NUMERACIÓN', valor: 'V-101', motivo: 'El puesto V-101 está en 2 fichas de la hoja', gravedad: 'REVISION' },
        { hoja: 'SOCIOS', n_orden: 12, fila: 17, columna: 'socios.observaciones', valor: null, motivo: 'Conflicto: se cambió en la aplicación y la hoja dice otra cosa. No se sobrescribió.', gravedad: 'REVISION' },
        { hoja: 'SOCIOS', n_orden: 3, fila: 8, columna: 'FECHA DE CADUCIDAD', valor: '1998-05-01', motivo: 'Fecha fuera de rango (queda vacía)', gravedad: 'AVISO' },
      ],
      filas: { 'SOCIOS:CARGADA': 4, 'SOCIOS:SIN_CAMBIOS': 165, 'SOCIOS:REVISION': 2, 'COMPRADORES:SIN_CAMBIOS': 11, 'COMPRADORES:CARGADA': 1 },
    };
  }

  private titulares: (Titularidad & { id: string })[] = [];
  async cambiarTitular(id: string, version: number, fecha: string, motivo: string, nuevo: NuevoTitular) {
    const s = this.socios.find(x => x.id === id);
    if (!s) throw new Error('Socio no encontrado');
    if (s.version !== version) throw new ConflictoError();
    if (!fecha) throw new Error('Indica la fecha del traspaso');
    if (motivo.trim().length < 5) throw new Error('Escribe el motivo del cambio de titularidad');
    if (!nuevo.dni) throw new Error('El DNI del nuevo titular es obligatorio');
    if (s.nombre === nuevo.nombre && s.dni === nuevo.dni) throw new Error('El nuevo titular es la misma persona que el actual (mismo nombre y DNI)');
    const anterior: any = {}; for (const k of Object.keys(nuevo)) anterior[k] = (s as any)[k];
    Object.assign(s, this.clone(nuevo)); s.version++;
    s.firmas = firmasVacias();
    this.titulares.unshift({ id, creado_en: new Date().toISOString(), fecha, motivo: motivo.trim(), anterior, nuevo: this.clone(nuevo), actor: 'Editor (demo)' });
    this.log(id, 'socios', 'update', anterior, nuevo);
    return s.version;
  }
  async titularidades(id: string) { return this.clone(this.titulares.filter(t => t.id === id)); }

  async registrarPago(p: PagoNuevo) {
    const s = this.socios.find(x => x.id === p.socio_id);
    if (!s) throw new Error('Socio no encontrado');
    if (!(p.monto > 0)) throw new Error('El monto debe ser mayor que cero.');
    if ((p.concepto === 'CUOTA') !== (p.cuota_n != null)) throw new Error('Indica el N° de cuota.');
    const nuevo: Pago = { ...this.clone(p), id: `pago-${++this.nPago}`, anulado: false, anulado_motivo: null, anulado_en: null,
      registrado_por: null, creado_en: new Date().toISOString() };
    (s.pagos ??= []).push(nuevo);
    this.log(s.id, 'socio_pagos', 'insert', null, nuevo);
    return this.clone(nuevo);
  }

  async anularPago(id: string, motivo: string) {
    const s = this.socios.find(x => x.pagos?.some(y => y.id === id));
    const pg = s?.pagos!.find(y => y.id === id);
    if (!s || !pg) throw new Error('Pago no encontrado');
    if (pg.anulado) throw new Error('Este pago ya está anulado.');
    if (motivo.trim().length < 5) throw new Error('Escribe el motivo de la anulación.');
    const antes = this.clone(pg);
    Object.assign(pg, { anulado: true, anulado_motivo: motivo.trim(), anulado_en: new Date().toISOString() });
    this.log(s.id, 'socio_pagos', 'update', antes, pg);
    return this.clone(pg);
  }
}
