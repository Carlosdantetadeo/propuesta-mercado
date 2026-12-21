-- Dos titulares (pedido 2026-12-21): en el Excel algunas filas traen dos personas y dos DNI
-- en la misma celda ("10403990 Y 06804656"). La importacion las dejo como un solo nombre
-- sin DNI. Aqui:
--   1. socios.conyuge_cotitular: el conyuge tambien es titular (sale en Anexo I, constancia,
--      listas). Si no son conyuges, el segundo titular va en cocomprador_nombre / _dni,
--      que ahora sirve para socios A, B, C y compradores.
--   2. Se separan las 7 filas de socios del Excel "ANEXO I SOCIO A, B Y C OFICIAL" (solo si
--      siguen tal como se importaron) y se marcan los compradores casados 2, 4, 9 y 11-C.
--   3. Busqueda de documentos, bandeja de firmas y constancias muestran a los dos.
-- Requiere 202612180001..202612210003.

-- ---------------------------------------------------------------- 1. columna
alter table public.socios
  add column conyuge_cotitular boolean not null default false,
  add constraint socios_cotitular_con_conyuge check (not conyuge_cotitular or conyuge_nombre is not null);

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

-- ---------------------------------------------------------------- 2. datos del Excel
-- conyuge = true: son esposos (CASADOS en el Excel) -> conyuge + conyuge_cotitular.
-- Si alguien ya corrigio la fila a mano (el nombre ya no es el importado), no se toca.
do $$
declare
  r record;
begin
  for r in select * from (values
    (33,  'JUANA IRENE PARIAMACHI TREJO Y FELIX JUAN GUTIERREZ GUTIERREZ',
          'JUANA IRENE PARIAMACHI TREJO', '10403990', 'FELIX JUAN GUTIERREZ GUTIERREZ', '06804656', false, 'SOLTERA'),
    (48,  'MANUEL HUAMÁN CÁCERES - KIMBERLY PINARES QUINO',
          'MANUEL HUAMÁN CÁCERES', '44732733', 'KIMBERLY PINARES QUINO', '46481087', false, 'SOLTERO'),
    (50,  'TEODORA PAULINA RODRIGUEZ PILLPE DE APONTE Y EBERT CARLOS APONTE CARDENAS',
          'TEODORA PAULINA RODRIGUEZ PILLPE DE APONTE', '10212375', 'EBERT CARLOS APONTE CARDENAS', '09545594', true, 'CASADA'),
    (61,  'GISELA BARZOLA OSORIO Y EVANGELINA QUISPE PAMPA',
          'GISELA BARZOLA OSORIO', '48943366', 'EVANGELINA QUISPE PAMPA', null, false, 'SOLTERA'),
    (89,  'ARELY DIAZ VASQUEZ Y JOSIAS CALEB ALDAHIR LOPEZ RAMIREZ',
          'ARELY DIAZ VASQUEZ', '47004332', 'JOSIAS CALEB ALDAHIR LOPEZ RAMIREZ', '74689904', false, 'SOLTERA'),
    (120, 'ARLITA GUEVARA VALERA Y ELISEO BURGA HERRERA',
          'ARLITA GUEVARA VALERA', '41419981', 'ELISEO BURGA HERRERA', '33669643', true, 'CASADA'),
    (121, 'NELIDA ROJAS CASAS Y DEIVER YOVANI JULCAHUANCA POLO',
          'NELIDA ROJAS CASAS', '42946547', 'DEIVER YOVANI JULCAHUANCA POLO', '43781323', true, 'CASADA')
  ) as t(n, original, nombre1, dni1, nombre2, dni2, conyuge, civil)
  loop
    update public.socios s set
      nombre = r.nombre1,
      dni = coalesce(r.dni1, s.dni),
      estado_civil = case when s.estado_civil is null or s.estado_civil in ('CASADO','CASADA') then r.civil else s.estado_civil end,
      conyuge_nombre = case when r.conyuge then r.nombre2 end,
      conyuge_dni = case when r.conyuge then r.dni2 end,
      conyuge_cotitular = r.conyuge,
      cocomprador_nombre = case when not r.conyuge then r.nombre2 end,
      cocomprador_dni = case when not r.conyuge then r.dni2 end
    where s.n_orden = r.n and s.tipo_socio is distinct from 'COMPRADOR'
      and upper(regexp_replace(btrim(s.nombre), '\s+', ' ', 'g')) = r.original
      and s.conyuge_nombre is null and s.cocomprador_nombre is null;
    if not found then
      raise notice 'Socio N° % no se modifico (ya fue corregido a mano o no existe): revisalo en la matriz', r.n;
    end if;
  end loop;
end $$;

-- compradores casados del Excel de compradores: el conyuge tambien es titular
update public.socios set conyuge_cotitular = true
where tipo_socio = 'COMPRADOR' and n_orden in (2, 4, 9, 11) and conyuge_nombre is not null;

-- ---------------------------------------------------------------- 3. busqueda, firmas, constancias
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
  select s.id, s.n_orden, s.tipo_socio,
    s.nombre || coalesce(' Y ' || t2.nombre, ''),
    public.enmascarar(s.dni) || coalesce(' y ' || public.enmascarar(t2.dni), ''),
    public.enmascarar(s.telefono, 3),
    s.distrito,
    coalesce((select array_agg(l.puesto_codigo order by l.orden) from public.socio_locales l where l.socio_id = s.id), '{}'),
    s.estado_civil, (s.conyuge_nombre is not null or s.cocomprador_nombre is not null),
    coalesce(f.anexo_firmado, false), coalesce(f.contrato_firmado, false), f.cita_contrato
  from public.socios s
  cross join lateral (select coalesce(s.cocomprador_nombre, case when s.conyuge_cotitular then s.conyuge_nombre end) as nombre,
    case when s.cocomprador_nombre is not null then s.cocomprador_dni when s.conyuge_cotitular then s.conyuge_dni end as dni) t2
  left join public.socio_firmas f on f.socio_id = s.id
  where v_q = ''
     or s.nombre like '%' || v_q || '%'
     or coalesce(t2.nombre, '') like '%' || v_q || '%'
     or (case when s.tipo_socio = 'COMPRADOR' then s.n_orden::text || '-C' else s.n_orden::text end) = v_q
     or s.dni = v_q
     or t2.dni = v_q
     or exists (select 1 from public.socio_locales l where l.socio_id = s.id and l.puesto_codigo = v_q)
  order by (s.tipo_socio is not distinct from 'COMPRADOR'), s.n_orden
  limit 500;
end;
$$;

create or replace function public.firmas_bandeja()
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
  select s.id, s.n_orden, s.tipo_socio,
    s.nombre || coalesce(' Y ' || coalesce(s.cocomprador_nombre, case when s.conyuge_cotitular then s.conyuge_nombre end), ''),
    public.enmascarar(s.telefono, 3), s.distrito,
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

-- La constancia nombra a los dos titulares. segundo_conyuge: el segundo es el conyuge.
drop function public.constancias_accionista(uuid[], date);
create function public.constancias_accionista(p_socios uuid[], p_fecha date)
returns table (id uuid, n_orden integer, tipo_socio text, item text, nombre text, dni text, estado_civil text,
  nombre2 text, dni2 text, segundo_conyuge boolean)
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
  select s.id, s.n_orden, s.tipo_socio, s.item, s.nombre, s.dni, s.estado_civil,
    coalesce(s.cocomprador_nombre, case when s.conyuge_cotitular then s.conyuge_nombre end),
    case when s.cocomprador_nombre is not null then s.cocomprador_dni when s.conyuge_cotitular then s.conyuge_dni end,
    s.cocomprador_nombre is null and s.conyuge_cotitular
  from public.socios s
  where s.id = any(p_socios) and s.tipo_socio in ('A','B','C')
  order by s.n_orden;
end;
$$;

revoke all on function public.constancias_accionista(uuid[], date) from public, anon;
grant execute on function public.constancias_accionista(uuid[], date) to authenticated;

-- Resultado para revisar en el SQL Editor: como quedaron las filas con dos titulares.
select case when tipo_socio = 'COMPRADOR' then n_orden || '-C' else n_orden::text end as n,
  nombre, dni, estado_civil,
  coalesce(cocomprador_nombre, conyuge_nombre) as segundo_titular,
  coalesce(cocomprador_dni, conyuge_dni) as dni_segundo,
  case when cocomprador_nombre is not null then 'segundo titular' when conyuge_cotitular then 'cónyuge y titular' end as como
from public.socios
where cocomprador_nombre is not null or conyuge_cotitular
order by tipo_socio is not distinct from 'COMPRADOR', n_orden;
