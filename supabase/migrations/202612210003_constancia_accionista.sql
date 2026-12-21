-- Constancia de accionista (CONSTANCIA.odt) impresa en bloque desde Documentos (pedido 2026-12-21).
-- Solo socios A, B y C (no compradores). Pueden usarla el superadmin y los asesores.
-- Una sola funcion entrega los datos de los socios elegidos (DNI completo) y registra
-- en documentos_emitidos una emision por socio: cada constancia deja huella.

do $$
declare c text;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.documentos_emitidos'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%reglamento%'
  loop
    execute format('alter table public.documentos_emitidos drop constraint %I', c);
  end loop;
end $$;
alter table public.documentos_emitidos add constraint documentos_emitidos_documentos_check
  check (documentos <@ array['contrato','anexo-i','constancia','reglamento','constancia-accionista']::text[]);

create or replace function public.constancias_accionista(p_socios uuid[], p_fecha date)
returns table (id uuid, n_orden integer, tipo_socio text, item text, nombre text, dni text, estado_civil text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select public.mi_gestion()) is null then
    raise exception 'Sin permiso para generar documentos' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_socios), 0) = 0 then raise exception 'Elige al menos un socio'; end if;
  if cardinality(p_socios) > 500 then raise exception 'Demasiados socios en un solo bloque'; end if;

  insert into public.documentos_emitidos (socio_id, actor_id, documentos, formato, fecha_firma)
  select s.id, (select auth.uid()), array['constancia-accionista'], 'pdf', p_fecha
  from public.socios s
  where s.id = any(p_socios) and s.tipo_socio in ('A','B','C');

  return query
  select s.id, s.n_orden, s.tipo_socio, s.item, s.nombre, s.dni, s.estado_civil
  from public.socios s
  where s.id = any(p_socios) and s.tipo_socio in ('A','B','C')
  order by s.n_orden;
end;
$$;

revoke all on function public.constancias_accionista(uuid[], date) from public, anon;
grant execute on function public.constancias_accionista(uuid[], date) to authenticated;
