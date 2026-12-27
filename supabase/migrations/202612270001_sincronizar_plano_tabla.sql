-- Sincronizar el plano (public.puestos, panel /admin/puestos) con la última tabla de mercado.
-- Pedido del 26/12/2026: la fuente de los indicadores y del agente es el panel de Puestos, y debe quedar igual
-- a la tabla de mercado que se sube (Excel -> .md -> Tablas de mercado). Los puestos ELIMINADOS salen de toda la
-- data: no se dibujan ni cuentan. Ocupados + disponibles + bloqueados = total (1009 en la tabla de diciembre).
--
-- Reglas (por NÚMERO de puesto: A-291 = V-291):
--   * Estado del plano = estado de la tabla (vendido, disponible, bloqueado; separado si la tabla lo dice).
--   * Si en el plano el puesto está SEPARADO por un asesor, no se toca (se informa): la separación es de la app.
--   * Bloqueado sin motivo: motivo = "Bloqueado en la tabla de mercado del DD-MM-AAAA".
--   * ELIMINADO en la tabla: el puesto se guarda completo (con su historial) en puestos_eliminados y se borra del
--     plano. Si sigue asignado a un socio en la matriz, NO se borra (se informa para corregir la matriz primero).
--   * Cada cambio queda en el historial del puesto (auditoria) con la acción "sincronizar_tabla".
-- Se ejecuta solo al guardar una tabla en /admin/tablas, o a mano: select public.sincronizar_plano_tabla();

create table public.puestos_eliminados (
  codigo text not null,
  numero integer,
  eliminado_en timestamptz not null default now(),
  tabla_fecha date,
  fila jsonb not null,                       -- el puesto como estaba
  historial jsonb not null default '[]'      -- sus filas de auditoria y separaciones
);
alter table public.puestos_eliminados enable row level security;
revoke all on public.puestos_eliminados from public, anon, authenticated;   -- solo desde el SQL Editor

create function public.numero_puesto(p_codigo text) returns integer language sql immutable set search_path = '' as $$
  select (regexp_match(p_codigo, '(\d+)\s*$'))[1]::integer
$$;

create function public.sincronizar_plano_tabla() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_fecha date; v_motivo text; v_act integer := 0; v_elim integer := 0;
  v_omit_sep text[]; v_omit_matriz text[]; v_sin_tabla text[];
begin
  -- desde la app: quien sube tablas o un administrador; desde el SQL Editor (sin sesión) también
  if (select auth.uid()) is not null and not (public.puede_subir_tablas() or public.mi_rol() = 'admin') then
    raise exception 'Tu cuenta no puede actualizar el plano' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tabla_mercado_ultima) then raise exception 'Todavía no se subió ninguna tabla de mercado'; end if;
  if exists (select 1 from public.puestos group by public.numero_puesto(codigo) having count(*) > 1) then
    raise exception 'Hay números de puesto repetidos en el plano: corrígelos antes de sincronizar';
  end if;
  select max(fecha) into v_fecha from public.ocupacion_tablas;
  v_motivo := 'Sincronización con la tabla de mercado del ' || coalesce(to_char(v_fecha, 'DD-MM-YYYY'), 'último corte');
  perform set_config('promarsa.accion', 'sincronizar_tabla', true);
  perform set_config('promarsa.motivo', v_motivo, true);

  create temporary table _cruce on commit drop as
  select p.id, p.codigo, p.estado as antes, t.estado as tabla
  from public.puestos p join public.tabla_mercado_ultima t on t.numero = public.numero_puesto(p.codigo);

  select coalesce(array_agg(codigo order by codigo), '{}') into v_omit_sep
  from _cruce where antes = 'separado' and tabla <> 'separado';

  -- 1) estados
  update public.puestos p set
    estado = c.tabla,
    motivo_bloqueo = case when c.tabla = 'bloqueado'
      then coalesce(nullif(btrim(p.motivo_bloqueo), ''), 'Bloqueado en la tabla de mercado del ' || coalesce(to_char(v_fecha, 'DD-MM-YYYY'), 'último corte'))
      else p.motivo_bloqueo end,
    separado_por = case when c.tabla = 'separado' then p.separado_por else null end,
    version = p.version + 1, actualizado_en = now()
  from _cruce c
  where p.id = c.id and c.tabla <> 'eliminado' and c.antes <> 'separado' and p.estado is distinct from c.tabla;
  get diagnostics v_act = row_count;

  -- 2) eliminados: fuera del plano (guardados en puestos_eliminados), salvo los que siguen en la matriz
  select coalesce(array_agg(c.codigo order by c.codigo), '{}') into v_omit_matriz
  from _cruce c where c.tabla = 'eliminado' and exists (select 1 from public.socio_locales l where l.puesto_codigo = c.codigo);

  insert into public.puestos_eliminados (codigo, numero, tabla_fecha, fila, historial)
  select p.codigo, public.numero_puesto(p.codigo), v_fecha, to_jsonb(p),
    jsonb_build_object(
      'auditoria', coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from public.auditoria a where a.puesto_id = p.id), '[]'),
      'separaciones', coalesce((select jsonb_agg(to_jsonb(s)) from public.separaciones s where s.puesto_id = p.id), '[]'))
  from public.puestos p join _cruce c on c.id = p.id
  where c.tabla = 'eliminado' and c.codigo <> all (v_omit_matriz);

  delete from public.auditoria where puesto_id in (select id from _cruce where tabla = 'eliminado' and codigo <> all (v_omit_matriz));
  delete from public.separaciones where puesto_id in (select id from _cruce where tabla = 'eliminado' and codigo <> all (v_omit_matriz));
  delete from public.puestos where id in (select id from _cruce where tabla = 'eliminado' and codigo <> all (v_omit_matriz));
  get diagnostics v_elim = row_count;

  -- puestos del plano que la tabla no trae (se informan, no se tocan)
  select coalesce(array_agg(p.codigo order by p.codigo), '{}') into v_sin_tabla
  from public.puestos p where not exists (select 1 from public.tabla_mercado_ultima t where t.numero = public.numero_puesto(p.codigo));

  return jsonb_build_object(
    'tabla', v_fecha, 'actualizados', v_act, 'eliminados', v_elim,
    'omitidos_separados', to_jsonb(v_omit_sep), 'omitidos_en_matriz', to_jsonb(v_omit_matriz), 'no_estan_en_la_tabla', to_jsonb(v_sin_tabla),
    'plano', (select jsonb_build_object('total', count(*), 'vendidos', count(*) filter (where estado = 'vendido'),
      'disponibles', count(*) filter (where estado = 'disponible'), 'bloqueados', count(*) filter (where estado = 'bloqueado'),
      'separados', count(*) filter (where estado = 'separado')) from public.puestos));
end;
$$;
revoke all on function public.sincronizar_plano_tabla() from public, anon;
revoke all on function public.numero_puesto(text) from public, anon;
grant execute on function public.sincronizar_plano_tabla() to authenticated;
