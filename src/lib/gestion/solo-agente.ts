// Cuentas que SOLO usan el agente (perfiles.usar_agente, el gerente): si abren otro panel no se les
// cierra la sesión (la comparten con la app del agente en el mismo navegador); se las lleva al agente.
import type { SupabaseClient } from '@supabase/supabase-js';

/** true si la cuenta es solo de agente y ya se la está llevando a /agente. */
export async function irAlAgenteSiEsSoloAgente(sb: SupabaseClient | null | undefined): Promise<boolean> {
  if (!sb) return false;
  const { data: s } = await sb.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) return false;
  const { data } = await sb.from('perfiles').select('usar_agente').eq('id', uid).maybeSingle();
  if (!(data as { usar_agente?: boolean } | null)?.usar_agente) return false;
  location.href = '/agente';
  return true;
}
