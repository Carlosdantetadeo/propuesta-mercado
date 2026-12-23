-- Subir la tabla de mercado (Excel) desde /admin/tablas: la pagina la convierte a .md, arma el
-- comparativo con la tabla anterior (reglas fijas, sin IA) y la guarda en el historial del tablero.
--
-- * perfiles.subir_tablas: quien puede subir tablas (se asigna desde el SQL Editor).
-- * tabla_mercado_ultima: la ULTIMA tabla completa (con titulares), base del siguiente comparativo.
--   Tiene nombres: solo la leen las cuentas con subir_tablas (no el tablero de indicadores).
-- * tabla_mercado_guardar(): guarda un corte. Los conteos los calcula la base desde las filas.

alter table public.perfiles add column subir_tablas boolean not null default false;

create function public.puede_subir_tablas() returns boolean language sql stable security definer
set search_path = '' as $$
  select coalesce((select p.subir_tablas from public.perfiles p where p.id = (select auth.uid())), false);
$$;
revoke all on function public.puede_subir_tablas() from public, anon;
grant execute on function public.puede_subir_tablas() to authenticated;

create table public.tabla_mercado_ultima (
  numero integer primary key,
  codigo text not null,
  original text not null,
  m2 text not null default '',
  rubro text not null default '',
  precio numeric(14,2),
  estado text not null check (estado in ('disponible', 'vendido', 'separado', 'bloqueado', 'eliminado')),
  status text not null default '',
  nombres text not null default '',
  apellidos text not null default '',
  referencia text not null default ''
);
alter table public.tabla_mercado_ultima enable row level security;
revoke all on public.tabla_mercado_ultima from anon, authenticated;
grant select on public.tabla_mercado_ultima to authenticated;
create policy tabla_mercado_ultima_leer on public.tabla_mercado_ultima for select to authenticated
  using ((select public.puede_subir_tablas()));

-- Base del comparativo: fecha y archivo del ultimo corte guardado + sus filas.
create function public.tabla_mercado_base() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
begin
  if not public.puede_subir_tablas() then
    raise exception 'Tu cuenta no tiene permiso para subir tablas de mercado' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'ultima', (select jsonb_build_object('fecha', fecha, 'archivo', archivo) from public.ocupacion_tablas order by fecha desc limit 1),
    'filas', (select coalesce(jsonb_agg(to_jsonb(t) order by t.numero), '[]'::jsonb) from public.tabla_mercado_ultima t)
  );
end;
$$;
revoke all on function public.tabla_mercado_base() from public, anon;
grant execute on function public.tabla_mercado_base() to authenticated;

-- Guarda un corte. p_filas: [{numero,codigo,original,m2,rubro,precio,estado,status,nombres,apellidos,referencia}]
-- p_cambios: [{codigo,tipo}] respecto del corte anterior (sin nombres). Reemplaza un corte del mismo dia;
-- rechaza un corte mas antiguo que el ultimo guardado (el historial va hacia adelante).
create function public.tabla_mercado_guardar(p_fecha date, p_archivo text, p_filas jsonb, p_cambios jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_ultima date; v_n integer;
begin
  if not public.puede_subir_tablas() then
    raise exception 'Tu cuenta no tiene permiso para subir tablas de mercado' using errcode = '42501';
  end if;
  if p_fecha is null or p_fecha > (now() at time zone 'America/Lima')::date + 1 then raise exception 'Fecha de corte inválida'; end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' then raise exception 'Filas inválidas'; end if;
  v_n := jsonb_array_length(p_filas);
  if v_n < 900 or v_n > 1200 then raise exception 'La tabla tiene % puestos: se esperan alrededor de 1028', v_n; end if;
  select max(fecha) into v_ultima from public.ocupacion_tablas;
  if v_ultima is not null and p_fecha < v_ultima then
    raise exception 'Ya hay guardado un corte más nuevo (%). Este solo se puede comparar, no guardar.', to_char(v_ultima, 'DD-MM-YYYY');
  end if;

  create temporary table _filas on commit drop as
    select * from jsonb_to_recordset(p_filas) as x(numero integer, codigo text, original text, m2 text, rubro text,
      precio numeric, estado text, status text, nombres text, apellidos text, referencia text);
  if exists (select 1 from _filas where numero is null or codigo is null or estado is null
             or estado not in ('disponible', 'vendido', 'separado', 'bloqueado', 'eliminado'))
     or (select count(distinct numero) from _filas) <> v_n then
    raise exception 'Filas inválidas o puestos repetidos';
  end if;

  delete from public.ocupacion_tablas where fecha = p_fecha;   -- borra tambien sus cambios (cascade)
  insert into public.ocupacion_tablas (fecha, archivo, total, vendidos, disponibles, separados, bloqueados, eliminados)
  select p_fecha, left(coalesce(nullif(btrim(p_archivo), ''), 'tabla'), 200),
    count(*) filter (where estado <> 'eliminado'), count(*) filter (where estado = 'vendido'),
    count(*) filter (where estado = 'disponible'), count(*) filter (where estado = 'separado'),
    count(*) filter (where estado = 'bloqueado'), count(*) filter (where estado = 'eliminado')
  from _filas;

  delete from public.ocupacion_tabla_puestos;                   -- se guarda solo la ultima tabla
  insert into public.ocupacion_tabla_puestos (fecha, codigo, estado) select p_fecha, codigo, estado from _filas;

  insert into public.ocupacion_tabla_cambios (fecha, codigo, tipo)
  select distinct p_fecha, x.codigo, x.tipo from jsonb_to_recordset(coalesce(p_cambios, '[]'::jsonb)) as x(codigo text, tipo text)
  where x.codigo is not null and x.tipo in ('vendido', 'liberado', 'separado', 'bloqueado', 'desbloqueado', 'eliminado', 'restaurado', 'cambio_titular');

  delete from public.tabla_mercado_ultima;
  insert into public.tabla_mercado_ultima
  select numero, codigo, coalesce(original, codigo), coalesce(m2, ''), coalesce(rubro, ''), precio, estado,
    coalesce(status, ''), coalesce(nombres, ''), coalesce(apellidos, ''), coalesce(referencia, '') from _filas;

  return (select to_jsonb(t) - 'cargado_en' from public.ocupacion_tablas t where t.fecha = p_fecha);
end;
$$;
revoke all on function public.tabla_mercado_guardar(date, text, jsonb, jsonb) from public, anon;
grant execute on function public.tabla_mercado_guardar(date, text, jsonb, jsonb) to authenticated;
