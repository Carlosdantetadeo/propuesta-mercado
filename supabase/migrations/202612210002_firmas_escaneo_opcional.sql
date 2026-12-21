-- Firmas: el escaneo deja de ser obligatorio (pedido 2026-12-21, para ganar agilidad).
-- Marcar "Anexo I firmado" / "Contrato firmado" ya no exige un escaneo vigente.
-- Se mantiene: desmarcar un paso cumplido solo superadmin; escaneos opcionales, no se borran.
create or replace function public.firma_actualizar(p_socio uuid, p_cambios jsonb, p_actualizado_en timestamptz)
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

  -- pasos booleanos: desmarcar solo admin
  foreach v_k in array array['anexo_enviado','anexo_firmado','programado','contrato_firmado'] loop
    if p_cambios ? v_k then
      v_nuevo := (p_cambios ->> v_k)::boolean;
      if v_nuevo is null then raise exception 'Valor inválido para %', v_k; end if;
      if not v_nuevo and (to_jsonb(v_f) ->> v_k)::boolean and v_rol <> 'superadmin' then
        raise exception 'Solo el superadministrador puede desmarcar un paso ya cumplido' using errcode = '42501';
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
