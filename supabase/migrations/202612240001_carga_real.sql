-- Fase 3 del agente de datos: carga real desde las hojas de Drive (2026-12-24). Ver docs/FASE3_PLAN.md.
-- * sync_rows.valores: lo que dejo la ultima carga en cada campo. Si la matriz ya no tiene ese valor, alguien lo
--   cambio en la aplicacion: la carga no lo sobrescribe y lo informa como conflicto.
-- * La reversa de una carga anula (con motivo) los pagos que esa carga agrego: un pago nunca se borra.
-- * carga_estado(): resumen de las cargas para la pestaña "Carga desde hoja" de la matriz (lectores de la
--   matriz con 2FA). El esquema ingestion sigue sin exponerse por la API.

alter table ingestion.sync_rows add column valores jsonb;
alter table ingestion.sync_issues add column fila integer check (fila > 0);
alter table ingestion.sync_runs add column revertida_en timestamptz;

-- la reversa solo puede ANULAR pagos (el trigger socio_pagos_proteger impide cualquier otro cambio)
grant update (anulado, anulado_motivo) on public.socio_pagos to carga_hoja;
create policy carga_pagos_anular on public.socio_pagos for update to carga_hoja using (true) with check (true);

create function public.carga_estado() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
begin
  if not (public.matriz_lector() and public.sesion_con_2fa()) then
    raise exception 'Tu cuenta no tiene acceso a la matriz' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'ejecuciones', coalesce((select jsonb_agg(to_jsonb(r) order by r.id desc) from (
        select id, hoja, modo, estado, inicio, fin, leidas, nuevas, modificadas, sin_cambios, en_revision, con_error,
               revertida_en, (error is not null) as con_falla
        from ingestion.sync_runs order by id desc limit 10) r), '[]'::jsonb),
    -- problemas de la ultima carga real terminada de cada hoja
    'problemas', coalesce((select jsonb_agg(jsonb_build_object('hoja', i.hoja, 'n_orden', i.n_orden, 'fila', i.fila,
        'columna', i.columna, 'valor', i.valor, 'motivo', i.motivo, 'gravedad', i.gravedad) order by i.hoja, i.n_orden, i.id)
      from ingestion.sync_issues i
      where i.ejecucion in (select max(id) from ingestion.sync_runs
                            where modo = 'REAL' and estado in ('OK', 'CON_REVISION') group by hoja)), '[]'::jsonb),
    'filas', coalesce((select jsonb_object_agg(hoja || ':' || estado, n) from (
        select hoja, estado, count(*) as n from ingestion.sync_rows group by hoja, estado) c), '{}'::jsonb));
end;
$$;
revoke all on function public.carga_estado() from public, anon;
grant execute on function public.carga_estado() to authenticated;
