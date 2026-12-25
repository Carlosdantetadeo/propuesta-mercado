-- Pagos desde la carga de las hojas (2026-12-24).
-- En Supabase la cuenta carga_hoja no puede usar el esquema auth (el "grant usage on schema auth" de la migracion
-- 0005 no tiene efecto alli), y el trigger socio_pagos_proteger llama a auth.uid(). Por eso la carga registra y anula
-- pagos con estas dos funciones (security definer), que solo esa cuenta puede ejecutar. Las reglas de pagos no
-- cambian: un pago no se edita ni se borra; solo se anula con motivo.

create function public.carga_registrar_pago(p_socio uuid, p_fecha date, p_concepto text, p_monto numeric, p_nota text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_nota is null or p_nota not like 'Carga desde hoja:%' then
    raise exception 'Solo para pagos de la carga desde hoja';
  end if;
  insert into public.socio_pagos (socio_id, fecha, concepto, monto, medio, nota)
  values (p_socio, p_fecha, p_concepto, p_monto, 'DEPOSITO', p_nota) returning id into v_id;
  return v_id;
end;
$$;

-- solo anula pagos que registro la carga (para la reversa de una carga)
create function public.carga_anular_pago(p_pago uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.socio_pagos set anulado = true, anulado_motivo = p_motivo
  where id = p_pago and not anulado and nota like 'Carga desde hoja:%';
  if not found then raise exception 'Ese pago no existe, ya está anulado o no lo registró la carga'; end if;
end;
$$;

revoke all on function public.carga_registrar_pago(uuid, date, text, numeric, text) from public, anon, authenticated;
revoke all on function public.carga_anular_pago(uuid, text) from public, anon, authenticated;
grant execute on function public.carga_registrar_pago(uuid, date, text, numeric, text) to carga_hoja;
grant execute on function public.carga_anular_pago(uuid, text) to carga_hoja;

-- la carga ya no escribe pagos directamente
revoke insert, update on public.socio_pagos from carga_hoja;
drop policy if exists carga_pagos_crear on public.socio_pagos;
drop policy if exists carga_pagos_anular on public.socio_pagos;

-- la primera carga guardo algunos "sin valor" como null de JSON en vez de vacio: se limpian
update ingestion.sync_rows set valores = null where jsonb_typeof(valores) = 'null';
