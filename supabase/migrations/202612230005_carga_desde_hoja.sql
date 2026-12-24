-- Modulo A del agente de datos: carga desde las hojas de Drive a la matriz (2026-12-23).
-- Ver INSTRUCCIONES_AGENTE.md (Fase 1) y docs/MAPEO.md.
-- * Las hojas son de SOLO LECTURA: no se agregan columnas tecnicas (ID_SISTEMA, ESTADO_CARGA...).
--   Cada fila se reconoce por hoja + N° de orden; el estado de la carga se guarda aqui.
-- * Esquema "ingestion": control de cada ejecucion. No se expone por la API: anon y authenticated
--   no tienen ningun permiso sobre el.
-- * Rol "carga_hoja": la unica cuenta que escribe desde la hoja. Se crea SIN login; la contraseña
--   se pone a mano en Supabase (alter role ... login password ...), nunca en git.
--   Lee, inserta y actualiza socios y firmas; en locales tambien puede quitar un puesto (queda en el
--   historial); en pagos solo inserta. Nunca borra socios ni pagos.
-- * Historial: los cambios hechos por este rol quedan en matriz_auditoria con origen "Carga desde hoja".

-- ---------------------------------------------------------------- rol de la carga
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'carga_hoja') then
    create role carga_hoja nologin noinherit;
  end if;
end;
$$;

-- ---------------------------------------------------------------- esquema de control
create schema ingestion;
revoke all on schema ingestion from public;

-- Una fila por ejecucion. El indice parcial impide dos ejecuciones simultaneas de la misma hoja.
create table ingestion.sync_runs (
  id bigint generated always as identity primary key,
  hoja text not null check (hoja in ('SOCIOS', 'COMPRADORES')),
  modo text not null check (modo in ('PRUEBA', 'REAL')),
  estado text not null default 'EN_CURSO'
    check (estado in ('EN_CURSO', 'OK', 'CON_REVISION', 'FALLIDA', 'CANCELADA')),
  inicio timestamptz not null default now(),
  fin timestamptz,
  leidas integer not null default 0 check (leidas >= 0),
  nuevas integer not null default 0 check (nuevas >= 0),
  modificadas integer not null default 0 check (modificadas >= 0),
  sin_cambios integer not null default 0 check (sin_cambios >= 0),
  en_revision integer not null default 0 check (en_revision >= 0),
  con_error integer not null default 0 check (con_error >= 0),
  error text check (char_length(error) <= 1000),
  constraint sync_runs_fin check ((estado = 'EN_CURSO') = (fin is null))
);
create unique index sync_runs_una_en_curso on ingestion.sync_runs (hoja) where estado = 'EN_CURSO';

-- Ultimo estado conocido de cada fila de la hoja (reemplaza a ESTADO_CARGA / ULTIMA_CARGA en la hoja).
create table ingestion.sync_rows (
  hoja text not null check (hoja in ('SOCIOS', 'COMPRADORES')),
  n_orden integer not null check (n_orden > 0),
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  socio_id uuid references public.socios(id) on delete set null,
  estado text not null
    check (estado in ('CARGADA', 'SIN_CAMBIOS', 'REVISION', 'ERROR', 'INCOMPLETA', 'NO_ESTA_EN_HOJA')),
  mensaje text check (char_length(mensaje) <= 300),
  vista_primera timestamptz not null default now(),
  ultima_carga timestamptz,
  ultima_ejecucion bigint references ingestion.sync_runs(id),
  primary key (hoja, n_orden)
);

-- Problemas a revisar por una persona. "valor" puede tener datos personales: este esquema no se expone.
create table ingestion.sync_issues (
  id bigint generated always as identity primary key,
  ejecucion bigint not null references ingestion.sync_runs(id),
  hoja text not null check (hoja in ('SOCIOS', 'COMPRADORES')),
  n_orden integer,
  columna text check (char_length(columna) <= 80),
  valor text check (char_length(valor) <= 500),
  motivo text not null check (char_length(btrim(motivo)) between 3 and 300),
  gravedad text not null default 'REVISION' check (gravedad in ('REVISION', 'AVISO')),
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'RESUELTA', 'DESCARTADA')),
  resuelta_por uuid,
  resuelta_en timestamptz,
  creada_en timestamptz not null default now()
);
create index sync_issues_pendientes on ingestion.sync_issues (hoja, n_orden) where estado = 'PENDIENTE';

-- Cada campo que la carga cambio (para rastrear y revertir).
create table ingestion.sync_changes (
  id bigint generated always as identity primary key,
  ejecucion bigint not null references ingestion.sync_runs(id),
  socio_id uuid not null,
  tabla text not null check (tabla in ('socios', 'socio_locales', 'socio_firmas', 'socio_pagos')),
  campo text not null check (char_length(campo) <= 60),
  antes text,
  despues text,
  creado_en timestamptz not null default now()
);
create index sync_changes_socio on ingestion.sync_changes (socio_id, creado_en desc);

-- Equivalencias aprobadas de texto libre a un catalogo cerrado. La IA solo PROPONE (aprobado_en nulo);
-- la carga usa unicamente las aprobadas.
create table ingestion.value_aliases (
  id bigint generated always as identity primary key,
  catalogo text not null check (catalogo in ('estado_civil', 'tipo_comprador', 'ciudad', 'si_no')),
  texto text not null check (texto = upper(btrim(texto)) and char_length(texto) between 1 and 120),
  valor text not null check (char_length(valor) between 1 and 60),
  propuesto_por text not null default 'PERSONA' check (propuesto_por in ('PERSONA', 'IA')),
  aprobado_por uuid,
  aprobado_en timestamptz,
  creado_en timestamptz not null default now(),
  unique (catalogo, texto)
);
-- Decisiones aprobadas por la responsable el 2026-12-23 (docs/MAPEO.md).
insert into ingestion.value_aliases (catalogo, texto, valor, aprobado_en) values
  ('tipo_comprador', 'INVERSIONISTA', 'INVERSOR', now()),
  ('ciudad', 'LIMA - LIMA', 'LIMA', now());

-- ---------------------------------------------------------------- permisos del rol
grant usage on schema ingestion to carga_hoja;
grant select, insert, update on all tables in schema ingestion to carga_hoja;

grant usage on schema public to carga_hoja;
grant select, insert, update on public.socios, public.socio_firmas to carga_hoja;
grant select, insert, update, delete on public.socio_locales to carga_hoja;
grant select, insert on public.socio_pagos to carga_hoja;
grant select on public.puestos, public.coeficientes_area, public.matriz_parametros to carga_hoja;
-- el trigger de pagos anota auth.uid() (sera nulo para la carga)
grant usage on schema auth to carga_hoja;
grant execute on function auth.uid() to carga_hoja;

-- RLS: el rol no pasa por las politicas de "authenticated"; tiene las suyas, limitadas a estas tablas.
create policy carga_socios_leer on public.socios for select to carga_hoja using (true);
create policy carga_socios_crear on public.socios for insert to carga_hoja with check (true);
create policy carga_socios_editar on public.socios for update to carga_hoja using (true) with check (true);
create policy carga_firmas_leer on public.socio_firmas for select to carga_hoja using (true);
create policy carga_firmas_crear on public.socio_firmas for insert to carga_hoja with check (true);
create policy carga_firmas_editar on public.socio_firmas for update to carga_hoja using (true) with check (true);
create policy carga_locales on public.socio_locales for all to carga_hoja using (true) with check (true);
create policy carga_pagos_leer on public.socio_pagos for select to carga_hoja using (true);
create policy carga_pagos_crear on public.socio_pagos for insert to carga_hoja with check (true);
create policy carga_puestos_leer on public.puestos for select to carga_hoja using (true);
create policy carga_coeficientes_leer on public.coeficientes_area for select to carga_hoja using (true);
create policy carga_parametros_leer on public.matriz_parametros for select to carga_hoja using (true);

-- ---------------------------------------------------------------- historial: "Carga desde hoja"
alter table public.matriz_auditoria add column origen text check (char_length(origen) <= 40);

create or replace function public.matriz_registrar_cambio() returns trigger language plpgsql security definer
set search_path = '' as $$
declare
  v_fila jsonb := to_jsonb(coalesce(new, old));
  v_id text;
begin
  v_id := coalesce(v_fila ->> 'id', v_fila ->> 'socio_id', v_fila ->> 'area');
  insert into public.matriz_auditoria (tabla, registro_id, actor_id, accion, antes, despues, origen)
  values (tg_table_name, v_id, (select auth.uid()), lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end,
          -- dentro de una funcion security definer current_user es el dueño: se mira quien se conecto
          -- (session_user) o el rol activo (set role), que no cambian
          case when session_user = 'carga_hoja' or current_setting('role', true) = 'carga_hoja'
               then 'Carga desde hoja' end);
  return coalesce(new, old);
end;
$$;
