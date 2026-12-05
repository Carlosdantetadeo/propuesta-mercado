-- Recalcula el contorno de zona para los sectores afectados por la
-- actualizacion 20261203_sync_tabla_1028_liberacion_puestos.sql (reordenamiento
-- completo de la franja de servicios S-939..977, GRANOS VERDES/CHOCLOS, y
-- MALETA -> COSTURA). Reemplaza el contorno calculado en 20261202 para estos
-- sectores; los sectores no listados aqui no cambiaron de miembros y conservan
-- el contorno que ya tienen.
--
-- MALETA se vacia a '[]' (0 puestos: el rubro desaparecio de la fuente).
-- Pequenos huecos estructurales del plano (ej. la escalera entre S-972 y
-- S-973) hacen que algunos sectores queden en 2 cajas en vez de 1 continua;
-- es visualmente correcto, no un error de calculo.
--
-- Revisar antes de correr. No se aplica desde esta maquina (sin credenciales de produccion).

update public.sectores set contorno = '[[[1971.1, 348.8], [2073.8, 348.8], [2073.8, 388.6], [1971.1, 388.6]], [[2180.6, 349.0], [2234.3, 349.0], [2234.3, 388.8], [2180.6, 388.8]]]'::jsonb
where nombre in ('APUESTAS');

update public.sectores set contorno = '[[[582.9, 1411.8], [685.6, 1411.8], [685.6, 1451.6], [582.9, 1451.6]]]'::jsonb
where nombre in ('ARTICULOS PARA MASCOTAS','MASCOTAS','PARA ANIMALES');

update public.sectores set contorno = '[[[293.7, 348.1], [787.4, 348.1], [787.4, 389.1], [293.7, 389.1]]]'::jsonb
where nombre in ('BANCOS O CAJAS');

update public.sectores set contorno = '[[[2051.0, 819.4], [2123.4, 819.4], [2123.4, 990.0], [2051.0, 990.0]]]'::jsonb
where nombre in ('CHOCLO','CHOCLOS');

update public.sectores set contorno = '[[[1135.3, 1411.5], [1284.2, 1411.5], [1284.2, 1451.4], [1135.3, 1451.4]]]'::jsonb
where nombre in ('COSMETICO','COSMETICOS');

update public.sectores set contorno = '[[[677.4, 1225.3], [749.9, 1225.3], [749.9, 1395.8], [677.4, 1395.8]]]'::jsonb
where nombre in ('COSTURA');

update public.sectores set contorno = '[[[877.1, 1411.8], [1028.8, 1411.8], [1028.8, 1451.7], [877.1, 1451.7]]]'::jsonb
where nombre in ('CUIDADO PERSONAL');

update public.sectores set contorno = '[[[1236.3, 348.9], [1732.0, 348.9], [1732.0, 389.7], [1236.3, 389.7]]]'::jsonb
where nombre in ('FARMACIA');

update public.sectores set contorno = '[[[1658.7, 815.7], [1927.3, 815.7], [1927.3, 989.9], [1658.7, 989.9]]]'::jsonb
where nombre in ('GRANOS VERDES');

update public.sectores set contorno = '[[[1276.6, 1411.5], [1427.2, 1411.5], [1427.2, 1451.3], [1276.6, 1451.3]]]'::jsonb
where nombre in ('LIBRERIA');

update public.sectores set contorno = '[[[1678.3, 1411.9], [1879.0, 1411.9], [1879.0, 1451.7], [1678.3, 1451.7]]]'::jsonb
where nombre in ('LICORERIA');

update public.sectores set contorno = '[]'::jsonb
where nombre in ('MALETA');

update public.sectores set contorno = '[[[1874.4, 1411.9], [2075.2, 1411.9], [2075.2, 1451.7], [1874.4, 1451.7]]]'::jsonb
where nombre in ('PAPELERIA');

update public.sectores set contorno = '[[[681.0, 1411.8], [881.7, 1411.8], [881.7, 1451.6], [681.0, 1451.6]]]'::jsonb
where nombre in ('PELUQUERIA');

update public.sectores set contorno = '[[[1422.6, 1411.5], [1682.9, 1411.5], [1682.9, 1452.3], [1422.6, 1452.3]]]'::jsonb
where nombre in ('SERVICIO TECNICO','SERVICIO TÉCNICO','SERV. TECNICO');

update public.sectores set contorno = '[[[2229.7, 349.0], [2430.4, 349.0], [2430.4, 389.0], [2229.7, 389.0]]]'::jsonb
where nombre in ('T. TECNOLOGIA','TECNOLOGÍA','TECNOLOGIA');

update public.sectores set contorno = '[[[782.8, 349.4], [1028.8, 349.4], [1028.8, 389.3], [782.8, 389.3]], [[1138.3, 349.9], [1241.0, 349.9], [1241.0, 389.7], [1138.3, 389.7]]]'::jsonb
where nombre in ('TELEFONIA');

update public.sectores set contorno = '[[[1727.4, 348.7], [1975.8, 348.7], [1975.8, 388.8], [1727.4, 388.8]]]'::jsonb
where nombre in ('TIENDA DE CONVENIENCIA');

update public.sectores set contorno = '[[[1756.1, 413.0], [2417.6, 413.0], [2417.6, 779.7], [1756.1, 779.7]], [[2149.0, 819.4], [2417.6, 819.4], [2417.6, 990.0], [2149.0, 990.0]]]'::jsonb
where nombre in ('VERDURAS');

-- Revisar manualmente: sectores sin contorno (esperado: COSTURA viejo rango
-- V-121..130 no aplica -- ya esta fusionado en COSTURA arriba -- MALETA, y
-- APUESTAS/LIBRES del tramo viejo S-978..986 si siguen sin geometria real).
select id, nombre, rubro, orden
from public.sectores
where contorno = '[]'::jsonb
order by orden, nombre;
