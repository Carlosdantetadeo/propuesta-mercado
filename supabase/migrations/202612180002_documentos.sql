-- Panel de documentos: los comerciales y el superadmin (Gestion) imprimen contrato, Anexo I,
-- constancia y reglamento con los datos de la matriz. Requiere 202612180001_matriz_socios.sql.
--
-- Los comerciales NO leen las tablas de la matriz. Solo tienen dos funciones:
--   * documentos_buscar(q): lista para buscar al socio, con DNI y telefono ENMASCARADOS.
--   * documento_datos(socio): los datos completos de UN socio (para revisar que este
--     completo y llenar los documentos). Cada consulta queda registrada.
--   * documento_registrar(...): registra cada emision (que documentos, PDF o Word, fecha de firma).
-- Asi nadie puede bajar la matriz completa, y cada documento emitido deja huella.
-- El Word editable solo lo puede pedir el superadmin (con 2FA).

create table public.documentos_emitidos (
  id bigint generated always as identity primary key,
  socio_id uuid not null references public.socios(id) on delete cascade,
  actor_id uuid not null,
  documentos text[] not null check (documentos <@ array['contrato','anexo-i','constancia','reglamento']::text[]),
  formato text not null check (formato in ('consulta','pdf','word')),
  fecha_firma date,
  creado_en timestamptz not null default now(),
  check (formato = 'consulta' or cardinality(documentos) > 0)
);
create index documentos_emitidos_socio on public.documentos_emitidos (socio_id, creado_en desc);
alter table public.documentos_emitidos enable row level security;
revoke all on public.documentos_emitidos from anon, authenticated;
grant select on public.documentos_emitidos to authenticated;
create policy documentos_emitidos_admin on public.documentos_emitidos for select to authenticated
  using ((select public.mi_gestion()) = 'superadmin');

create function public.enmascarar(p text, p_visibles integer default 4) returns text
language sql immutable set search_path = '' as $$
  select case when p is null or p = '' then null
    when length(p) <= p_visibles then repeat('•', length(p))
    else repeat('•', length(p) - p_visibles) || right(p, p_visibles) end;
$$;

-- Busqueda para el panel de documentos. Sin q devuelve todos (183 socios hoy);
-- con q filtra por nombre, N° de orden, DNI completo o codigo de puesto.
create function public.documentos_buscar(p_q text default null)
returns table (id uuid, n_orden integer, tipo_socio text, nombre text, dni text, telefono text,
  distrito text, locales text[], estado_civil text, tiene_conyuge boolean, anexo_firmado boolean,
  contrato_firmado boolean, cita_contrato timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := upper(btrim(coalesce(p_q, '')));
begin
  if (select public.mi_gestion()) is null then
    raise exception 'Sin permiso para el panel de documentos' using errcode = '42501';
  end if;
  return query
  select s.id, s.n_orden, s.tipo_socio, s.nombre, public.enmascarar(s.dni), public.enmascarar(s.telefono, 3),
    s.distrito,
    coalesce((select array_agg(l.puesto_codigo order by l.orden) from public.socio_locales l where l.socio_id = s.id), '{}'),
    s.estado_civil, s.conyuge_nombre is not null,
    coalesce(f.anexo_firmado, false), coalesce(f.contrato_firmado, false), f.cita_contrato
  from public.socios s
  left join public.socio_firmas f on f.socio_id = s.id
  where v_q = ''
     or s.nombre like '%' || v_q || '%'
     or s.n_orden::text = v_q
     or s.dni = v_q
     or exists (select 1 from public.socio_locales l where l.socio_id = s.id and l.puesto_codigo = v_q)
  order by s.n_orden
  limit 500;
end;
$$;

-- Datos completos de UN socio. Registra la consulta.
create function public.documento_datos(p_socio uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_rol text := (select public.mi_gestion());
  v_socio jsonb;
begin
  if v_rol is null then
    raise exception 'Sin permiso para generar documentos' using errcode = '42501';
  end if;
  select to_jsonb(v) into v_socio from public.matriz_socios v where v.id = p_socio;
  if v_socio is null then raise exception 'Socio no encontrado'; end if;
  insert into public.documentos_emitidos (socio_id, actor_id, documentos, formato)
  values (p_socio, (select auth.uid()), '{}', 'consulta');
  return jsonb_build_object(
    'socio', v_socio,
    'parametros', (select to_jsonb(p) from public.matriz_parametros p where p.id = 1));
end;
$$;

-- Registra la emision de documentos (que, en que formato, con que fecha de firma).
create function public.documento_registrar(p_socio uuid, p_documentos text[], p_formato text, p_fecha_firma date)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_rol text := (select public.mi_gestion());
begin
  if v_rol is null then
    raise exception 'Sin permiso para generar documentos' using errcode = '42501';
  end if;
  if p_formato not in ('pdf','word') then raise exception 'Formato inválido'; end if;
  if p_formato = 'word' and v_rol <> 'superadmin' then
    raise exception 'El Word editable solo lo descarga el superadministrador (con 2FA)' using errcode = '42501';
  end if;
  insert into public.documentos_emitidos (socio_id, actor_id, documentos, formato, fecha_firma)
  values (p_socio, (select auth.uid()), p_documentos, p_formato, p_fecha_firma);
end;
$$;

revoke all on function public.enmascarar(text,integer), public.documentos_buscar(text),
  public.documento_datos(uuid), public.documento_registrar(uuid,text[],text,date) from public, anon;
grant execute on function public.documentos_buscar(text), public.documento_datos(uuid),
  public.documento_registrar(uuid,text[],text,date) to authenticated;

-- ---------------------------------------------------------------- plantillas
-- Los Word con {campos} (scripts/crear-plantillas.py). Privados: los lee el equipo de
-- Gestion; solo el superadmin los reemplaza.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plantillas', 'plantillas', false, 20971520,
  array['application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists plantillas_lectura on storage.objects;
create policy plantillas_lectura on storage.objects for select to authenticated
using (bucket_id = 'plantillas' and (select public.mi_gestion()) is not null);

drop policy if exists plantillas_editor_subir on storage.objects;
create policy plantillas_editor_subir on storage.objects for insert to authenticated
with check (bucket_id = 'plantillas' and (select public.matriz_editor()));

drop policy if exists plantillas_editor_actualizar on storage.objects;
create policy plantillas_editor_actualizar on storage.objects for update to authenticated
using (bucket_id = 'plantillas' and (select public.matriz_editor()))
with check (bucket_id = 'plantillas' and (select public.matriz_editor()));

drop policy if exists plantillas_editor_eliminar on storage.objects;
create policy plantillas_editor_eliminar on storage.objects for delete to authenticated
using (bucket_id = 'plantillas' and (select public.matriz_editor()));
