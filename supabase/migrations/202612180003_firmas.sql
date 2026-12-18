-- Modulo Firmas: el equipo de Gestion (superadmin y comerciales) lleva el proceso de firma de cada socio:
--   Anexo I enviado -> Anexo I firmado -> cita para firmar contrato -> contrato firmado.
-- Requiere 202612180001_matriz_socios.sql y 202612180002_documentos.sql.
--
-- Reglas:
--   * Los comerciales NO editan socio_firmas directamente (RLS de la matriz): usan
--     firma_actualizar(), que solo toca los campos del proceso de firma.
--   * Marcar "Anexo I firmado" o "Contrato firmado" exige haber subido antes el escaneo
--     firmado de ese documento (firma_registrar_escaneo lo sube y marca en un solo paso).
--   * Desmarcar un paso ya cumplido o anular un escaneo: solo el superadmin (con 2FA).
--   * Los escaneos van a un bucket PRIVADO ("firmas") y no se pueden sobrescribir ni borrar
--     desde la app: quedan como respaldo. Cada cambio queda en matriz_auditoria.

alter table public.socio_firmas add column actualizado_por uuid;

create table public.firma_escaneos (
  id uuid primary key default gen_random_uuid(),
  socio_id uuid not null references public.socios(id) on delete cascade,
  documento text not null check (documento in ('anexo-i','contrato','constancia','reglamento','otro')),
  ruta text not null unique,
  nombre_archivo text not null check (length(nombre_archivo) between 1 and 200),
  tamano integer not null check (tamano > 0),
  subido_por uuid not null,
  subido_en timestamptz not null default now(),
  anulado boolean not null default false,
  anulado_motivo text,
  anulado_por uuid,
  check (not anulado or (anulado_motivo is not null and length(btrim(anulado_motivo)) >= 5))
);
create index firma_escaneos_socio on public.firma_escaneos (socio_id, subido_en desc);
alter table public.firma_escaneos enable row level security;
revoke all on public.firma_escaneos from anon, authenticated;
grant select on public.firma_escaneos to authenticated;
create policy firma_escaneos_leer on public.firma_escaneos for select to authenticated
  using ((select public.mi_gestion()) is not null);
create trigger firma_escaneos_auditoria after insert or update or delete on public.firma_escaneos
  for each row execute function public.matriz_registrar_cambio();

create function public.firmas_equipo() returns text language sql stable security definer set search_path = '' as $$
  select (select public.mi_gestion());
$$;

-- Para la politica de storage (los comerciales no leen la tabla socios por RLS).
create function public.socio_existe(p_id text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.socios s where s.id::text = p_id);
$$;

-- ---------------------------------------------------------------- bandeja
create function public.firmas_bandeja()
returns table (id uuid, n_orden integer, tipo_socio text, nombre text, telefono text, distrito text,
  locales text[], anexo_enviado boolean, anexo_firmado boolean, programado boolean, cita_contrato timestamptz,
  cita_nota text, contrato_firmado boolean, letras_pendientes text, actualizado_en timestamptz,
  actualizado_por text, escaneos jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select public.firmas_equipo()) is null then
    raise exception 'Sin permiso para el módulo de firmas' using errcode = '42501';
  end if;
  return query
  select s.id, s.n_orden, s.tipo_socio, s.nombre, public.enmascarar(s.telefono, 3), s.distrito,
    coalesce((select array_agg(l.puesto_codigo order by l.orden) from public.socio_locales l where l.socio_id = s.id), '{}'),
    coalesce(f.anexo_enviado, false), coalesce(f.anexo_firmado, false), coalesce(f.programado, false),
    f.cita_contrato, f.cita_nota, coalesce(f.contrato_firmado, false), f.letras_pendientes, f.actualizado_en,
    (select p.nombre from public.perfiles p where p.id = f.actualizado_por),
    coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'documento', e.documento, 'ruta', e.ruta,
        'nombre_archivo', e.nombre_archivo, 'tamano', e.tamano, 'subido_en', e.subido_en,
        'subido_por', (select p.nombre from public.perfiles p where p.id = e.subido_por),
        'anulado', e.anulado, 'anulado_motivo', e.anulado_motivo) order by e.subido_en desc)
      from public.firma_escaneos e where e.socio_id = s.id), '[]'::jsonb)
  from public.socios s
  left join public.socio_firmas f on f.socio_id = s.id
  order by s.n_orden;
end;
$$;

-- ---------------------------------------------------------------- cambios de estado
-- p_cambios: solo las claves que cambian. p_actualizado_en: el valor que vio el usuario
-- (null si el socio aun no tenia fila de firmas); si otro lo cambio antes -> error 40001.
create function public.firma_actualizar(p_socio uuid, p_cambios jsonb, p_actualizado_en timestamptz)
returns timestamptz language plpgsql volatile security definer set search_path = '' as $$
declare
  v_rol text := (select public.firmas_equipo());
  v_f public.socio_firmas;
  v_k text;
  v_nuevo boolean;
  v_existia boolean;
begin
  if v_rol is null then raise exception 'Sin permiso para el módulo de firmas' using errcode = '42501'; end if;
  if jsonb_typeof(p_cambios) <> 'object' or p_cambios = '{}'::jsonb then raise exception 'Sin cambios'; end if;
  for v_k in select jsonb_object_keys(p_cambios) loop
    if v_k not in ('anexo_enviado','anexo_firmado','programado','cita_contrato','cita_nota','contrato_firmado','letras_pendientes') then
      raise exception 'Campo no permitido: %', v_k;
    end if;
  end loop;
  if not exists (select 1 from public.socios where id = p_socio) then raise exception 'Socio no encontrado'; end if;

  v_existia := exists (select 1 from public.socio_firmas where socio_id = p_socio);
  insert into public.socio_firmas (socio_id) values (p_socio) on conflict (socio_id) do nothing;
  select * into v_f from public.socio_firmas where socio_id = p_socio for update;
  if (v_existia and p_actualizado_en is distinct from v_f.actualizado_en) or (not v_existia and p_actualizado_en is not null) then
    raise exception 'Otra persona actualizó este socio. Recarga para ver lo último.' using errcode = '40001';
  end if;

  -- pasos booleanos: desmarcar solo admin; marcar firmado exige escaneo vigente
  foreach v_k in array array['anexo_enviado','anexo_firmado','programado','contrato_firmado'] loop
    if p_cambios ? v_k then
      v_nuevo := (p_cambios ->> v_k)::boolean;
      if v_nuevo is null then raise exception 'Valor inválido para %', v_k; end if;
      if not v_nuevo and (to_jsonb(v_f) ->> v_k)::boolean and v_rol <> 'superadmin' then
        raise exception 'Solo el superadministrador puede desmarcar un paso ya cumplido' using errcode = '42501';
      end if;
      if v_nuevo and not (to_jsonb(v_f) ->> v_k)::boolean and v_k in ('anexo_firmado','contrato_firmado')
         and not exists (select 1 from public.firma_escaneos e where e.socio_id = p_socio and not e.anulado
                         and e.documento = case v_k when 'anexo_firmado' then 'anexo-i' else 'contrato' end) then
        raise exception 'Primero sube el escaneo del documento firmado' using errcode = '23514';
      end if;
    end if;
  end loop;

  update public.socio_firmas set
    anexo_enviado = coalesce((p_cambios ->> 'anexo_enviado')::boolean, anexo_enviado),
    anexo_firmado = coalesce((p_cambios ->> 'anexo_firmado')::boolean, anexo_firmado),
    programado = coalesce((p_cambios ->> 'programado')::boolean, programado),
    contrato_firmado = coalesce((p_cambios ->> 'contrato_firmado')::boolean, contrato_firmado),
    cita_contrato = case when p_cambios ? 'cita_contrato' then (p_cambios ->> 'cita_contrato')::timestamptz else cita_contrato end,
    cita_nota = case when p_cambios ? 'cita_nota' then nullif(btrim(p_cambios ->> 'cita_nota'), '') else cita_nota end,
    letras_pendientes = case when p_cambios ? 'letras_pendientes' then nullif(btrim(p_cambios ->> 'letras_pendientes'), '') else letras_pendientes end,
    actualizado_en = clock_timestamp(),
    actualizado_por = (select auth.uid())
  where socio_id = p_socio
  returning actualizado_en into v_f.actualizado_en;
  return v_f.actualizado_en;
end;
$$;

-- ---------------------------------------------------------------- escaneos
-- El archivo ya se subio a storage (bucket firmas, carpeta del socio). Lo registra y,
-- si es el Anexo I o el contrato, marca ese paso como firmado en la misma transaccion.
create function public.firma_registrar_escaneo(p_socio uuid, p_documento text, p_ruta text,
  p_nombre text, p_tamano integer, p_marcar boolean default true)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if (select public.firmas_equipo()) is null then raise exception 'Sin permiso para el módulo de firmas' using errcode = '42501'; end if;
  if split_part(p_ruta, '/', 1) <> p_socio::text then raise exception 'Ruta de archivo inválida'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'firmas' and o.name = p_ruta) then
    raise exception 'El archivo no se subió correctamente; vuelve a intentarlo';
  end if;
  insert into public.firma_escaneos (socio_id, documento, ruta, nombre_archivo, tamano, subido_por)
  values (p_socio, p_documento, p_ruta, left(p_nombre, 200), p_tamano, (select auth.uid()))
  returning id into v_id;
  if p_marcar and p_documento in ('anexo-i','contrato') then
    insert into public.socio_firmas (socio_id) values (p_socio) on conflict (socio_id) do nothing;
    update public.socio_firmas set
      anexo_enviado = anexo_enviado or p_documento = 'anexo-i',
      anexo_firmado = anexo_firmado or p_documento = 'anexo-i',
      contrato_firmado = contrato_firmado or p_documento = 'contrato',
      actualizado_en = clock_timestamp(), actualizado_por = (select auth.uid())
    where socio_id = p_socio;
  end if;
  return v_id;
end;
$$;

-- Anular (no borrar) un escaneo equivocado. Solo admin. Si era el unico escaneo vigente
-- del Anexo I o del contrato, ese paso vuelve a "no firmado".
create function public.firma_anular_escaneo(p_escaneo uuid, p_motivo text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_e public.firma_escaneos;
begin
  if (select public.mi_gestion()) is distinct from 'superadmin' then
    raise exception 'Solo el superadministrador puede anular un escaneo' using errcode = '42501';
  end if;
  update public.firma_escaneos set anulado = true, anulado_motivo = btrim(p_motivo), anulado_por = (select auth.uid())
  where id = p_escaneo and not anulado returning * into v_e;
  if v_e.id is null then raise exception 'Escaneo no encontrado o ya anulado'; end if;
  if v_e.documento in ('anexo-i','contrato') and not exists (select 1 from public.firma_escaneos e
      where e.socio_id = v_e.socio_id and e.documento = v_e.documento and not e.anulado) then
    update public.socio_firmas set
      anexo_firmado = case when v_e.documento = 'anexo-i' then false else anexo_firmado end,
      contrato_firmado = case when v_e.documento = 'contrato' then false else contrato_firmado end,
      actualizado_en = clock_timestamp(), actualizado_por = (select auth.uid())
    where socio_id = v_e.socio_id;
  end if;
end;
$$;

revoke all on function public.socio_existe(text), public.firmas_equipo(), public.firmas_bandeja(), public.firma_actualizar(uuid,jsonb,timestamptz),
  public.firma_registrar_escaneo(uuid,text,text,text,integer,boolean), public.firma_anular_escaneo(uuid,text) from public, anon;
grant execute on function public.socio_existe(text), public.firmas_equipo(), public.firmas_bandeja(), public.firma_actualizar(uuid,jsonb,timestamptz),
  public.firma_registrar_escaneo(uuid,text,text,text,integer,boolean), public.firma_anular_escaneo(uuid,text) to authenticated;

-- ---------------------------------------------------------------- storage privado
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('firmas', 'firmas', false, 20971520, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists firmas_leer on storage.objects;
create policy firmas_leer on storage.objects for select to authenticated
using (bucket_id = 'firmas' and (select public.firmas_equipo()) is not null);

-- subir: solo archivos nuevos dentro de la carpeta de un socio existente (sin update ni delete:
-- un escaneo subido no se puede sobrescribir ni borrar desde la app).
drop policy if exists firmas_subir on storage.objects;
create policy firmas_subir on storage.objects for insert to authenticated
with check (bucket_id = 'firmas' and (select public.firmas_equipo()) is not null
  and (select public.socio_existe(split_part(name, '/', 1))));
