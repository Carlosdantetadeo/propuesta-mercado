-- Tablero de indicadores: puestos liberados en el plano (app), sacados de la auditoria de puestos.
-- Liberado = el puesto estaba vendido o separado y paso a disponible ("Liberar puesto" del panel o
-- del plano). Solo fecha, puesto y estado anterior: sin datos del ocupante.
create function public.indicadores_liberaciones() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
begin
  if not public.ver_indicadores() then
    raise exception 'Tu cuenta no tiene acceso al tablero de indicadores' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'fecha', (a.creada_en at time zone 'America/Lima')::date, 'codigo', a.despues->>'codigo', 'antes', a.antes->>'estado')
      order by a.creada_en), '[]'::jsonb)
    from public.auditoria a
    where a.antes->>'estado' in ('vendido', 'separado') and a.despues->>'estado' = 'disponible');
end;
$$;
revoke all on function public.indicadores_liberaciones() from public, anon;
grant execute on function public.indicadores_liberaciones() to authenticated;
