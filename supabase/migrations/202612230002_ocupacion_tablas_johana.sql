-- Tablero de indicadores: historial de ocupabilidad desde las tablas de mercado de Johana
-- (carpeta "trabajo JOHANA mejorado", un archivo por fecha) + datos para la conciliacion.
--
-- Dos fuentes de ocupabilidad, cada una por separado (la usuaria lo definio 2026-12-23):
--   * Plano (app): public.puestos, estado actual; su historial diario en ocupacion_diaria.
--   * Tablas de Johana: estas tres tablas. Se llenan pegando supabase/imports/ocupacion_tablas_johana.sql,
--     que genera scripts/ocupacion-tablas-johana.py (sin nombres de personas).
-- Lectura: solo cuentas con ver_indicadores. Escritura: solo desde el SQL Editor.

create table public.ocupacion_tablas (
  fecha date primary key,
  archivo text not null,
  total integer not null check (total >= 0),        -- sin los eliminados
  vendidos integer not null check (vendidos >= 0),
  disponibles integer not null check (disponibles >= 0),
  separados integer not null check (separados >= 0),
  bloqueados integer not null check (bloqueados >= 0),
  eliminados integer not null check (eliminados >= 0),
  cargado_en timestamptz not null default now()
);

create table public.ocupacion_tabla_puestos (
  fecha date not null references public.ocupacion_tablas(fecha) on delete cascade,
  codigo text not null,
  estado text not null check (estado in ('disponible', 'vendido', 'separado', 'bloqueado', 'eliminado')),
  primary key (fecha, codigo)
);

create table public.ocupacion_tabla_cambios (
  fecha date not null references public.ocupacion_tablas(fecha) on delete cascade,
  codigo text not null,
  tipo text not null check (tipo in ('vendido', 'liberado', 'separado', 'bloqueado', 'desbloqueado', 'eliminado', 'restaurado', 'cambio_titular')),
  primary key (fecha, codigo, tipo)
);

alter table public.ocupacion_tablas enable row level security;
alter table public.ocupacion_tabla_puestos enable row level security;
alter table public.ocupacion_tabla_cambios enable row level security;
revoke all on public.ocupacion_tablas, public.ocupacion_tabla_puestos, public.ocupacion_tabla_cambios from anon, authenticated;
grant select on public.ocupacion_tablas, public.ocupacion_tabla_puestos, public.ocupacion_tabla_cambios to authenticated;
create policy ocupacion_tablas_leer on public.ocupacion_tablas for select to authenticated using ((select public.ver_indicadores()));
create policy ocupacion_tabla_puestos_leer on public.ocupacion_tabla_puestos for select to authenticated using ((select public.ver_indicadores()));
create policy ocupacion_tabla_cambios_leer on public.ocupacion_tabla_cambios for select to authenticated using ((select public.ver_indicadores()));

-- El historial del informe de diciembre que se precargo en ocupacion_diaria venia de estas mismas
-- tablas: ahora vive en ocupacion_tablas. ocupacion_diaria queda solo con fotos del plano (app).
delete from public.ocupacion_diaria where origen = 'historico';

-- Datos del tablero (sin datos personales), ahora con las tablas de Johana.
create or replace function public.indicadores_datos() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
declare
  v_dni text := '^([0-9]{8}|[A-Z0-9]{9,12})$';
  v_ultima date := (select max(fecha) from public.ocupacion_tablas);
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
                          where t.fecha >= date_trunc('month', now() at time zone 'America/Lima')::date),
    'tablas', (select coalesce(jsonb_agg(to_jsonb(t) - 'cargado_en' order by t.fecha), '[]'::jsonb) from public.ocupacion_tablas t),
    'tabla_puestos', (select coalesce(jsonb_agg(jsonb_build_object('codigo', tp.codigo, 'estado', tp.estado)), '[]'::jsonb)
                      from public.ocupacion_tabla_puestos tp where tp.fecha = v_ultima),
    'cambios', (select coalesce(jsonb_agg(jsonb_build_object('fecha', c.fecha, 'codigo', c.codigo, 'tipo', c.tipo)
                  order by c.fecha, c.codigo), '[]'::jsonb) from public.ocupacion_tabla_cambios c)
  );
end;
$$;
revoke all on function public.indicadores_datos() from public, anon;
grant execute on function public.indicadores_datos() to authenticated;
