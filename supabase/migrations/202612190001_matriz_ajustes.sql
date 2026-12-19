-- Ajustes pedidos el 2026-12-19. Requiere 202612180001..0003.
--   1. Ya no entran socios nuevos, solo COMPRADORES: 4a categoria en la misma matriz.
--   2. Se quita el correo de la matriz (no se usa).
--   3. Eliminar socio: solo el editor (2FA), con motivo y doble confirmacion (N° de orden);
--      antes de borrar se guarda una copia completa en socios_eliminados (no editable).
--   4. Director firmante: el comercial elige, al emitir, UN director entre los socios
--      N° de orden 2 a 8 (el Gerente General, N° 1, es fijo en las plantillas).
--      Cada emision registra que director firmo.
--   5. La fecha limite del 2.o 10% ya no se escribe: se calcula al emitir (firma + 3 meses).
--      socios.fecha_pago_3_meses queda solo como dato historico de la importacion.

-- ---------------------------------------------------------------- 1. compradores
alter table public.socios drop constraint socios_tipo_socio_check;
alter table public.socios add constraint socios_tipo_socio_check
  check (tipo_socio in ('A','B','C','COMPRADOR'));

-- ---------------------------------------------------------------- 2. sin correo
-- La vista usa s.*: se rehace sin la columna.
drop view public.matriz_socios;
alter table public.socios drop column email;

create view public.matriz_socios with (security_invoker = true) as
select s.*,
  l.n_locales, l.locales, l.precio_total,
  l.precio_total - s.descuento as precio_final,
  l.precio_total - s.descuento - s.pago_anticipado as monto_pendiente,
  l.precio_total - s.descuento - s.pago_anticipado - s.contrato_10 - s.pago_3_meses as monto_financiar,
  public.cuota_simulador(l.precio_total - s.descuento - s.pago_anticipado - s.contrato_10 - s.pago_3_meses,
    s.n_cuotas, p.tea, p.desgravamen_mensual, p.portes_mensual) as cuota_mensual,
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

-- ---------------------------------------------------------------- 3. eliminar con historial
create table public.socios_eliminados (
  id bigint generated always as identity primary key,
  socio_id uuid not null,
  n_orden integer not null,
  nombre text not null,
  motivo text not null check (length(btrim(motivo)) >= 5),
  actor_id uuid,
  -- fila completa de matriz_socios + escaneos (rutas en el bucket "firmas", que no se
  -- borran) + documentos emitidos
  copia jsonb not null,
  eliminado_en timestamptz not null default now()
);
alter table public.socios_eliminados enable row level security;
revoke all on public.socios_eliminados from anon, authenticated;
grant select on public.socios_eliminados to authenticated;
create policy socios_eliminados_leer on public.socios_eliminados for select to authenticated
  using ((select public.matriz_lector()));
-- sin politicas de escritura: solo matriz_eliminar_socio (security definer) inserta.

create function public.matriz_eliminar_socio(p_socio uuid, p_version integer, p_motivo text, p_confirmacion text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.socios%rowtype;
  v_copia jsonb;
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
  -- segunda confirmacion: el usuario escribio el N° de orden
  if btrim(coalesce(p_confirmacion, '')) <> v_s.n_orden::text then
    raise exception 'El N° de orden escrito no coincide';
  end if;
  select to_jsonb(v) || jsonb_build_object(
      'escaneos', coalesce((select jsonb_agg(to_jsonb(e) order by e.subido_en) from public.firma_escaneos e where e.socio_id = p_socio), '[]'::jsonb),
      'documentos_emitidos', coalesce((select jsonb_agg(to_jsonb(d) order by d.creado_en) from public.documentos_emitidos d where d.socio_id = p_socio), '[]'::jsonb))
    into v_copia
  from public.matriz_socios v where v.id = p_socio;
  insert into public.socios_eliminados (socio_id, n_orden, nombre, motivo, actor_id, copia)
  values (p_socio, v_s.n_orden, v_s.nombre, btrim(p_motivo), (select auth.uid()), v_copia);
  -- locales, firmas, escaneos (filas) y emisiones se van en cascada; cada borrado queda
  -- ademas en matriz_auditoria por los triggers.
  delete from public.socios where id = p_socio;
end;
$$;
revoke all on function public.matriz_eliminar_socio(uuid,integer,text,text) from public, anon;
grant execute on function public.matriz_eliminar_socio(uuid,integer,text,text) to authenticated;

-- ---------------------------------------------------------------- 4. director firmante
-- Socios N° 2 a 8 que pueden firmar como director. El cargo sale del estado civil
-- (CASADA/SOLTERA/... -> Directora; CASADO/SOLTERO/... -> Director); null si no se sabe.
create function public.documentos_directores()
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
  where s.n_orden between 2 and 8
  order by s.n_orden;
end;
$$;
revoke all on function public.documentos_directores() from public, anon;
grant execute on function public.documentos_directores() to authenticated;

alter table public.documentos_emitidos add column director_id uuid;

drop function public.documento_registrar(uuid, text[], text, date);
create function public.documento_registrar(p_socio uuid, p_documentos text[], p_formato text, p_fecha_firma date,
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
  if p_director is not null and not exists (select 1 from public.socios where id = p_director and n_orden between 2 and 8) then
    raise exception 'El director debe ser uno de los socios N° 2 a 8';
  end if;
  insert into public.documentos_emitidos (socio_id, actor_id, documentos, formato, fecha_firma, director_id)
  values (p_socio, (select auth.uid()), p_documentos, p_formato, p_fecha_firma, p_director);
end;
$$;
revoke all on function public.documento_registrar(uuid,text[],text,date,uuid) from public, anon;
grant execute on function public.documento_registrar(uuid,text[],text,date,uuid) to authenticated;
