-- Compradores (decision del usuario 2026-12-20, archivo "ANEXO I - COMPRADORES"):
--   1. Numeracion propia: los compradores van 1-C, 2-C...; el N° de orden se repite entre
--      socios y compradores, pero no dentro de cada grupo.
--   2. Co-comprador: dos personas que compran juntas sin ser conyuges; ambos firman el
--      contrato (los casados siguen usando conyuge_nombre / conyuge_dni).
--   3. Forma de pago: CUOTAS (cronograma) o CONTADO (sin cuotas: 40% a la firma y saldo).
--      Los porcentajes 20% + 20% de los compradores salen de los montos guardados.
--   4. El director firmante sigue siendo un SOCIO N° 2 a 8 (nunca un comprador).
-- Requiere 202612180001..202612190001.

-- ---------------------------------------------------------------- 1. numeracion por grupo
alter table public.socios drop constraint socios_n_orden_key;
create unique index socios_n_orden_por_grupo on public.socios (n_orden, (tipo_socio is not distinct from 'COMPRADOR'));

-- ---------------------------------------------------------------- 2 y 3. columnas nuevas
alter table public.socios
  add column cocomprador_nombre text check (cocomprador_nombre is null or length(btrim(cocomprador_nombre)) between 3 and 200),
  add column cocomprador_dni text check (cocomprador_dni is null or cocomprador_dni ~ '^[0-9]{8}$' or cocomprador_dni ~ '^[A-Z0-9]{9,12}$'),
  add column forma_pago text not null default 'CUOTAS' check (forma_pago in ('CUOTAS','CONTADO')),
  -- el segundo firmante es conyuge O co-comprador, no ambos
  add constraint socios_un_segundo_firmante check (conyuge_nombre is null or cocomprador_nombre is null);

-- La vista usa s.*: se rehace para incluir las columnas nuevas. Al contado no hay cuota.
drop view public.matriz_socios;
create view public.matriz_socios with (security_invoker = true) as
select s.*,
  l.n_locales, l.locales, l.precio_total,
  l.precio_total - s.descuento as precio_final,
  l.precio_total - s.descuento - s.pago_anticipado as monto_pendiente,
  l.precio_total - s.descuento - s.pago_anticipado - s.contrato_10 - s.pago_3_meses as monto_financiar,
  case when s.forma_pago = 'CONTADO' then 0 else
    public.cuota_simulador(l.precio_total - s.descuento - s.pago_anticipado - s.contrato_10 - s.pago_3_meses,
      s.n_cuotas, p.tea, p.desgravamen_mensual, p.portes_mensual) end as cuota_mensual,
  f.anexo_enviado, f.anexo_firmado, f.programado, f.cita_contrato, f.cita_nota,
  f.contrato_firmado, f.letras_pendientes
from public.socios s
cross join public.matriz_parametros p
left join public.socio_firmas f on f.socio_id = s.id
left join lateral (
  select count(*)::integer as n_locales,
    coalesce(sum(sl.precio), 0) as precio_total,
    coalesce(jsonb_agg(jsonb_build_object('orden', sl.orden, 'codigo', sl.puesto_codigo, 'area', pu.area,
      'coeficiente', ca.coeficiente, 'rubro', se.nombre, 'ubicacion', sl.ubicacion, 'precio', sl.precio)
      order by sl.orden), '[]'::jsonb) as locales
  from public.socio_locales sl
  join public.puestos pu on pu.codigo = sl.puesto_codigo
  left join public.sectores se on se.id = pu.sector_id
  left join public.coeficientes_area ca on ca.area = pu.area
  where sl.socio_id = s.id
) l on true;
revoke all on public.matriz_socios from anon;
grant select on public.matriz_socios to authenticated;

-- ---------------------------------------------------------------- busqueda de documentos
-- "12" encuentra al socio N° 12; "12-C" al comprador 12-C. Primero socios, luego compradores.
create or replace function public.documentos_buscar(p_q text default null)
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
    s.estado_civil, (s.conyuge_nombre is not null or s.cocomprador_nombre is not null),
    coalesce(f.anexo_firmado, false), coalesce(f.contrato_firmado, false), f.cita_contrato
  from public.socios s
  left join public.socio_firmas f on f.socio_id = s.id
  where v_q = ''
     or s.nombre like '%' || v_q || '%'
     or coalesce(s.cocomprador_nombre, '') like '%' || v_q || '%'
     or (case when s.tipo_socio = 'COMPRADOR' then s.n_orden::text || '-C' else s.n_orden::text end) = v_q
     or s.dni = v_q
     or s.cocomprador_dni = v_q
     or exists (select 1 from public.socio_locales l where l.socio_id = s.id and l.puesto_codigo = v_q)
  order by (s.tipo_socio is not distinct from 'COMPRADOR'), s.n_orden
  limit 500;
end;
$$;

-- ---------------------------------------------------------------- 4. director: solo socios
create or replace function public.documentos_directores()
returns table (id uuid, n_orden integer, nombre text, dni text, cargo text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select public.mi_gestion()) is null then
    raise exception 'Sin permiso para el panel de documentos' using errcode = '42501';
  end if;
  return query
  select s.id, s.n_orden, s.nombre, s.dni,
    case when s.estado_civil ~ 'A$' then 'Directora' when s.estado_civil ~ 'O$' then 'Director' end
  from public.socios s
  where s.n_orden between 2 and 8 and s.tipo_socio is distinct from 'COMPRADOR'
  order by s.n_orden;
end;
$$;

create or replace function public.documento_registrar(p_socio uuid, p_documentos text[], p_formato text, p_fecha_firma date,
  p_director uuid default null)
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
  if p_director is not null and not exists (select 1 from public.socios where id = p_director and n_orden between 2 and 8
      and tipo_socio is distinct from 'COMPRADOR') then
    raise exception 'El director debe ser uno de los socios N° 2 a 8';
  end if;
  insert into public.documentos_emitidos (socio_id, actor_id, documentos, formato, fecha_firma, director_id)
  values (p_socio, (select auth.uid()), p_documentos, p_formato, p_fecha_firma, p_director);
end;
$$;

-- ---------------------------------------------------------------- eliminar: acepta "12-C"
create or replace function public.matriz_eliminar_socio(p_socio uuid, p_version integer, p_motivo text, p_confirmacion text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.socios%rowtype;
  v_copia jsonb;
  v_codigo text;
begin
  if not (select public.matriz_editor()) then
    raise exception 'Solo el editor de la matriz (con 2FA) puede eliminar' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escribe el motivo de la eliminación'; end if;
  select * into v_s from public.socios where id = p_socio for update;
  if v_s.id is null then raise exception 'Socio no encontrado'; end if;
  if v_s.version <> p_version then
    raise exception 'El socio fue modificado por otra sesión. Actualiza y vuelve a intentar.' using errcode = '40001';
  end if;
  v_codigo := case when v_s.tipo_socio = 'COMPRADOR' then v_s.n_orden::text || '-C' else v_s.n_orden::text end;
  if upper(btrim(coalesce(p_confirmacion, ''))) <> v_codigo then
    raise exception 'El N° de orden escrito no coincide';
  end if;
  select to_jsonb(v) || jsonb_build_object(
      'escaneos', coalesce((select jsonb_agg(to_jsonb(e) order by e.subido_en) from public.firma_escaneos e where e.socio_id = p_socio), '[]'::jsonb),
      'documentos_emitidos', coalesce((select jsonb_agg(to_jsonb(d) order by d.creado_en) from public.documentos_emitidos d where d.socio_id = p_socio), '[]'::jsonb))
    into v_copia
  from public.matriz_socios v where v.id = p_socio;
  insert into public.socios_eliminados (socio_id, n_orden, nombre, motivo, actor_id, copia)
  values (p_socio, v_s.n_orden, v_s.nombre, btrim(p_motivo), (select auth.uid()), v_copia);
  delete from public.socios where id = p_socio;
end;
$$;
