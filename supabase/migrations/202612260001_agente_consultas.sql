-- Registro de preguntas del agente de voz (fase 2 del plan de evals).
-- Para qué: ver qué pregunta el gerente de verdad, qué entendió el agente y qué marcó como mal entendido (👎),
-- y convertir esas preguntas en casos de evaluación.
-- Quién lo lee: SOLO las cuentas con ver_indicadores (hoy, solo una). Ni el superadmin de la matriz ni
-- los comerciales. Nadie lo edita desde la app: se escribe solo con las dos funciones de abajo.
-- Privacidad: el servidor tapa los números largos (DNI, teléfonos) antes de guardar; la base lo vuelve a
-- tapar por si acaso. Se guarda la pregunta y el indicador elegido, nunca cifras ni datos de personas.
-- Se borra solo lo de más de 90 días (cada vez que se registra una pregunta).

create table public.agente_consultas (
  id bigint generated always as identity primary key,
  usuario uuid not null default auth.uid() references auth.users(id) on delete cascade,
  creado timestamptz not null default now(),
  pregunta text not null check (length(pregunta) <= 500),
  por_voz boolean not null default false,
  resultado text not null check (resultado in ('herramienta', 'texto', 'error')),
  herramienta text check (length(herramienta) <= 40),
  params jsonb check (pg_column_size(params) <= 2000),
  modo text not null check (modo in ('ia', 'sin_ia')),
  modelo text check (length(modelo) <= 60),
  ms integer check (ms >= 0),
  tokens_entrada integer, tokens_salida integer,
  costo_usd numeric(10, 6),
  valoracion smallint check (valoracion in (-1, 1)),
  comentario text check (length(comentario) <= 300)
);
create index agente_consultas_creado on public.agente_consultas (creado desc);
alter table public.agente_consultas enable row level security;
revoke all on public.agente_consultas from public, anon, authenticated;
grant select on public.agente_consultas to authenticated;
create policy agente_consultas_leer on public.agente_consultas for select to authenticated
  using ((select public.ver_indicadores()));

-- tapa secuencias de 7 o más dígitos (con espacios, puntos o guiones en medio): DNI, teléfonos, cuentas
create function public.tapar_numeros(t text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(t, '\d(?:[ .\-]?\d){6,}', '[número]', 'g')
$$;

create function public.agente_registrar(
  p_pregunta text, p_por_voz boolean, p_resultado text, p_herramienta text, p_params jsonb,
  p_modo text, p_modelo text, p_ms integer, p_tokens_entrada integer, p_tokens_salida integer, p_costo_usd numeric
) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_params jsonb;
begin
  if not public.ver_indicadores() then raise exception 'sin permiso' using errcode = '42501'; end if;
  -- si al tapar un número el JSON deja de ser válido (un número suelto de 7+ cifras), no se guardan los filtros
  begin v_params := public.tapar_numeros(p_params::text)::jsonb; exception when others then v_params := null; end;
  delete from public.agente_consultas where creado < now() - interval '90 days';
  insert into public.agente_consultas (usuario, pregunta, por_voz, resultado, herramienta, params, modo, modelo, ms,
    tokens_entrada, tokens_salida, costo_usd)
  values ((select auth.uid()), public.tapar_numeros(left(coalesce(p_pregunta, ''), 500)), coalesce(p_por_voz, false), p_resultado,
    left(p_herramienta, 40), v_params,
    p_modo, left(p_modelo, 60), greatest(p_ms, 0), p_tokens_entrada, p_tokens_salida, p_costo_usd)
  returning id into v_id;
  return v_id;
end $$;

-- 👍 / 👎: solo sobre una pregunta propia y de las últimas 24 horas
create function public.agente_valorar(p_id bigint, p_valoracion smallint, p_comentario text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.ver_indicadores() then raise exception 'sin permiso' using errcode = '42501'; end if;
  if p_valoracion not in (-1, 1) then raise exception 'valoración inválida'; end if;
  update public.agente_consultas
     set valoracion = p_valoracion, comentario = public.tapar_numeros(left(nullif(trim(p_comentario), ''), 300))
   where id = p_id and usuario = (select auth.uid()) and creado > now() - interval '24 hours';
  if not found then raise exception 'pregunta no encontrada' using errcode = 'P0002'; end if;
end $$;

revoke all on function public.tapar_numeros(text) from public, anon;
revoke all on function public.agente_registrar(text, boolean, text, text, jsonb, text, text, integer, integer, integer, numeric) from public, anon;
revoke all on function public.agente_valorar(bigint, smallint, text) from public, anon;
grant execute on function public.agente_registrar(text, boolean, text, text, jsonb, text, text, integer, integer, integer, numeric) to authenticated;
grant execute on function public.agente_valorar(bigint, smallint, text) to authenticated;
