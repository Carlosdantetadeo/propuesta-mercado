-- Nombre de quien hizo cada cambio en el historial de la matriz (pedido 2026-12-22).
-- matriz_auditoria, socio_titularidades y socios_eliminados guardan solo el id del usuario
-- (actor_id). perfiles solo deja leer el propio perfil a quien no es admin de Puestos, asi
-- que esta funcion traduce ids a nombres, solo para quien puede leer la matriz (superadmin con 2FA).
create function public.matriz_actores(p_ids uuid[])
returns table (id uuid, nombre text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.matriz_lector()) then
    raise exception 'Sin permiso para ver el historial de la matriz' using errcode = '42501';
  end if;
  return query
  select p.id, coalesce(nullif(btrim(p.nombre), ''), 'Usuario sin nombre')
  from public.perfiles p
  where p.id = any (p_ids);
end;
$$;
revoke all on function public.matriz_actores(uuid[]) from public, anon;
grant execute on function public.matriz_actores(uuid[]) to authenticated;
