// Acceso a Gestion (/gestion/*): independiente del rol de Puestos. Lo define
// perfiles.acceso_gestion ('superadmin' | 'comercial'), que solo se asigna desde Supabase.
import type { SupabaseClient } from '@supabase/supabase-js';

export type AccesoGestion = { acceso: 'superadmin' | 'comercial'; nombre: string; con2fa: boolean };

export async function accesoGestion(sb: SupabaseClient): Promise<AccesoGestion | null> {
  const uid = (await sb.auth.getUser()).data.user?.id;
  if (!uid) return null;
  const { data } = await sb.from('perfiles').select('nombre,acceso_gestion,sin_2fa').eq('id', uid).maybeSingle();
  if (!data || (data.acceso_gestion !== 'superadmin' && data.acceso_gestion !== 'comercial')) return null;
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  return { acceso: data.acceso_gestion, nombre: data.nombre || (data.acceso_gestion === 'superadmin' ? 'Superadmin' : 'Comercial'), con2fa: aal?.currentLevel === 'aal2' || !!(data as { sin_2fa?: boolean }).sin_2fa };   // sin_2fa: cuenta exenta (202612290002)
}

/** El superadmin siempre trabaja con 2FA: si su sesion no lo tiene, pasa por la verificacion y vuelve. */
export function pedir2FA() {
  location.href = `/gestion/matriz?volver=${encodeURIComponent(location.pathname + location.search)}`;
}

/** Destino seguro despues del 2FA (solo rutas internas de Gestion). */
export function volverA(): string | null {
  const v = new URLSearchParams(location.search).get('volver');
  return v && /^\/gestion\/[a-z]+(\?[\w=&%-]*)?$/.test(v) ? v : null;
}
