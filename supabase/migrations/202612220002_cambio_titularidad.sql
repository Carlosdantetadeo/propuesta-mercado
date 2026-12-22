-- Cambio de titularidad (pedido 2026-12-22): una persona nueva reemplaza al titular de un
-- socio o comprador. Decisiones de la usuaria:
--   * Se conservan N° de orden, categoria, locales, condiciones, cuotas y PAGOS (el nuevo
--     titular continua con el saldo).
--   * Las firmas se REINICIAN (el nuevo titular firma de nuevo Anexo I y contrato); los
--     escaneos vigentes del titular anterior quedan anulados con motivo (no se borran).
--   * Se registra fecha del traspaso y motivo, mas la copia del titular anterior.
--   * Solo superadmins con 2FA (matriz_editor).
-- Requiere 202612180001..202612210004.

create table public.socio_titularidades (
  id bigint generated always as identity primary key,
  -- sin FK: el historial queda aunque el socio se elimine despues
  socio_id uuid not null,
  n_orden integer not null,
  fecha date not null,
  motivo text not null check (length(btrim(motivo)) >= 5),
  anterior jsonb not null,          -- datos personales del titular saliente
  nuevo jsonb not null,             -- datos personales del titular entrante
  firmas_anteriores jsonb,          -- proceso de firma que se reinicio
  actor_id uuid,
  creado_en timestamptz not null default now()
);
create index socio_titularidades_socio on public.socio_titularidades (socio_id, creado_en desc);
alter table public.socio_titularidades enable row level security;
revoke all on public.socio_titularidades from anon, authenticated;
grant select on public.socio_titularidades to authenticated;
create policy socio_titularidades_leer on public.socio_titularidades for select to authenticated
  using ((select public.matriz_lector()));
-- sin politicas de escritura: solo matriz_cambiar_titular (security definer) inserta.

create function public.matriz_cambiar_titular(p_socio uuid, p_version integer, p_fecha date, p_motivo text, p_nuevo jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_s public.socios%rowtype;
  v_f public.socio_firmas%rowtype;
  v_nombre text := upper(regexp_replace(btrim(coalesce(p_nuevo ->> 'nombre', '')), '\s+', ' ', 'g'));
  v_dni text := nullif(upper(regexp_replace(coalesce(p_nuevo ->> 'dni', ''), '[^0-9A-Za-z]', '', 'g')), '');
  v_anterior jsonb;
  v_version integer;
begin
  if not (select public.matriz_editor()) then
    raise exception 'Solo el superadministrador (con 2FA) puede cambiar la titularidad' using errcode = '42501';
  end if;
  if p_fecha is null then raise exception 'Indica la fecha del traspaso'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escribe el motivo del cambio de titularidad'; end if;
  if length(v_nombre) < 3 then raise exception 'Escribe el nombre completo del nuevo titular'; end if;
  if v_dni is null then raise exception 'El DNI del nuevo titular es obligatorio'; end if;

  select * into v_s from public.socios where id = p_socio for update;
  if v_s.id is null then raise exception 'Socio no encontrado'; end if;
  if v_s.version <> p_version then
    raise exception 'El socio fue modificado por otra sesión. Actualiza y vuelve a intentar.' using errcode = '40001';
  end if;
  if v_s.nombre = v_nombre and v_s.dni is not distinct from v_dni then
    raise exception 'El nuevo titular es la misma persona que el actual (mismo nombre y DNI)';
  end if;

  v_anterior := jsonb_build_object(
    'nombre', v_s.nombre, 'dni', v_s.dni, 'copia_dni', v_s.copia_dni, 'fecha_nacimiento', v_s.fecha_nacimiento,
    'dni_caducidad', v_s.dni_caducidad, 'dni_no_caduca', v_s.dni_no_caduca, 'telefono', v_s.telefono,
    'direccion', v_s.direccion, 'distrito', v_s.distrito, 'ciudad', v_s.ciudad, 'estado_civil', v_s.estado_civil,
    'conyuge_nombre', v_s.conyuge_nombre, 'conyuge_dni', v_s.conyuge_dni, 'conyuge_cotitular', v_s.conyuge_cotitular,
    'cocomprador_nombre', v_s.cocomprador_nombre, 'cocomprador_dni', v_s.cocomprador_dni);

  -- los checks de la tabla validan DNI, estado civil y conyuge
  update public.socios set
    nombre = v_nombre,
    dni = v_dni,
    copia_dni = coalesce((p_nuevo ->> 'copia_dni')::boolean, false),
    fecha_nacimiento = nullif(p_nuevo ->> 'fecha_nacimiento', '')::date,
    dni_caducidad = nullif(p_nuevo ->> 'dni_caducidad', '')::date,
    dni_no_caduca = coalesce((p_nuevo ->> 'dni_no_caduca')::boolean, false),
    telefono = nullif(regexp_replace(coalesce(p_nuevo ->> 'telefono', ''), '[^0-9+]', '', 'g'), ''),
    direccion = nullif(upper(btrim(coalesce(p_nuevo ->> 'direccion', ''))), ''),
    distrito = nullif(upper(btrim(coalesce(p_nuevo ->> 'distrito', ''))), ''),
    ciudad = nullif(upper(btrim(coalesce(p_nuevo ->> 'ciudad', ''))), ''),
    estado_civil = nullif(p_nuevo ->> 'estado_civil', ''),
    conyuge_nombre = nullif(upper(btrim(coalesce(p_nuevo ->> 'conyuge_nombre', ''))), ''),
    conyuge_dni = nullif(upper(regexp_replace(coalesce(p_nuevo ->> 'conyuge_dni', ''), '[^0-9A-Za-z]', '', 'g')), ''),
    conyuge_cotitular = coalesce((p_nuevo ->> 'conyuge_cotitular')::boolean, false)
      and nullif(btrim(coalesce(p_nuevo ->> 'conyuge_nombre', '')), '') is not null,
    cocomprador_nombre = nullif(upper(regexp_replace(btrim(coalesce(p_nuevo ->> 'cocomprador_nombre', '')), '\s+', ' ', 'g')), ''),
    cocomprador_dni = nullif(upper(regexp_replace(coalesce(p_nuevo ->> 'cocomprador_dni', ''), '[^0-9A-Za-z]', '', 'g')), '')
  where id = p_socio
  returning version into v_version;

  -- firmas: el nuevo titular empieza de cero
  select * into v_f from public.socio_firmas where socio_id = p_socio;
  if v_f.socio_id is not null then
    update public.socio_firmas set anexo_enviado = false, anexo_firmado = false, programado = false,
      cita_contrato = null, cita_nota = null, contrato_firmado = false, letras_pendientes = null,
      actualizado_en = now(), actualizado_por = (select auth.uid())
    where socio_id = p_socio;
  end if;
  update public.firma_escaneos
     set anulado = true, anulado_por = (select auth.uid()),
         anulado_motivo = 'Cambio de titularidad del ' || to_char(p_fecha, 'DD/MM/YYYY') || ': escaneo del titular anterior (' || v_s.nombre || ')'
   where socio_id = p_socio and not anulado;

  insert into public.socio_titularidades (socio_id, n_orden, fecha, motivo, anterior, nuevo, firmas_anteriores, actor_id)
  select p_socio, v_s.n_orden, p_fecha, btrim(p_motivo), v_anterior,
    (select jsonb_build_object('nombre', s.nombre, 'dni', s.dni, 'telefono', s.telefono, 'direccion', s.direccion,
       'distrito', s.distrito, 'estado_civil', s.estado_civil, 'conyuge_nombre', s.conyuge_nombre, 'conyuge_dni', s.conyuge_dni,
       'conyuge_cotitular', s.conyuge_cotitular, 'cocomprador_nombre', s.cocomprador_nombre, 'cocomprador_dni', s.cocomprador_dni)
     from public.socios s where s.id = p_socio),
    case when v_f.socio_id is not null then to_jsonb(v_f) - 'socio_id' end,
    (select auth.uid());

  return v_version;
end;
$$;
revoke all on function public.matriz_cambiar_titular(uuid,integer,date,text,jsonb) from public, anon;
grant execute on function public.matriz_cambiar_titular(uuid,integer,date,text,jsonb) to authenticated;
