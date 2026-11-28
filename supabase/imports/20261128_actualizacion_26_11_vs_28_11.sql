-- Sync to "Cambios_Tabla_Mercado_26-11_vs_28-11.pdf" (comparativo generado por el
-- cliente entre "TABLA_DE_MERCADO_1028_ACTUALIZADO_AL_26-11.md" y
-- "TABLA_DE_MERCADO_1028_actualizado_28-11.md"). Verificado fila por fila contra
-- ambos .md antes de escribir este script: coincide exactamente con el PDF.
-- Sin cambios de precio para ninguno de estos puestos entre ambas fuentes.
--
-- 4 puestos pasan de disponible a vendido (A-422, A-424, A-639, A-640).
-- 7 puestos pasan de vendido a disponible, se limpia ocupante (A-287, A-322,
--   A-324, A-337, A-445, A-561, A-562).
-- 2 puestos siguen vendido pero cambian de titular (A-563, A-564 -> KARINA
--   BARZOLA BARZOLA).
-- 10 puestos cambian de rubro VERDURAS -> AJI AMARILLO-ROCOTO-KION
--   (A-691..A-700). No existia ese rubro como sector en Supabase; se crea
--   igual que "YUCA / OLLUCO" y "LIBRES" en 20261126_reconcilia_rubro_1028.sql
--   (decision del cliente). orden=53 es provisional, solo para no chocar con
--   los sectores existentes; ajustar si el orden visual importa.
--
-- Omite puestos que estén separado/bloqueado al momento de correr: son
-- transacciones en vivo de la app y no se pisan a ciegas.
-- Revisar antes de correr. No se aplica desde esta maquina (sin credenciales de produccion).

insert into public.sectores(nombre,rubro,color,orden) values
('AJI AMARILLO-ROCOTO-KION','AJI AMARILLO-ROCOTO-KION','#64748b',53)
on conflict (nombre) do nothing;

do $$
declare
  v_total integer;
  v_omitidos text[] := '{}';
begin
  lock table public.puestos in share row exclusive mode;

  -- Pasan a OCUPADO (disponible -> vendido)
  if exists (select 1 from public.puestos where codigo='A-422' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-422');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','LISBETH CARMEN SOTO BACILIO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-422';
  end if;
  if exists (select 1 from public.puestos where codigo='A-424' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-424');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','LISBETH CARMEN SOTO BACILIO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-424';
  end if;
  if exists (select 1 from public.puestos where codigo='A-639' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-639');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','CHABELA BARZOLA OSORIO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-639';
  end if;
  if exists (select 1 from public.puestos where codigo='A-640' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-640');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','CHABELA BARZOLA OSORIO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-640';
  end if;

  -- Pasan a DISPONIBLE (vendido -> disponible)
  if exists (select 1 from public.puestos where codigo='A-287' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-287');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-287';
  end if;
  if exists (select 1 from public.puestos where codigo='A-322' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-322');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-322';
  end if;
  if exists (select 1 from public.puestos where codigo='A-324' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-324');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-324';
  end if;
  if exists (select 1 from public.puestos where codigo='A-337' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-337');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-337';
  end if;
  if exists (select 1 from public.puestos where codigo='A-445' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-445');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-445';
  end if;
  if exists (select 1 from public.puestos where codigo='A-561' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-561');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-561';
  end if;
  if exists (select 1 from public.puestos where codigo='A-562' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-562');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-562';
  end if;

  -- Siguen OCUPADOS pero cambian de titular
  if exists (select 1 from public.puestos where codigo='A-563' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-563');
  else
    update public.puestos set ocupante=jsonb_build_object('nombre','KARINA BARZOLA BARZOLA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-563';
  end if;
  if exists (select 1 from public.puestos where codigo='A-564' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-564');
  else
    update public.puestos set ocupante=jsonb_build_object('nombre','KARINA BARZOLA BARZOLA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-564';
  end if;

  -- Cambios de rubro: VERDURAS -> AJI AMARILLO-ROCOTO-KION (no depende de estado)
  update public.puestos set sector_id=(select id from public.sectores where nombre='AJI AMARILLO-ROCOTO-KION'), version=version+1, actualizado_en=now()
  where codigo in ('A-691','A-692','A-693','A-694','A-695','A-696','A-697','A-698','A-699','A-700');

  select count(*) into v_total from public.puestos;
  if v_total <> 1028 then raise exception 'Conteo final inesperado: %', v_total; end if;
  raise notice '% filas no tocadas por estar separado/bloqueado (revisar a mano): %', coalesce(array_length(v_omitidos,1),0), v_omitidos;
end $$;
