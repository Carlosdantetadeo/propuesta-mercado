-- Selector de modelo del agente ("Uso del agente", solo la cuenta del tablero completo: ver_indicadores).
-- El servidor del agente lee el modelo en cada pregunta: cambiarlo no requiere tocar Vercel ni publicar.
--   sin_ia            -> reglas por palabras clave (gratis)
--   claude-haiku-5-5  -> por defecto (rápido y barato: elegir 1 de 8 indicadores)
--   claude-sonnet-5-5 / claude-opus-5-5 -> más caros; solo si los evals muestran que hace falta
-- Si no hay clave de Claude en el servidor, el agente funciona sin IA aunque aquí diga otro modelo.

create table public.agente_config (
  id smallint primary key default 1 check (id = 1),
  modelo text not null default 'claude-haiku-5-5'
    check (modelo in ('sin_ia', 'claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5')),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users(id) on delete set null
);
insert into public.agente_config (id) values (1);
alter table public.agente_config enable row level security;
revoke all on public.agente_config from public, anon, authenticated;

-- lo lee el servidor con la sesión de quien pregunta (gerente incluido)
create function public.agente_modelo() returns text language sql stable security definer set search_path = '' as $$
  select case when public.ver_indicadores() then (select modelo from public.agente_config where id = 1) end
$$;

-- lo cambia solo el tablero completo (ctadeo)
create function public.agente_elegir_modelo(p_modelo text) returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.ver_registro_agente() then raise exception 'Tu cuenta no puede cambiar el modelo del agente' using errcode = '42501'; end if;
  update public.agente_config set modelo = p_modelo, actualizado_en = now(), actualizado_por = (select auth.uid()) where id = 1;
  return p_modelo;
end $$;

revoke all on function public.agente_modelo() from public, anon;
revoke all on function public.agente_elegir_modelo(text) from public, anon;
grant execute on function public.agente_modelo() to authenticated;
grant execute on function public.agente_elegir_modelo(text) to authenticated;
