-- Matriz de socios (fuente unica de contratos, anexos y constancias).
-- Reemplaza al Excel "ANEXO I SOCIO A, B Y C OFICIAL" (decision del usuario 2026-12-18).
--
-- Reglas de acceso (separadas del panel de Puestos: el rol 'admin' de Puestos NO da acceso):
--   * perfiles.acceso_gestion = 'superadmin' (UNA sola persona, indice unico parcial) o
--     'comercial'. Solo se asigna desde el SQL Editor de Supabase (perfiles no tiene
--     politicas de escritura para usuarios).
--   * Leer y modificar la matriz: solo el superadmin CON 2FA (aal2 en el JWT).
--   * Comerciales NO leen estas tablas: imprimen documentos y registran firmas a traves
--     de funciones dedicadas que enmascaran en pantalla y registran cada accion.
--   * Todo cambio queda en matriz_auditoria (trigger; no se puede editar ni borrar).
-- Los montos derivados (total, precio final, pendiente, a financiar, cuota) NO se
-- guardan: se calculan con la formula del SIMULADOR (frances, TEA, desgravamen, portes).

-- ---------------------------------------------------------------- permisos base
alter table public.perfiles add column acceso_gestion text
  check (acceso_gestion in ('comercial', 'superadmin'));
create unique index perfiles_un_solo_superadmin on public.perfiles (acceso_gestion)
  where acceso_gestion = 'superadmin';

create function public.sesion_con_2fa() returns boolean language sql stable
set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

-- 'superadmin' solo con 2FA verificado en la sesion; sin 2FA el superadmin opera como
-- 'comercial'. null = sin acceso a Gestion.
create function public.mi_gestion() returns text language sql stable security definer
set search_path = '' as $$
  select case
    when p.acceso_gestion = 'superadmin' and (select public.sesion_con_2fa()) then 'superadmin'
    when p.acceso_gestion in ('superadmin', 'comercial') then 'comercial'
  end
  from public.perfiles p where p.id = (select auth.uid());
$$;

create function public.matriz_lector() returns boolean language sql stable security definer
set search_path = '' as $$
  select coalesce((select public.mi_gestion()) = 'superadmin', false);
$$;

create function public.matriz_editor() returns boolean language sql stable security definer
set search_path = '' as $$
  select coalesce((select public.mi_gestion()) = 'superadmin', false);
$$;

revoke all on function public.sesion_con_2fa(), public.mi_gestion(), public.matriz_lector(), public.matriz_editor()
  from public, anon;
grant execute on function public.sesion_con_2fa(), public.mi_gestion(), public.matriz_lector(), public.matriz_editor()
  to authenticated;

-- ---------------------------------------------------------------- parametros
-- Una sola fila: condiciones del simulador, cuentas de pago y datos de EL VENDEDOR
-- que aparecen en contrato, constancia y reglamento.
create table public.matriz_parametros (
  id smallint primary key default 1 check (id = 1),
  tea numeric(8,6) not null check (tea >= 0 and tea < 1),
  desgravamen_mensual numeric(8,6) not null check (desgravamen_mensual >= 0 and desgravamen_mensual < 0.1),
  portes_mensual numeric(10,2) not null check (portes_mensual >= 0),
  moneda text not null default 'DÓLARES AMERICANOS',
  banco text not null,
  titular_cuenta text not null,
  cuenta_dolares text not null,
  cci_dolares text not null,
  cuenta_soles text not null,
  cci_soles text not null,
  vendedor_razon_social text not null,
  vendedor_ruc text not null,
  vendedor_domicilio text not null,
  vendedor_partida text not null,
  firmante1_nombre text not null,
  firmante1_dni text not null,
  firmante1_cargo text not null,
  firmante2_nombre text,
  firmante2_dni text,
  firmante2_cargo text,
  version integer not null default 1,
  actualizado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------- socios
create table public.socios (
  id uuid primary key default gen_random_uuid(),
  n_orden integer not null unique check (n_orden > 0),
  tipo_socio text check (tipo_socio in ('A','B','C')),
  item text,
  nombre text not null check (length(btrim(nombre)) between 3 and 200),
  dni text check (dni ~ '^[0-9]{8}$' or dni ~ '^[A-Z0-9]{9,12}$'),
  copia_dni boolean not null default false,
  fecha_nacimiento date,
  dni_caducidad date,
  dni_no_caduca boolean not null default false,
  telefono text,
  email text,
  direccion text,
  estado_civil text check (estado_civil in ('SOLTERO','SOLTERA','CASADO','CASADA','CONVIVIENTE','DIVORCIADO','DIVORCIADA','VIUDO','VIUDA')),
  conyuge_nombre text,
  conyuge_dni text check (conyuge_dni is null or conyuge_dni ~ '^[0-9]{8}$' or conyuge_dni ~ '^[A-Z0-9]{9,12}$'),
  ciudad text,
  distrito text,
  rubro text,
  mercado_actual text,
  tipo_comprador text not null default 'COMERCIANTE' check (tipo_comprador in ('COMERCIANTE','INVERSOR')),
  fecha_registro date,
  aporte numeric(14,2) not null default 0 check (aporte >= 0),
  -- condiciones de venta (los demas montos se derivan)
  descuento numeric(14,2) not null default 0 check (descuento >= 0),
  pago_anticipado numeric(14,2) not null default 0 check (pago_anticipado >= 0),
  contrato_10 numeric(14,2) not null default 0 check (contrato_10 >= 0),
  pago_3_meses numeric(14,2) not null default 0 check (pago_3_meses >= 0),
  fecha_pago_3_meses date,
  n_cuotas smallint check (n_cuotas between 1 and 240),
  inicio_cuotas date,
  -- separacion (constancia)
  separacion_monto numeric(14,2) check (separacion_monto >= 0),
  separacion_fecha date,
  observaciones text,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Coeficiente de participacion segun el area del puesto (tabla "ANEXO I y II" del
-- Reglamento Interno, Art. 9: "determinado en funcion al area ocupada").
-- Se guarda como fraccion: 0.00098 = 0.098%. Nunca se escribe a mano por socio:
-- el Excel original tenia 0.98% (10 veces mas) en 474 puestos de 9 m2.
create table public.coeficientes_area (
  area numeric(10,2) primary key check (area > 0),
  coeficiente numeric(10,6) not null check (coeficiente > 0 and coeficiente < 0.005) -- 0.98% se rechaza
);
insert into public.coeficientes_area (area, coeficiente) values (9, 0.00098), (10, 0.001);

-- Locales de cada socio. Un puesto pertenece a un solo socio (unique), y debe
-- existir en el inventario (FK a puestos.codigo): asi no vuelve a salir un
-- documento con puestos de otra persona. Area y coeficiente NO se guardan aqui:
-- salen del puesto en la app (public.puestos.area), que es la fuente correcta.
create table public.socio_locales (
  id uuid primary key default gen_random_uuid(),
  socio_id uuid not null references public.socios(id) on delete cascade,
  orden smallint not null check (orden between 1 and 6),
  puesto_codigo text not null references public.puestos(codigo) on update cascade,
  ubicacion text,
  precio numeric(14,2) not null default 0 check (precio >= 0),
  constraint socio_locales_orden_unico unique (socio_id, orden) deferrable initially deferred,
  constraint socio_locales_puesto_unico unique (puesto_codigo) deferrable initially deferred
);
create index socio_locales_socio on public.socio_locales (socio_id);

-- Seguimiento del proceso de firma (el modulo Firmas de la fase 4 lo amplia).
create table public.socio_firmas (
  socio_id uuid primary key references public.socios(id) on delete cascade,
  anexo_enviado boolean not null default false,
  anexo_firmado boolean not null default false,
  programado boolean not null default false,
  cita_contrato timestamptz,
  cita_nota text,
  contrato_firmado boolean not null default false,
  letras_pendientes text,
  actualizado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------- auditoria
create table public.matriz_auditoria (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro_id text not null,
  actor_id uuid,
  accion text not null,
  antes jsonb,
  despues jsonb,
  creada_en timestamptz not null default now()
);
create index matriz_auditoria_registro on public.matriz_auditoria (tabla, registro_id, creada_en desc);

create function public.matriz_registrar_cambio() returns trigger language plpgsql security definer
set search_path = '' as $$
declare
  v_fila jsonb := to_jsonb(coalesce(new, old));
  v_id text;
begin
  v_id := coalesce(v_fila ->> 'id', v_fila ->> 'socio_id', v_fila ->> 'area');
  insert into public.matriz_auditoria (tabla, registro_id, actor_id, accion, antes, despues)
  values (tg_table_name, v_id, (select auth.uid()), lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end;
$$;

create function public.matriz_tocar_version() returns trigger language plpgsql
set search_path = '' as $$
begin
  new.version := old.version + 1;
  new.actualizado_en := now();
  return new;
end;
$$;

create trigger socios_version before update on public.socios
  for each row execute function public.matriz_tocar_version();
create trigger parametros_version before update on public.matriz_parametros
  for each row execute function public.matriz_tocar_version();

create trigger socios_auditoria after insert or update or delete on public.socios
  for each row execute function public.matriz_registrar_cambio();
create trigger socio_locales_auditoria after insert or update or delete on public.socio_locales
  for each row execute function public.matriz_registrar_cambio();
create trigger socio_firmas_auditoria after insert or update or delete on public.socio_firmas
  for each row execute function public.matriz_registrar_cambio();
create trigger parametros_auditoria after insert or update or delete on public.matriz_parametros
  for each row execute function public.matriz_registrar_cambio();

-- ---------------------------------------------------------------- RLS
alter table public.matriz_parametros enable row level security;
alter table public.socios enable row level security;
alter table public.socio_locales enable row level security;
alter table public.socio_firmas enable row level security;
alter table public.matriz_auditoria enable row level security;
alter table public.coeficientes_area enable row level security;

revoke all on public.matriz_parametros, public.socios, public.socio_locales,
  public.socio_firmas, public.matriz_auditoria, public.coeficientes_area from anon, authenticated;
grant select, insert, update, delete on public.coeficientes_area to authenticated;
create policy coeficientes_leer on public.coeficientes_area for select to authenticated
  using ((select public.matriz_lector()));
create policy coeficientes_editar on public.coeficientes_area for all to authenticated
  using ((select public.matriz_editor())) with check ((select public.matriz_editor()));
create trigger coeficientes_auditoria after insert or update or delete on public.coeficientes_area
  for each row execute function public.matriz_registrar_cambio();
grant select, insert, update, delete on public.socios, public.socio_locales, public.socio_firmas
  to authenticated;
grant select, update on public.matriz_parametros to authenticated;
grant select on public.matriz_auditoria to authenticated;

create policy socios_leer on public.socios for select to authenticated
  using ((select public.matriz_lector()));
create policy socios_editar on public.socios for all to authenticated
  using ((select public.matriz_editor())) with check ((select public.matriz_editor()));

create policy locales_leer on public.socio_locales for select to authenticated
  using ((select public.matriz_lector()));
create policy locales_editar on public.socio_locales for all to authenticated
  using ((select public.matriz_editor())) with check ((select public.matriz_editor()));

create policy firmas_leer on public.socio_firmas for select to authenticated
  using ((select public.matriz_lector()));
create policy firmas_editar on public.socio_firmas for all to authenticated
  using ((select public.matriz_editor())) with check ((select public.matriz_editor()));

create policy parametros_leer on public.matriz_parametros for select to authenticated
  using ((select public.matriz_lector()));
create policy parametros_editar on public.matriz_parametros for update to authenticated
  using ((select public.matriz_editor())) with check ((select public.matriz_editor()));

create policy auditoria_matriz_leer on public.matriz_auditoria for select to authenticated
  using ((select public.matriz_lector()));
-- matriz_auditoria: sin politicas de escritura; solo el trigger (security definer) inserta.

-- ---------------------------------------------------------------- calculos (simulador)
-- Cuota fija del SIMULADOR: PMT(TEM, n, monto) + monto*desgravamen + portes,
-- con TEM = (1+TEA)^(1/12)-1.
create function public.cuota_simulador(p_monto numeric, p_n integer, p_tea numeric,
  p_desgravamen numeric, p_portes numeric) returns numeric language sql immutable
set search_path = '' as $$
  select case
    when p_monto is null or p_n is null or p_n < 1 or p_monto <= 0 then 0
    else round((
      case when p_tea = 0 then p_monto / p_n
      else p_monto * t.tem / (1 - power(1 + t.tem, -p_n)) end
      + p_monto * p_desgravamen + p_portes)::numeric, 2)
  end
  from (select power(1 + p_tea::float8, 1.0/12) - 1 as tem) t;
$$;

-- Cronograma completo (mismas columnas que el contrato: saldo, amortizacion, interes,
-- desgravamen, portes, cuota, saldo final). Vencimiento: mismo dia de inicio_cuotas
-- cada mes, ajustado al ultimo dia si el mes es mas corto (30/01 -> 29/02 -> 30/03).
create function public.cronograma_simulador(p_monto numeric, p_n integer, p_tea numeric,
  p_desgravamen numeric, p_portes numeric, p_inicio date)
returns table (n_cuota integer, vencimiento date, saldo_inicial numeric, amortizacion numeric,
  interes numeric, desgravamen numeric, portes numeric, cuota numeric, saldo_final numeric)
language plpgsql immutable set search_path = '' as $$
declare
  v_tem float8 := power(1 + p_tea::float8, 1.0/12) - 1;
  v_pmt float8;
  v_saldo float8 := p_monto;
  v_int float8;
  v_amort float8;
  i integer;
begin
  if p_monto is null or p_monto <= 0 or p_n is null or p_n < 1 then return; end if;
  v_pmt := case when v_tem = 0 then p_monto / p_n else p_monto * v_tem / (1 - power(1 + v_tem, -p_n)) end;
  for i in 1..p_n loop
    v_int := v_saldo * v_tem;
    v_amort := v_pmt - v_int;
    n_cuota := i;
    vencimiento := case when p_inicio is null then null
      else least(
        (date_trunc('month', p_inicio) + make_interval(months => i - 1))::date
          + (extract(day from p_inicio)::integer - 1),
        ((date_trunc('month', p_inicio) + make_interval(months => i))::date - 1)) end;
    saldo_inicial := round(v_saldo::numeric, 2);
    amortizacion := round(v_amort::numeric, 2);
    interes := round(v_int::numeric, 2);
    desgravamen := round((p_monto * p_desgravamen)::numeric, 2);
    portes := round(p_portes::numeric, 2);
    cuota := round((v_pmt + p_monto * p_desgravamen + p_portes)::numeric, 2);
    v_saldo := greatest(0, v_saldo - v_amort);
    saldo_final := round(v_saldo::numeric, 2);
    return next;
  end loop;
end;
$$;

grant execute on function public.cuota_simulador(numeric,integer,numeric,numeric,numeric),
  public.cronograma_simulador(numeric,integer,numeric,numeric,numeric,date) to authenticated;

-- Vista de la matriz con todos los montos derivados (respeta RLS de las tablas:
-- security_invoker). Es lo que leen el panel admin y la generacion de documentos.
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

-- ---------------------------------------------------------------- reasignar locales
-- El editor cambia los locales de un socio (A, B o C) en una sola operacion atomica.
-- Permite intercambiar puestos entre socios en llamadas sucesivas porque las
-- restricciones unicas son diferidas dentro de la transaccion.
-- p_locales: [{"codigo":"A-811","precio":66000,"ubicacion":"ESQUINA"}, ...]
-- (area y coeficiente salen del puesto; no se reciben)
create function public.matriz_asignar_locales(p_socio uuid, p_version integer, p_locales jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_version integer;
  v_n integer;
  v_ocupado text;
begin
  if not (select public.matriz_editor()) then
    raise exception 'Solo el editor de la matriz (con 2FA) puede cambiar locales' using errcode = '42501';
  end if;
  if p_locales is null or jsonb_typeof(p_locales) <> 'array' then raise exception 'Lista de locales inválida'; end if;
  v_n := jsonb_array_length(p_locales);
  if v_n > 6 then raise exception 'Máximo 6 locales por socio'; end if;
  select version into v_version from public.socios where id = p_socio for update;
  if v_version is null then raise exception 'Socio no encontrado'; end if;
  if v_version <> p_version then
    raise exception 'El socio fue modificado por otra sesión. Actualiza y vuelve a intentar.' using errcode = '40001';
  end if;
  if (select count(distinct upper(btrim(x->>'codigo'))) from jsonb_array_elements(p_locales) x) <> v_n then
    raise exception 'Hay puestos repetidos en la lista';
  end if;
  select l.puesto_codigo into v_ocupado
  from public.socio_locales l
  join jsonb_array_elements(p_locales) x on l.puesto_codigo = upper(btrim(x->>'codigo'))
  where l.socio_id <> p_socio limit 1;
  if v_ocupado is not null then
    raise exception 'El puesto % ya pertenece a otro socio', v_ocupado;
  end if;
  delete from public.socio_locales where socio_id = p_socio;
  insert into public.socio_locales (socio_id, orden, puesto_codigo, ubicacion, precio)
  select p_socio, x.ord::smallint, upper(btrim(x.v->>'codigo')),
    nullif(btrim(x.v->>'ubicacion'),''), coalesce(nullif(x.v->>'precio','')::numeric, 0)
  from jsonb_array_elements(p_locales) with ordinality as x(v, ord);
  update public.socios set actualizado_en = now() where id = p_socio;
  return v_version + 1;
end;
$$;
revoke all on function public.matriz_asignar_locales(uuid,integer,jsonb) from public, anon;
grant execute on function public.matriz_asignar_locales(uuid,integer,jsonb) to authenticated;
