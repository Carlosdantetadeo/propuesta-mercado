-- Sincroniza inventario con 'TABLA_DE_MERCADO_1028_actualizado_05-12.md'.
-- Diff campo por campo contra la fuente ya aplicada (03-12 liberacion de puestos):
-- 1028 codigos en ambas, sin altas ni bajas, sin cambios de rubro, area ni precio.
-- Los 19 'ELIMINADO' (V-121..130, S-978..986) son los mismos del 03-12 y ya no
-- se dibujan en el plano; no se tocan aqui.
--
-- 8 cambios de estado:
--   A disponible (se limpia ocupante): A-15, A-17, A-19 (PESCADO), A-443 (GOLOSINAS),
--     A-560 (CHIFA), A-564 (FRUTOS SECOS)
--   A vendido: A-473 (P. SIERRA Y MENESTRA) -> JEFFERSON BARZOLA BARZOLA
--              A-865 (VERDURAS)             -> MIGUEL ANGEL RODRIGUEZ BOHORQUEZ
--
-- Omite puestos que esten separado/bloqueado al momento de correr (transacciones
-- en vivo de la app). Correr en el SQL Editor de Supabase (lhxcreidqswmbkhsebly).

do $$
declare
  v_total integer;
  v_omitidos text[] := '{}';
begin
  lock table public.puestos in share row exclusive mode;

  if exists (select 1 from public.puestos where codigo='A-15' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-15');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-15';
  end if;
  if exists (select 1 from public.puestos where codigo='A-17' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-17');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-17';
  end if;
  if exists (select 1 from public.puestos where codigo='A-19' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-19');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-19';
  end if;
  if exists (select 1 from public.puestos where codigo='A-443' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-443');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-443';
  end if;
  if exists (select 1 from public.puestos where codigo='A-473' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-473');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','JEFFERSON BARZOLA BARZOLA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-473';
  end if;
  if exists (select 1 from public.puestos where codigo='A-560' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-560');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-560';
  end if;
  if exists (select 1 from public.puestos where codigo='A-564' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-564');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-564';
  end if;
  if exists (select 1 from public.puestos where codigo='A-865' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-865');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','MIGUEL ANGEL RODRIGUEZ BOHORQUEZ','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-865';
  end if;

  select count(*) into v_total from public.puestos;
  if v_total <> 1028 then raise exception 'Conteo final inesperado: %', v_total; end if;
  raise notice '% filas no tocadas por estar separado/bloqueado (revisar a mano): %', coalesce(array_length(v_omitidos,1),0), v_omitidos;
end $$;

-- Verificacion (debe dar 8 filas con el estado indicado arriba):
select codigo, estado, ocupante->>'nombre' as ocupante
from public.puestos
where codigo in ('A-15','A-17','A-19','A-443','A-473','A-560','A-564','A-865')
order by codigo;
