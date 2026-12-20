-- Registro de pagos de socios y compradores (2026-12-21).
-- * Cada pago es una fila: fecha, concepto, monto, medio y N° de operacion.
-- * Los pagos NO se borran ni se editan: si hubo un error se ANULAN con motivo (queda el rastro).
-- * Solo el editor de la matriz (superadmin con 2FA) registra o anula; los lectores de la matriz los ven.
-- * El "pago anticipado" de la ficha se sigue tomando como recibido; aqui van los pagos posteriores.

create table public.socio_pagos (
  id uuid primary key default gen_random_uuid(),
  socio_id uuid not null references public.socios(id) on delete cascade,
  fecha date not null check (fecha between date '2024-01-01' and date '2100-01-01'),
  -- FIRMA: pago a la firma del contrato (al contado: el 40%); SEGUNDO: 2.o pago (max. 3 meses);
  -- CUOTA: cuota mensual N; FINAL: pago final al contado; OTRO: cualquier otro abono
  concepto text not null check (concepto in ('FIRMA', 'SEGUNDO', 'CUOTA', 'FINAL', 'OTRO')),
  cuota_n smallint check (cuota_n between 1 and 600),
  monto numeric(12, 2) not null check (monto > 0 and monto < 10000000),
  medio text not null default 'DEPOSITO' check (medio in ('DEPOSITO', 'TRANSFERENCIA', 'EFECTIVO', 'CHEQUE', 'OTRO')),
  operacion text check (char_length(operacion) <= 60),
  nota text check (char_length(nota) <= 300),
  anulado boolean not null default false,
  anulado_motivo text check (char_length(anulado_motivo) <= 300),
  anulado_en timestamptz,
  registrado_por uuid,
  creado_en timestamptz not null default now(),
  constraint socio_pagos_cuota_n check ((concepto = 'CUOTA') = (cuota_n is not null)),
  constraint socio_pagos_anulacion check (not anulado or char_length(btrim(coalesce(anulado_motivo, ''))) >= 5)
);
create index socio_pagos_socio on public.socio_pagos (socio_id, fecha);

-- quien registra lo pone la base (no el navegador); una vez creado, solo se puede anular
create function public.socio_pagos_proteger() returns trigger language plpgsql
set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.registrado_por := (select auth.uid());
    new.creado_en := now();
    new.anulado := false; new.anulado_motivo := null; new.anulado_en := null;
    return new;
  end if;
  if old.anulado then
    raise exception 'Este pago ya está anulado.';
  end if;
  if not new.anulado or (new.socio_id, new.fecha, new.concepto, new.cuota_n, new.monto, new.medio, new.operacion, new.nota,
      new.registrado_por, new.creado_en) is distinct from (old.socio_id, old.fecha, old.concepto, old.cuota_n, old.monto, old.medio,
      old.operacion, old.nota, old.registrado_por, old.creado_en) then
    raise exception 'Un pago registrado no se modifica: anúlalo con un motivo y registra el correcto.';
  end if;
  new.anulado_motivo := btrim(new.anulado_motivo);
  new.anulado_en := now();
  return new;
end;
$$;
create trigger socio_pagos_proteger before insert or update on public.socio_pagos
  for each row execute function public.socio_pagos_proteger();
create trigger socio_pagos_auditoria after insert or update or delete on public.socio_pagos
  for each row execute function public.matriz_registrar_cambio();

alter table public.socio_pagos enable row level security;
revoke all on public.socio_pagos from anon, authenticated;
grant select, insert, update on public.socio_pagos to authenticated; -- sin delete
create policy pagos_leer on public.socio_pagos for select to authenticated
  using ((select public.matriz_lector()));
create policy pagos_registrar on public.socio_pagos for insert to authenticated
  with check ((select public.matriz_editor()));
create policy pagos_anular on public.socio_pagos for update to authenticated
  using ((select public.matriz_editor())) with check ((select public.matriz_editor()));

-- al eliminar un socio, su copia en el historial incluye sus pagos
-- (matriz_eliminar_socio inserta la copia antes de borrar, cuando los pagos aun existen)
create function public.socios_eliminados_con_pagos() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  new.copia := coalesce(new.copia, '{}'::jsonb) || jsonb_build_object('pagos', coalesce(
    (select jsonb_agg(to_jsonb(p) order by p.fecha, p.creado_en) from public.socio_pagos p where p.socio_id = new.socio_id), '[]'::jsonb));
  return new;
end;
$$;
revoke all on function public.socios_eliminados_con_pagos() from public, anon, authenticated;
create trigger socios_eliminados_con_pagos before insert on public.socios_eliminados
  for each row execute function public.socios_eliminados_con_pagos();
