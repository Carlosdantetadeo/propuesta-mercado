-- Permiso "usar agente": para el gerente, que solo usa el agente de voz (/agente) desde su celular.
--   perfiles.ver_indicadores = true -> tablero de Indicadores + agente + registro "Uso del agente" (hoy, solo ctadeo)
--   perfiles.usar_agente     = true -> SOLO el agente. No ve el tablero ni el registro; sus preguntas sí se registran.
-- Cómo: la función ver_indicadores() (la que revisan los datos del agente: indicadores_datos, liberaciones,
-- ocupación diaria, tablas de mercado y última carga) ahora acepta cualquiera de los dos permisos. Esos datos
-- son totales sin información personal: los mismos que el agente dice en voz. Las pantallas del tablero
-- siguen revisando la columna perfiles.ver_indicadores, y el registro pasa a revisar solo esa columna.
-- El permiso se da desde el SQL Editor (nadie puede dárselo a sí mismo desde la app).

alter table public.perfiles add column usar_agente boolean not null default false;

create or replace function public.ver_indicadores() returns boolean language sql stable security definer
set search_path = '' as $$
  select coalesce((select p.ver_indicadores or p.usar_agente from public.perfiles p where p.id = (select auth.uid())), false);
$$;

-- solo el tablero completo (columna ver_indicadores): lee el registro de preguntas
create function public.ver_registro_agente() returns boolean language sql stable security definer
set search_path = '' as $$
  select coalesce((select p.ver_indicadores from public.perfiles p where p.id = (select auth.uid())), false);
$$;
revoke all on function public.ver_registro_agente() from public, anon;
grant execute on function public.ver_registro_agente() to authenticated;

drop policy agente_consultas_leer on public.agente_consultas;
create policy agente_consultas_leer on public.agente_consultas for select to authenticated
  using ((select public.ver_registro_agente()));
