-- Corrige 3 puestos en los que la base no coincidia con la tabla del cliente
-- (TABLA_DE_MERCADO_1028_actualizado_05-12.md). Encontrados el 2026-12-07
-- comparando los 1028 puestos de produccion (consultar_plano_publico) contra la
-- tabla: el plano mostraba 670 ocupados y la tabla da 669.
--
-- Causa: el sync del 03-12 se genero contra el snapshot puestos-extraidos.csv, que
-- ya tenia estos 3 puestos con el valor nuevo, asi que no emitio UPDATE para ellos;
-- la base seguia con el valor anterior (28-11).
--   A-298, A-300 (JUGUERIA): vendido en la base, libres desde la tabla 03-12.
--   A-702 (GRANOS VERDES): disponible en la base, VENDIDO a KEVIN JOSEPH VILA JANCCO
--     desde la tabla 30-11.
-- Resultado esperado: 669 vendidos en el plano.

do $$
declare
  v_total integer;
  v_omitidos text[] := '{}';
begin
  lock table public.puestos in share row exclusive mode;

  if exists (select 1 from public.puestos where codigo='A-298' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-298');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-298';
  end if;
  if exists (select 1 from public.puestos where codigo='A-300' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-300');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-300';
  end if;
  if exists (select 1 from public.puestos where codigo='A-702' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-702');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','KEVIN JOSEPH VILA JANCCO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-702';
  end if;

  select count(*) into v_total from public.puestos;
  if v_total <> 1028 then raise exception 'Conteo final inesperado: %', v_total; end if;
  raise notice '% filas no tocadas por estar separado/bloqueado (revisar a mano): %', coalesce(array_length(v_omitidos,1),0), v_omitidos;
end $$;

-- Verificacion: 3 filas (A-298 y A-300 disponible, A-702 vendido) y luego el total de vendidos.
select codigo, estado, ocupante->>'nombre' as ocupante
from public.puestos where codigo in ('A-298','A-300','A-702') order by codigo;
