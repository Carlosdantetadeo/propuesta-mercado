-- Sincroniza inventario con 'TABLA DE MERCADO 1028 - ULTIMO ACTUALIZADO 03-12
-- (LIBERACION DE PUESTOS).xlsx', la fuente mas reciente entregada por el cliente.
-- Verificado fila por fila contra docs/mercado/puestos-extraidos.csv (snapshot
-- del ultimo sync, 28-11): 0 altas, 0 bajas, 0 cambios de precio.
--
-- 85 puestos cambian de rubro (sector_id). Dentro de ellos:
--  - A-701..710 GRANOS VERDES y A-791..800 CHOCLO: esta es la reconciliacion que
--    ya se aplico el 2026-11-26 (20261126_reconcilia_rubro_1028.sql) -- el snapshot
--    CSV de referencia nunca se actualizo con ese cambio, asi que vuelve a aparecer
--    aqui como 'diferencia'; re-aplicarlo es inofensivo (deja el mismo valor).
--  - S-913..977 (todo el tramo MASCOTAS/PELUQUERIA/.../T.TECNOLOGIA de servicios):
--    reordena la franja completa de servicios. Confirmado con evidencia visual
--    directa contra 'MASTER PLAN 1 DIC (2).pdf' (el plano que el cliente indico
--    como definitivo) antes de escribir este archivo -- no es una suposicion.
--  - V-211..220 MALETA -> COSTURA: el rubro 'MALETA' desaparece de la fuente nueva
--    por completo (0 ocurrencias); el plano nuevo imprime 'COSTURA' sobre ese mismo
--    rango. V-121..130 (COSTURA en la base actual) sigue sin trazarse en el plano,
--    sin cambios aqui -- decision pendiente de una futura actualizacion.
--
-- 78 puestos cambian de estado: 34 pasan a VENDIDO (con comprador, de las columnas
-- NOMBRES/APELLIDOS/REFERENCIA de la fuente) y 44 pasan a DISPONIBLE (se limpia
-- ocupante). Sin cambios de precio en ningun caso.
--
-- Omite puestos que esten separado/bloqueado al momento de correr: son
-- transacciones en vivo de la app y no se pisan a ciegas.
-- Revisar antes de correr. No se aplica desde esta maquina (sin credenciales de produccion).

do $$
declare
  v_total integer;
  v_omitidos text[] := '{}';
begin
  lock table public.puestos in share row exclusive mode;

  if exists (select 1 from public.puestos where codigo='A-83' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-83');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-83';
  end if;
  if exists (select 1 from public.puestos where codigo='A-140' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-140');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-140';
  end if;
  if exists (select 1 from public.puestos where codigo='A-147' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-147');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','JHOSMAR HUAROCC ADRIANO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-147';
  end if;
  if exists (select 1 from public.puestos where codigo='A-149' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-149');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','LUZ LILIANA TORO GONZALES','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-149';
  end if;
  if exists (select 1 from public.puestos where codigo='A-185' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-185');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','JAQUELINE GABRIEL GUIVARRA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-185';
  end if;
  if exists (select 1 from public.puestos where codigo='A-199' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-199');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-199';
  end if;
  if exists (select 1 from public.puestos where codigo='A-283' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-283');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-283';
  end if;
  if exists (select 1 from public.puestos where codigo='A-291' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-291');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-291';
  end if;
  if exists (select 1 from public.puestos where codigo='A-294' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-294');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','MARYORI GRIETA BARZOLA ORE','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-294';
  end if;
  if exists (select 1 from public.puestos where codigo='A-363' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-363');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-363';
  end if;
  if exists (select 1 from public.puestos where codigo='A-376' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-376');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','ABEL BARZOLA OSORIO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-376';
  end if;
  if exists (select 1 from public.puestos where codigo='A-378' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-378');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','ABEL BARZOLA OSORIO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-378';
  end if;
  if exists (select 1 from public.puestos where codigo='A-383' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-383');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-383';
  end if;
  if exists (select 1 from public.puestos where codigo='A-385' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-385');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-385';
  end if;
  if exists (select 1 from public.puestos where codigo='A-393' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-393');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-393';
  end if;
  if exists (select 1 from public.puestos where codigo='A-425' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-425');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-425';
  end if;
  if exists (select 1 from public.puestos where codigo='A-453' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-453');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-453';
  end if;
  if exists (select 1 from public.puestos where codigo='A-478' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-478');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-478';
  end if;
  if exists (select 1 from public.puestos where codigo='A-530' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-530');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','GUILLERMO ALCIDES LOAYZA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-530';
  end if;
  if exists (select 1 from public.puestos where codigo='A-575' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-575');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-575';
  end if;
  if exists (select 1 from public.puestos where codigo='A-576' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-576');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-576';
  end if;
  if exists (select 1 from public.puestos where codigo='A-581' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-581');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-581';
  end if;
  if exists (select 1 from public.puestos where codigo='A-582' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-582');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-582';
  end if;
  if exists (select 1 from public.puestos where codigo='A-588' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-588');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','PEDRO ECHEVARRIA LAGUNA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-588';
  end if;
  if exists (select 1 from public.puestos where codigo='A-591' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-591');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','GIOVANNA CALA BARRIOS','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-591';
  end if;
  if exists (select 1 from public.puestos where codigo='A-592' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-592');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','JHONY HUANAY LUCAS','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-592';
  end if;
  if exists (select 1 from public.puestos where codigo='A-606' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-606');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-606';
  end if;
  if exists (select 1 from public.puestos where codigo='A-631' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-631');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','PROMMASA PROMMASA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-631';
  end if;
  if exists (select 1 from public.puestos where codigo='A-632' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-632');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','PROMMASA PROMMASA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-632';
  end if;
  if exists (select 1 from public.puestos where codigo='A-633' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-633');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','PROMMASA PROMMASA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-633';
  end if;
  if exists (select 1 from public.puestos where codigo='A-634' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-634');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','PROMMASA PROMMASA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-634';
  end if;
  if exists (select 1 from public.puestos where codigo='A-635' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-635');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','PROMMASA PROMMASA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-635';
  end if;
  if exists (select 1 from public.puestos where codigo='A-636' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-636');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','PROMMASA PROMMASA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-636';
  end if;
  if exists (select 1 from public.puestos where codigo='A-637' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-637');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','PROMMASA PROMMASA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-637';
  end if;
  if exists (select 1 from public.puestos where codigo='A-638' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-638');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','PROMMASA PROMMASA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-638';
  end if;
  if exists (select 1 from public.puestos where codigo='A-648' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-648');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','MARYLUZ SEVILLANO MORENO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-648';
  end if;
  if exists (select 1 from public.puestos where codigo='A-700' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-700');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','NELSON VILA JANCCO','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-700';
  end if;
  if exists (select 1 from public.puestos where codigo='A-701' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-701');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-701';
  end if;
  if exists (select 1 from public.puestos where codigo='A-702' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-702');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), version=version+1, actualizado_en=now() where codigo='A-702';
  end if;
  if exists (select 1 from public.puestos where codigo='A-703' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-703');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), version=version+1, actualizado_en=now() where codigo='A-703';
  end if;
  if exists (select 1 from public.puestos where codigo='A-704' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-704');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-704';
  end if;
  if exists (select 1 from public.puestos where codigo='A-705' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-705');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), version=version+1, actualizado_en=now() where codigo='A-705';
  end if;
  if exists (select 1 from public.puestos where codigo='A-706' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-706');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-706';
  end if;
  if exists (select 1 from public.puestos where codigo='A-707' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-707');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), version=version+1, actualizado_en=now() where codigo='A-707';
  end if;
  if exists (select 1 from public.puestos where codigo='A-708' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-708');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), version=version+1, actualizado_en=now() where codigo='A-708';
  end if;
  if exists (select 1 from public.puestos where codigo='A-709' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-709');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-709';
  end if;
  if exists (select 1 from public.puestos where codigo='A-710' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-710');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('GRANOS VERDES') limit 1), estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-710';
  end if;
  if exists (select 1 from public.puestos where codigo='A-744' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-744');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-744';
  end if;
  if exists (select 1 from public.puestos where codigo='A-755' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-755');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-755';
  end if;
  if exists (select 1 from public.puestos where codigo='A-772' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-772');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-772';
  end if;
  if exists (select 1 from public.puestos where codigo='A-791' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-791');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','VIANIY PALOMINO MUÑOZ','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-791';
  end if;
  if exists (select 1 from public.puestos where codigo='A-792' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-792');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','EDWAR MUÑOZ BOZA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-792';
  end if;
  if exists (select 1 from public.puestos where codigo='A-793' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-793');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','ERASMO GUTIERREZ ORTIZ','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-793';
  end if;
  if exists (select 1 from public.puestos where codigo='A-794' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-794');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','EDWAR MUÑOZ BOZA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-794';
  end if;
  if exists (select 1 from public.puestos where codigo='A-795' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-795');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','VIANIY PALOMINO MUÑOZ','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-795';
  end if;
  if exists (select 1 from public.puestos where codigo='A-796' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-796');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','ERICK KERWIN QUISPE FERNANDEZ','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-796';
  end if;
  if exists (select 1 from public.puestos where codigo='A-797' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-797');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','VIANIY PALOMINO MUÑOZ','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-797';
  end if;
  if exists (select 1 from public.puestos where codigo='A-798' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-798');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','LIDIA VIRGINIA PADILLA ORTEGA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-798';
  end if;
  if exists (select 1 from public.puestos where codigo='A-799' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-799');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','EUFEMIA QUISPE HUAMANI','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-799';
  end if;
  if exists (select 1 from public.puestos where codigo='A-800' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-800');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CHOCLO','CHOCLOS') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','FREDDY GUTIERREZ ESCRIBA','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-800';
  end if;
  if exists (select 1 from public.puestos where codigo='A-849' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-849');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','ZONIA RAMOS SIMON','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-849';
  end if;
  if exists (select 1 from public.puestos where codigo='A-850' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-850');
  else
    update public.puestos set estado='vendido', ocupante=jsonb_build_object('nombre','JUAN HUARANCA CONDORI','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='A-850';
  end if;
  if exists (select 1 from public.puestos where codigo='A-854' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-854');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-854';
  end if;
  if exists (select 1 from public.puestos where codigo='A-856' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-856');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-856';
  end if;
  if exists (select 1 from public.puestos where codigo='A-858' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-858');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-858';
  end if;
  if exists (select 1 from public.puestos where codigo='A-877' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-877');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-877';
  end if;
  if exists (select 1 from public.puestos where codigo='A-903' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-903');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-903';
  end if;
  if exists (select 1 from public.puestos where codigo='A-905' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'A-905');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='A-905';
  end if;
  if exists (select 1 from public.puestos where codigo='S-913' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-913');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('PELUQUERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-913';
  end if;
  if exists (select 1 from public.puestos where codigo='S-914' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-914');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('PELUQUERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-914';
  end if;
  if exists (select 1 from public.puestos where codigo='S-917' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-917');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CUIDADO PERSONAL') limit 1), version=version+1, actualizado_en=now() where codigo='S-917';
  end if;
  if exists (select 1 from public.puestos where codigo='S-918' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-918');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CUIDADO PERSONAL') limit 1), version=version+1, actualizado_en=now() where codigo='S-918';
  end if;
  if exists (select 1 from public.puestos where codigo='S-919' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-919');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('CUIDADO PERSONAL') limit 1), version=version+1, actualizado_en=now() where codigo='S-919';
  end if;
  if exists (select 1 from public.puestos where codigo='S-920' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-920');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSMETICO','COSMETICOS') limit 1), version=version+1, actualizado_en=now() where codigo='S-920';
  end if;
  if exists (select 1 from public.puestos where codigo='S-921' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-921');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSMETICO','COSMETICOS') limit 1), version=version+1, actualizado_en=now() where codigo='S-921';
  end if;
  if exists (select 1 from public.puestos where codigo='S-922' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-922');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSMETICO','COSMETICOS') limit 1), version=version+1, actualizado_en=now() where codigo='S-922';
  end if;
  if exists (select 1 from public.puestos where codigo='S-923' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-923');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('LIBRERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-923';
  end if;
  if exists (select 1 from public.puestos where codigo='S-924' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-924');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('LIBRERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-924';
  end if;
  if exists (select 1 from public.puestos where codigo='S-925' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-925');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('LIBRERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-925';
  end if;
  if exists (select 1 from public.puestos where codigo='S-926' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-926');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('SERVICIO TECNICO','SERVICIO TÉCNICO','SERV. TECNICO') limit 1), version=version+1, actualizado_en=now() where codigo='S-926';
  end if;
  if exists (select 1 from public.puestos where codigo='S-927' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-927');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('SERVICIO TECNICO','SERVICIO TÉCNICO','SERV. TECNICO') limit 1), version=version+1, actualizado_en=now() where codigo='S-927';
  end if;
  if exists (select 1 from public.puestos where codigo='S-928' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-928');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('SERVICIO TECNICO','SERVICIO TÉCNICO','SERV. TECNICO') limit 1), version=version+1, actualizado_en=now() where codigo='S-928';
  end if;
  if exists (select 1 from public.puestos where codigo='S-929' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-929');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('SERVICIO TECNICO','SERVICIO TÉCNICO','SERV. TECNICO') limit 1), version=version+1, actualizado_en=now() where codigo='S-929';
  end if;
  if exists (select 1 from public.puestos where codigo='S-930' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-930');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('SERVICIO TECNICO','SERVICIO TÉCNICO','SERV. TECNICO') limit 1), version=version+1, actualizado_en=now() where codigo='S-930';
  end if;
  if exists (select 1 from public.puestos where codigo='S-931' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-931');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('LICORERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-931';
  end if;
  if exists (select 1 from public.puestos where codigo='S-932' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-932');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('LICORERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-932';
  end if;
  if exists (select 1 from public.puestos where codigo='S-933' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-933');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('LICORERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-933';
  end if;
  if exists (select 1 from public.puestos where codigo='S-935' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-935');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('PAPELERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-935';
  end if;
  if exists (select 1 from public.puestos where codigo='S-936' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-936');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('PAPELERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-936';
  end if;
  if exists (select 1 from public.puestos where codigo='S-937' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-937');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('PAPELERIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-937';
  end if;
  if exists (select 1 from public.puestos where codigo='S-939' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-939');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('BANCOS O CAJAS') limit 1), version=version+1, actualizado_en=now() where codigo='S-939';
  end if;
  if exists (select 1 from public.puestos where codigo='S-940' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-940');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('BANCOS O CAJAS') limit 1), version=version+1, actualizado_en=now() where codigo='S-940';
  end if;
  if exists (select 1 from public.puestos where codigo='S-941' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-941');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('BANCOS O CAJAS') limit 1), version=version+1, actualizado_en=now() where codigo='S-941';
  end if;
  if exists (select 1 from public.puestos where codigo='S-942' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-942');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('BANCOS O CAJAS') limit 1), version=version+1, actualizado_en=now() where codigo='S-942';
  end if;
  if exists (select 1 from public.puestos where codigo='S-943' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-943');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('BANCOS O CAJAS') limit 1), version=version+1, actualizado_en=now() where codigo='S-943';
  end if;
  if exists (select 1 from public.puestos where codigo='S-944' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-944');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('BANCOS O CAJAS') limit 1), version=version+1, actualizado_en=now() where codigo='S-944';
  end if;
  if exists (select 1 from public.puestos where codigo='S-949' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-949');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TELEFONIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-949';
  end if;
  if exists (select 1 from public.puestos where codigo='S-950' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-950');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TELEFONIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-950';
  end if;
  if exists (select 1 from public.puestos where codigo='S-951' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-951');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TELEFONIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-951';
  end if;
  if exists (select 1 from public.puestos where codigo='S-952' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-952');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TELEFONIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-952';
  end if;
  if exists (select 1 from public.puestos where codigo='S-953' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-953');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TELEFONIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-953';
  end if;
  if exists (select 1 from public.puestos where codigo='S-954' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-954');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TELEFONIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-954';
  end if;
  if exists (select 1 from public.puestos where codigo='S-956' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-956');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('FARMACIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-956';
  end if;
  if exists (select 1 from public.puestos where codigo='S-957' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-957');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('FARMACIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-957';
  end if;
  if exists (select 1 from public.puestos where codigo='S-958' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-958');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('FARMACIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-958';
  end if;
  if exists (select 1 from public.puestos where codigo='S-959' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-959');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('FARMACIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-959';
  end if;
  if exists (select 1 from public.puestos where codigo='S-960' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-960');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('FARMACIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-960';
  end if;
  if exists (select 1 from public.puestos where codigo='S-961' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-961');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('FARMACIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-961';
  end if;
  if exists (select 1 from public.puestos where codigo='S-962' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-962');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('FARMACIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-962';
  end if;
  if exists (select 1 from public.puestos where codigo='S-963' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-963');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('FARMACIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-963';
  end if;
  if exists (select 1 from public.puestos where codigo='S-964' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-964');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('FARMACIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-964';
  end if;
  if exists (select 1 from public.puestos where codigo='S-966' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-966');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TIENDA DE CONVENIENCIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-966';
  end if;
  if exists (select 1 from public.puestos where codigo='S-967' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-967');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TIENDA DE CONVENIENCIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-967';
  end if;
  if exists (select 1 from public.puestos where codigo='S-968' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-968');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TIENDA DE CONVENIENCIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-968';
  end if;
  if exists (select 1 from public.puestos where codigo='S-969' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-969');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TIENDA DE CONVENIENCIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-969';
  end if;
  if exists (select 1 from public.puestos where codigo='S-970' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-970');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('TIENDA DE CONVENIENCIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-970';
  end if;
  if exists (select 1 from public.puestos where codigo='S-971' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-971');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('APUESTAS') limit 1), version=version+1, actualizado_en=now() where codigo='S-971';
  end if;
  if exists (select 1 from public.puestos where codigo='S-972' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-972');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('APUESTAS') limit 1), version=version+1, actualizado_en=now() where codigo='S-972';
  end if;
  if exists (select 1 from public.puestos where codigo='S-973' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-973');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('APUESTAS') limit 1), version=version+1, actualizado_en=now() where codigo='S-973';
  end if;
  if exists (select 1 from public.puestos where codigo='S-974' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-974');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('T. TECNOLOGIA','TECNOLOGÍA','TECNOLOGIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-974';
  end if;
  if exists (select 1 from public.puestos where codigo='S-975' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-975');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('T. TECNOLOGIA','TECNOLOGÍA','TECNOLOGIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-975';
  end if;
  if exists (select 1 from public.puestos where codigo='S-976' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-976');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('T. TECNOLOGIA','TECNOLOGÍA','TECNOLOGIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-976';
  end if;
  if exists (select 1 from public.puestos where codigo='S-977' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-977');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('T. TECNOLOGIA','TECNOLOGÍA','TECNOLOGIA') limit 1), version=version+1, actualizado_en=now() where codigo='S-977';
  end if;
  if exists (select 1 from public.puestos where codigo='S-978' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-978');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='S-978';
  end if;
  if exists (select 1 from public.puestos where codigo='S-979' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-979');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='S-979';
  end if;
  if exists (select 1 from public.puestos where codigo='S-980' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-980');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='S-980';
  end if;
  if exists (select 1 from public.puestos where codigo='S-981' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-981');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='S-981';
  end if;
  if exists (select 1 from public.puestos where codigo='S-982' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-982');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='S-982';
  end if;
  if exists (select 1 from public.puestos where codigo='S-983' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-983');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='S-983';
  end if;
  if exists (select 1 from public.puestos where codigo='S-984' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-984');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='S-984';
  end if;
  if exists (select 1 from public.puestos where codigo='S-985' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-985');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='S-985';
  end if;
  if exists (select 1 from public.puestos where codigo='S-986' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'S-986');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='S-986';
  end if;
  if exists (select 1 from public.puestos where codigo='V-121' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-121');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='V-121';
  end if;
  if exists (select 1 from public.puestos where codigo='V-124' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-124');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='V-124';
  end if;
  if exists (select 1 from public.puestos where codigo='V-211' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-211');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','ERICK KERWIN QUISPE FERNANDEZ','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='V-211';
  end if;
  if exists (select 1 from public.puestos where codigo='V-212' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-212');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), version=version+1, actualizado_en=now() where codigo='V-212';
  end if;
  if exists (select 1 from public.puestos where codigo='V-213' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-213');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), version=version+1, actualizado_en=now() where codigo='V-213';
  end if;
  if exists (select 1 from public.puestos where codigo='V-214' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-214');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), estado='vendido', ocupante=jsonb_build_object('nombre','NANCY MAMANI','referencia','PROMMASA'), version=version+1, actualizado_en=now() where codigo='V-214';
  end if;
  if exists (select 1 from public.puestos where codigo='V-215' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-215');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), version=version+1, actualizado_en=now() where codigo='V-215';
  end if;
  if exists (select 1 from public.puestos where codigo='V-216' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-216');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), version=version+1, actualizado_en=now() where codigo='V-216';
  end if;
  if exists (select 1 from public.puestos where codigo='V-217' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-217');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), version=version+1, actualizado_en=now() where codigo='V-217';
  end if;
  if exists (select 1 from public.puestos where codigo='V-218' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-218');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), version=version+1, actualizado_en=now() where codigo='V-218';
  end if;
  if exists (select 1 from public.puestos where codigo='V-219' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-219');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), version=version+1, actualizado_en=now() where codigo='V-219';
  end if;
  if exists (select 1 from public.puestos where codigo='V-220' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-220');
  else
    update public.puestos set sector_id=(select id from public.sectores where nombre in ('COSTURA') limit 1), version=version+1, actualizado_en=now() where codigo='V-220';
  end if;
  if exists (select 1 from public.puestos where codigo='V-248' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-248');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='V-248';
  end if;
  if exists (select 1 from public.puestos where codigo='V-250' and estado in ('separado','bloqueado')) then
    v_omitidos := array_append(v_omitidos, 'V-250');
  else
    update public.puestos set estado='disponible', ocupante=null, version=version+1, actualizado_en=now() where codigo='V-250';
  end if;

  select count(*) into v_total from public.puestos;
  if v_total <> 1028 then raise exception 'Conteo final inesperado: %', v_total; end if;
  raise notice '% filas no tocadas por estar separado/bloqueado (revisar a mano): %', coalesce(array_length(v_omitidos,1),0), v_omitidos;
end $$;
