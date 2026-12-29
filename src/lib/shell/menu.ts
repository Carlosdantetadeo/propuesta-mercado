// Menú lateral de la app (app shell). Una sola lista para todas las pantallas con sesión: cada opción dice
// qué permiso de perfiles pide, así que cada cuenta ve solo lo que ya podía abrir (no cambia ningún permiso:
// la base y cada pantalla siguen decidiendo el acceso real).

export type Perfil = {
  rol?: string | null;                 // panel de Puestos: 'admin' | 'asesor' | 'lector'
  acceso_gestion?: string | null;      // 'superadmin' | 'comercial'
  ver_indicadores?: boolean | null;
  subir_tablas?: boolean | null;
  usar_agente?: boolean | null;
};

export type Icono = 'inicio' | 'plano' | 'puestos' | 'tablas' | 'matriz' | 'documentos' | 'firmas' | 'indicadores' | 'agente';
export type Opcion = { id: string; texto: string; href: string; icono: Icono; puede: (p: Perfil) => boolean };
export type Grupo = { id: string; texto: string; icono: Icono; puede: (p: Perfil) => boolean; opciones: Opcion[] };
export type Entrada = Opcion | Grupo;
export type Seccion = { titulo: string; entradas: Entrada[] };

const gestion = (p: Perfil) => p.acceso_gestion === 'superadmin' || p.acceso_gestion === 'comercial';
const siempre = () => true;

export const OPCIONES = {
  plano: { id: 'plano', texto: 'Plano', href: '/plano', icono: 'plano', puede: siempre },
  puestos: { id: 'puestos', texto: 'Puestos', href: '/admin/puestos', icono: 'puestos', puede: p => p.rol === 'admin' },
  tablas: { id: 'tablas', texto: 'Tablas de mercado', href: '/admin/tablas', icono: 'tablas', puede: p => !!p.subir_tablas },
  matriz: { id: 'matriz', texto: 'Matriz', href: '/gestion/matriz', icono: 'matriz', puede: p => p.acceso_gestion === 'superadmin' },
  documentos: { id: 'documentos', texto: 'Documentos', href: '/gestion/documentos', icono: 'documentos', puede: gestion },
  firmas: { id: 'firmas', texto: 'Firmas', href: '/gestion/firmas', icono: 'firmas', puede: gestion },
  indicadores: { id: 'indicadores', texto: 'Indicadores', href: '/admin/indicadores', icono: 'indicadores', puede: p => !!p.ver_indicadores },
  agente: { id: 'agente', texto: 'Agente de voz', href: '/agente', icono: 'agente', puede: p => !!p.ver_indicadores || !!p.usar_agente },
  uso: { id: 'uso', texto: 'Uso del agente', href: '/agente/uso', icono: 'indicadores', puede: p => !!p.ver_indicadores },
} satisfies Record<string, Opcion>;

export const MENU: Seccion[] = [
  { titulo: 'Mercado', entradas: [OPCIONES.plano, OPCIONES.puestos, OPCIONES.tablas] },
  { titulo: 'Socios', entradas: [OPCIONES.matriz, OPCIONES.documentos, OPCIONES.firmas] },
  { titulo: 'Reportes', entradas: [
    OPCIONES.indicadores,
    { id: 'agente-grupo', texto: 'Agente', icono: 'agente', puede: p => OPCIONES.agente.puede(p) || OPCIONES.uso.puede(p), opciones: [OPCIONES.agente, OPCIONES.uso] },
  ] },
];

/** En el Plano (pantalla pública) la barra sale solo a administradores; asesores, comerciales y visitantes ven el plano como siempre. */
export const esAdministrador = (p: Perfil) => p.rol === 'admin' || p.acceso_gestion === 'superadmin' || !!p.ver_indicadores;

export const esGrupo = (e: Entrada): e is Grupo => 'opciones' in e;

/** Inicio = la primera pantalla principal que la cuenta puede abrir (ctadeo: Indicadores; admin: Puestos; comercial: Documentos). */
const ORDEN_INICIO = [OPCIONES.indicadores, OPCIONES.puestos, OPCIONES.matriz, OPCIONES.documentos, OPCIONES.tablas, OPCIONES.plano];
export const inicio = (p: Perfil): string => (ORDEN_INICIO.find(o => o.puede(p)) ?? OPCIONES.plano).href;

/** id de la opción de la pantalla actual (sin barra final ni parámetros). */
export function activa(ruta: string): string | null {
  const r = ruta.replace(/[?#].*$/, '').replace(/\/+$/, '') || '/';
  const todas = Object.values(OPCIONES) as Opcion[];
  return todas.find(o => o.href === r)?.id ?? (r === '/' ? 'plano' : null);
}
