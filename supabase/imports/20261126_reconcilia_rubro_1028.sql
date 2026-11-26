-- Reconcilia el rubro (sector_id) de 34 puestos con lo que indica
-- "TABLA DE MERCADO 1028 - 25-11.md". Solo cambia sector_id; no toca
-- precio, estado ni ocupante.
--
-- A-701..A-710: en Supabase estan en CHOCLOS, el md dice GRANOS VERDES.
-- A-791..A-800: en Supabase estan en VERDURAS, el md dice CHOCLO (=> sector CHOCLOS).
-- A-411..A-420: el md dice "YUCA / OLLUCO" (un solo rubro combinado); en Supabase
--   existian YUCA y OLLUCO como sectores separados y ninguno tenia puestos
--   asignados, asi que se crea el sector combinado "YUCA / OLLUCO" tal cual
--   el md, en vez de repartir entre los dos sectores viejos (decision del cliente).
-- S-983..S-986: el md dice "LIBRES", rubro que no existia como sector en
--   Supabase; se crea el sector "LIBRES" (decision del cliente).
--
-- Revisar antes de correr. No se aplica desde esta maquina (sin credenciales de produccion).
insert into public.sectores(nombre,rubro,color,orden) values
('YUCA / OLLUCO','YUCA / OLLUCO','#64748b',51),
('LIBRES','LIBRES','#64748b',52)
on conflict (nombre) do nothing;

update public.puestos set sector_id=(select id from public.sectores where nombre='GRANOS VERDES'), version=version+1, actualizado_en=now()
where codigo in ('A-701','A-702','A-703','A-704','A-705','A-706','A-707','A-708','A-709','A-710');

update public.puestos set sector_id=(select id from public.sectores where nombre='CHOCLOS'), version=version+1, actualizado_en=now()
where codigo in ('A-791','A-792','A-793','A-794','A-795','A-796','A-797','A-798','A-799','A-800');

update public.puestos set sector_id=(select id from public.sectores where nombre='YUCA / OLLUCO'), version=version+1, actualizado_en=now()
where codigo in ('A-411','A-412','A-413','A-414','A-415','A-416','A-417','A-418','A-419','A-420');

update public.puestos set sector_id=(select id from public.sectores where nombre='LIBRES'), version=version+1, actualizado_en=now()
where codigo in ('S-983','S-984','S-985','S-986');
