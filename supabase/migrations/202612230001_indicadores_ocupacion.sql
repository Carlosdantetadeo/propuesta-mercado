-- Tablero de indicadores (/admin/indicadores): ocupabilidad con su historial diario,
-- ventas, firmas y cobranza.
--
-- ACCESO: NO es parte de Gestion (ni matriz ni asesores). Solo lo ven las cuentas con
-- perfiles.ver_indicadores = true, que se asigna desde el SQL Editor (la usuaria lo
-- definio 2026-12-23 para una sola cuenta; script con el correo en supabase/privado/).
-- Esa cuenta NO lee la matriz: recibe los datos por indicadores_datos(), sin nombres,
-- DNI, telefonos ni direcciones (solo montos, estados de firma y pagos).
--
-- HISTORIAL: una fila por dia (hora de Lima) con cuantos puestos habia en cada estado.
-- La fila del dia se actualiza SOLA cada vez que cambia el estado de algun puesto
-- (trigger por sentencia en public.puestos), venga el cambio de la app, del plano
-- publico o de una importacion pegada en el SQL Editor. Si un dia no hubo cambios,
-- no hay fila: el estado siguio igual que el ultimo dia registrado.
-- Ocupado = vendido; % ocupado = vendidos / total de puestos (informe de diciembre).

alter table public.perfiles add column ver_indicadores boolean not null default false;

create function public.ver_indicadores() returns boolean language sql stable security definer
set search_path = '' as $$
  select coalesce((select p.ver_indicadores from public.perfiles p where p.id = (select auth.uid())), false);
$$;
revoke all on function public.ver_indicadores() from public, anon;
grant execute on function public.ver_indicadores() to authenticated;

create table public.ocupacion_diaria (
  fecha date primary key,
  total integer not null check (total >= 0),
  vendidos integer not null check (vendidos >= 0),
  disponibles integer not null check (disponibles >= 0),
  separados integer not null check (separados >= 0),
  bloqueados integer not null check (bloqueados >= 0),
  origen text not null default 'automatico' check (origen in ('automatico', 'historico')),
  actualizado_en timestamptz not null default now()
);

alter table public.ocupacion_diaria enable row level security;
revoke all on public.ocupacion_diaria from anon, authenticated;
grant select on public.ocupacion_diaria to authenticated;
create policy ocupacion_diaria_leer on public.ocupacion_diaria for select to authenticated
  using ((select public.ver_indicadores()));

-- Foto del dia (Lima). Reemplaza la del mismo dia: queda el ultimo estado del dia.
create function public.ocupacion_foto() returns void language sql security definer
set search_path = '' as $$
  insert into public.ocupacion_diaria (fecha, total, vendidos, disponibles, separados, bloqueados, origen, actualizado_en)
  select (now() at time zone 'America/Lima')::date,
    count(*), count(*) filter (where estado = 'vendido'), count(*) filter (where estado = 'disponible'),
    count(*) filter (where estado = 'separado'), count(*) filter (where estado = 'bloqueado'),
    'automatico', now()
  from public.puestos
  on conflict (fecha) do update set total = excluded.total, vendidos = excluded.vendidos,
    disponibles = excluded.disponibles, separados = excluded.separados, bloqueados = excluded.bloqueados,
    origen = 'automatico', actualizado_en = excluded.actualizado_en;
$$;
revoke all on function public.ocupacion_foto() from public, anon, authenticated;

create function public.ocupacion_tras_cambio() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  perform public.ocupacion_foto();
  return null;
end;
$$;
revoke all on function public.ocupacion_tras_cambio() from public, anon, authenticated;

create trigger puestos_ocupacion_diaria
  after insert or delete or update of estado on public.puestos
  for each statement execute function public.ocupacion_tras_cambio();

-- Historial de diciembre 2026 (informe "Evolucion_ocupabilidad_diciembre_2026.pdf",
-- tabla de mercado de cada fecha, 1.009 puestos). No pisa fotos automaticas.
insert into public.ocupacion_diaria (fecha, total, vendidos, disponibles, separados, bloqueados, origen) values
  ('2026-12-03', 1009, 673, 336, 0, 0, 'historico'),
  ('2026-12-04', 1009, 668, 341, 0, 0, 'historico'),
  ('2026-12-05', 1009, 669, 340, 0, 0, 'historico'),
  ('2026-12-07', 1009, 665, 344, 0, 0, 'historico'),
  ('2026-12-11', 1009, 654, 355, 0, 0, 'historico'),
  ('2026-12-14', 1009, 645, 364, 0, 0, 'historico'),
  ('2026-12-15', 1009, 643, 366, 0, 0, 'historico'),
  ('2026-12-16', 1009, 636, 373, 0, 0, 'historico'),
  ('2026-12-17', 1009, 547, 395, 0, 67, 'historico'),
  ('2026-12-19', 1009, 550, 392, 0, 67, 'historico'),
  ('2026-12-21', 1009, 539, 403, 0, 67, 'historico'),
  ('2026-12-22', 1009, 523, 419, 0, 67, 'historico')
on conflict (fecha) do nothing;

-- Primera foto automatica: el estado actual de public.puestos.
select public.ocupacion_foto();

-- Datos del tablero, SIN datos personales. Los campos que solo sirven para saber si la ficha
-- esta completa (DNI, direccion, conyuge...) llegan como marcadores ('X' / '00000000' si
-- existen y son validos, null si faltan), nunca con su valor real.
create function public.indicadores_datos() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
declare v_dni text := '^([0-9]{8}|[A-Z0-9]{9,12})$';
begin
  if not public.ver_indicadores() then
    raise exception 'Tu cuenta no tiene acceso al tablero de indicadores' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'params', (select jsonb_build_object('tea', tea, 'desgravamen_mensual', desgravamen_mensual, 'portes_mensual', portes_mensual)
               from public.matriz_parametros where id = 1),
    'puestos', (select coalesce(jsonb_agg(jsonb_build_object('codigo', p.codigo, 'area', p.area, 'precio', p.precio,
                  'estado', p.estado, 'rubro', se.nombre) order by p.codigo), '[]'::jsonb)
                from public.puestos p left join public.sectores se on se.id = p.sector_id),
    'socios', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'n_orden', m.n_orden, 'tipo_socio', m.tipo_socio, 'nombre', '',
        'dni', case when m.dni ~ v_dni then '00000000' end,
        'direccion', case when nullif(btrim(m.direccion), '') is not null then 'X' end,
        'distrito', case when nullif(btrim(m.distrito), '') is not null then 'X' end,
        'estado_civil', m.estado_civil, 'dni_caducidad', m.dni_caducidad, 'dni_no_caduca', m.dni_no_caduca,
        'conyuge_nombre', case when nullif(btrim(m.conyuge_nombre), '') is not null then 'X' end,
        'conyuge_dni', case when m.conyuge_dni ~ v_dni then '00000000' end, 'conyuge_cotitular', m.conyuge_cotitular,
        'cocomprador_nombre', case when nullif(btrim(m.cocomprador_nombre), '') is not null then 'X' end,
        'cocomprador_dni', case when m.cocomprador_dni ~ v_dni then '00000000' end,
        'forma_pago', m.forma_pago, 'tipo_comprador', m.tipo_comprador, 'descuento', m.descuento,
        'pago_anticipado', m.pago_anticipado, 'contrato_10', m.contrato_10, 'pago_3_meses', m.pago_3_meses,
        'n_cuotas', m.n_cuotas, 'inicio_cuotas', m.inicio_cuotas, 'locales', m.locales,
        'anexo_enviado', m.anexo_enviado, 'anexo_firmado', m.anexo_firmado, 'programado', m.programado,
        'cita_contrato', m.cita_contrato, 'contrato_firmado', m.contrato_firmado,
        'pagos', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'socio_id', g.socio_id, 'fecha', g.fecha,
                    'concepto', g.concepto, 'cuota_n', g.cuota_n, 'monto', g.monto, 'anulado', g.anulado) order by g.fecha), '[]'::jsonb)
                  from public.socio_pagos g where g.socio_id = m.id)
      )), '[]'::jsonb) from public.matriz_socios m),
    'titularidades_mes', (select count(*) from public.socio_titularidades t
                          where t.fecha >= date_trunc('month', now() at time zone 'America/Lima')::date)
  );
end;
$$;
revoke all on function public.indicadores_datos() from public, anon;
grant execute on function public.indicadores_datos() to authenticated;
