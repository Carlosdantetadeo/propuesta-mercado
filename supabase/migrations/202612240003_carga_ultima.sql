-- Hora de la ultima carga desde las hojas de Drive, para el agente de voz y el tablero (2026-12-24).
-- Sin datos personales: solo la fecha de fin de la ultima carga real terminada de cada hoja.
-- La ven las cuentas que ven el tablero de indicadores (ver_indicadores), igual que indicadores_datos().

create function public.carga_ultima() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
begin
  if not public.ver_indicadores() then
    raise exception 'Tu cuenta no tiene acceso al tablero de indicadores' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_object_agg(hoja, fin), '{}'::jsonb)
    from (select hoja, max(fin) as fin from ingestion.sync_runs
          where modo = 'REAL' and estado in ('OK', 'CON_REVISION') and revertida_en is null
          group by hoja) u
  );
end;
$$;

revoke all on function public.carga_ultima() from public, anon;
grant execute on function public.carga_ultima() to authenticated;
