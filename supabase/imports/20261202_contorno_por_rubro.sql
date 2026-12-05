-- Puebla el contorno (poligono[s]) de cada sector a partir de la geometria
-- regenerada desde MARKETING Y VENTAS.pdf (plano-geometria-v2, 2026-12-02).
-- Un sector puede tener varios poligonos disjuntos (ej. VERDURAS aparece en
-- mas de un bloque fisico); cada poligono es la caja de los puestos de ese
-- bloque con 6 unidades de margen, en el mismo espacio de coordenadas del
-- viewBox del mapa (3370x1871).
--
-- Puestos sin posicion en el PDF nuevo (20 codigos, ver 20261201 README) o con
-- numeracion en disputa entre el plano nuevo y esta base (COSTURA V-121..130,
-- y el tramo de servicios BANCOS O CAJAS/TELEFONIA/FARMACIA/TIENDA DE
-- CONVENIENCIA/APUESTAS/LIBRES -- ver nota en docs/mercado/README.md) se
-- excluyeron del calculo: por eso COSTURA, APUESTAS, LIBRES y TIENDA DE
-- CONVENIENCIA no reciben contorno en esta pasada (quedan en '[]', sin wash).
--
-- Revisar antes de correr. No se aplica desde esta maquina (sin credenciales
-- de produccion).

update public.sectores set contorno = '[[[1463.7, 1029.7], [1830.3, 1029.7], [1830.3, 1396.4], [1463.7, 1396.4]]]'::jsonb
where nombre in ('ABARROTES');

update public.sectores set contorno = '[[[1854.2, 608.8], [1926.7, 608.8], [1926.7, 779.3], [1854.2, 779.3]]]'::jsonb
where nombre in ('AJI AMARILLO-ROCOTO-KION');

update public.sectores set contorno = '[[[582.9, 1411.8], [783.7, 1411.8], [783.7, 1451.6], [582.9, 1451.6]]]'::jsonb
where nombre in ('ARTICULOS PARA MASCOTAS','MASCOTAS','PARA ANIMALES');

update public.sectores set contorno = '[[[582.8, 349.3], [1028.8, 349.3], [1028.8, 389.3], [582.8, 389.3]], [[1138.3, 349.9], [1192.0, 349.9], [1192.0, 389.6], [1138.3, 389.6]]]'::jsonb
where nombre in ('BANCOS O CAJAS');

update public.sectores set contorno = '[[[777.4, 1029.9], [849.9, 1029.9], [849.9, 1200.5], [777.4, 1200.5]]]'::jsonb
where nombre in ('BAZAR');

update public.sectores set contorno = '[[[679.3, 1029.9], [751.8, 1029.9], [751.8, 1200.5], [679.3, 1200.5]]]'::jsonb
where nombre in ('CALZADO');

update public.sectores set contorno = '[[[287.3, 413.0], [555.8, 413.0], [555.8, 780.0], [287.3, 780.0]]]'::jsonb
where nombre in ('CARNE');

update public.sectores set contorno = '[[[973.3, 609.3], [1143.9, 609.3], [1143.9, 779.9], [973.3, 779.9]]]'::jsonb
where nombre in ('CEBOLLA','CEBOLLA Y AJOS');

update public.sectores set contorno = '[[[1560.7, 819.4], [1633.1, 819.4], [1633.1, 989.9], [1560.7, 989.9]]]'::jsonb
where nombre in ('CHIFA');

update public.sectores set contorno = '[[[1854.8, 819.4], [1927.3, 819.4], [1927.3, 989.9], [1854.8, 989.9]]]'::jsonb
where nombre in ('CHOCLO','CHOCLOS');

update public.sectores set contorno = '[[[1373.6, 1411.5], [1523.5, 1411.5], [1523.5, 1451.4], [1373.6, 1451.4]]]'::jsonb
where nombre in ('COSMETICO','COSMETICOS');

update public.sectores set contorno = '[[[1182.6, 1411.5], [1378.2, 1411.5], [1378.2, 1451.4], [1182.6, 1451.4]]]'::jsonb
where nombre in ('CUIDADO PERSONAL');

update public.sectores set contorno = '[[[1365.6, 1225.8], [1438.1, 1225.8], [1438.1, 1396.4], [1365.6, 1396.4]]]'::jsonb
where nombre in ('ESPECERIA / MOLIDOS','ESPECIERIAS');

update public.sectores set contorno = '[[[1678.1, 348.7], [2073.8, 348.7], [2073.8, 388.8], [1678.1, 388.8]]]'::jsonb
where nombre in ('FARMACIA');

update public.sectores set contorno = '[[[775.5, 1225.3], [913.3, 1225.3], [913.3, 1395.8], [775.5, 1395.8]]]'::jsonb
where nombre in ('FERRETERIA');

update public.sectores set contorno = '[[[776.7, 819.6], [849.2, 819.6], [849.2, 990.1], [776.7, 990.1]]]'::jsonb
where nombre in ('FLORES');

update public.sectores set contorno = '[[[1855.0, 1029.6], [2124.5, 1029.6], [2124.5, 1396.4], [1855.0, 1396.4]]]'::jsonb
where nombre in ('FRUTAS');

update public.sectores set contorno = '[[[1462.6, 1029.6], [1634.2, 1029.6], [1634.2, 1200.3], [1462.6, 1200.3]]]'::jsonb
where nombre in ('FRUTOS SECOS');

update public.sectores set contorno = '[[[1267.5, 1225.8], [1340.0, 1225.8], [1340.0, 1396.4], [1267.5, 1396.4]]]'::jsonb
where nombre in ('GOLOSINAS');

update public.sectores set contorno = '[[[1658.7, 815.7], [1829.2, 815.7], [1829.2, 989.9], [1658.7, 989.9]]]'::jsonb
where nombre in ('GRANOS VERDES');

update public.sectores set contorno = '[[[579.3, 1225.3], [651.8, 1225.3], [651.8, 1395.9], [579.3, 1395.9]]]'::jsonb
where nombre in ('JOLLERIA Y REGALOS','JOYERIA','JOLLERIA');

update public.sectores set contorno = '[[[875.5, 1029.9], [1046.0, 1029.9], [1046.0, 1200.5], [875.5, 1200.5]]]'::jsonb
where nombre in ('JUGUERIA');

update public.sectores set contorno = '[[[906.2, 1225.3], [1044.1, 1225.3], [1044.1, 1395.9], [906.2, 1395.9]]]'::jsonb
where nombre in ('JUGUETERIA');

update public.sectores set contorno = '[[[581.1, 609.3], [947.8, 609.3], [947.8, 779.9], [581.1, 779.9]]]'::jsonb
where nombre in ('LECHE, HUEVOS QUESOS Y EMBUTIDOS','LECHE, HUEVOS QUESOS Y');

update public.sectores set contorno = '[[[1531.1, 1411.9], [1682.9, 1411.9], [1682.9, 1452.3], [1531.1, 1452.3]]]'::jsonb
where nombre in ('LIBRERIA');

update public.sectores set contorno = '[[[1825.3, 1411.9], [2026.1, 1411.9], [2026.1, 1451.7], [1825.3, 1451.7]]]'::jsonb
where nombre in ('LICORERIA');

update public.sectores set contorno = '[[[1461.9, 413.2], [1536.4, 413.2], [1536.4, 779.3], [1461.9, 779.3]]]'::jsonb
where nombre in ('LIMONES');

update public.sectores set contorno = '[[[677.4, 1225.3], [749.9, 1225.3], [749.9, 1395.8], [677.4, 1395.8]]]'::jsonb
where nombre in ('MALETA');

update public.sectores set contorno = '[[[1069.7, 1029.9], [1144.1, 1029.9], [1144.1, 1395.9], [1069.7, 1395.9]]]'::jsonb
where nombre in ('P. NATURALES','PRODUCTOS NATURALES','PROD. NATURALES');

update public.sectores set contorno = '[[[1169.5, 1029.6], [1437.0, 1029.6], [1437.0, 1200.3], [1169.5, 1200.3]]]'::jsonb
where nombre in ('P. SIERRA Y MENESTRA','PRODUCTOS DE LA SIERRA','PRODUCTOS DE LA SIERRA Y MENESTRAS');

update public.sectores set contorno = '[[[1168.4, 609.2], [1240.9, 609.2], [1240.9, 779.7], [1168.4, 779.7]], [[1363.9, 413.4], [1438.3, 413.4], [1438.3, 648.6], [1363.9, 648.6]]]'::jsonb
where nombre in ('PAPA Y TUBERCULOS');

update public.sectores set contorno = '[[[1265.8, 608.8], [1436.3, 608.8], [1436.3, 779.3], [1265.8, 779.3]]]'::jsonb
where nombre in ('PAPAS Y TUBERCULOS');

update public.sectores set contorno = '[[[2021.5, 1412.0], [2075.2, 1412.0], [2075.2, 1451.7], [2021.5, 1451.7]], [[293.7, 348.1], [441.7, 348.1], [441.7, 389.1], [293.7, 389.1]]]'::jsonb
where nombre in ('PAPELERIA');

update public.sectores set contorno = '[[[870.1, 813.4], [1439.9, 813.4], [1439.9, 987.1], [870.1, 987.1]], [[969.9, 819.4], [1435.8, 819.4], [1435.8, 860.3], [969.9, 860.3]], [[1496.1, 815.7], [1537.2, 815.7], [1537.2, 983.1], [1496.1, 983.1]]]'::jsonb
where nombre in ('PATIO DE COMIDAS');

update public.sectores set contorno = '[[[779.0, 1411.8], [1028.8, 1411.8], [1028.8, 1451.7], [779.0, 1451.7]], [[1135.3, 1411.5], [1175.1, 1411.5], [1175.1, 1451.3], [1135.3, 1451.3]]]'::jsonb
where nombre in ('PELUQUERIA');

update public.sectores set contorno = '[[[284.3, 609.3], [454.9, 609.3], [454.9, 779.9], [284.3, 779.9]]]'::jsonb
where nombre in ('PESCADO');

update public.sectores set contorno = '[[[283.2, 818.7], [653.8, 818.7], [653.8, 1200.5], [283.2, 1200.5]]]'::jsonb
where nombre in ('PLASTICOS Y LIMPIEZA','PLASTICOS Y PRODUCTOS DE LIMPIEZA');

update public.sectores set contorno = '[[[580.0, 413.0], [1142.8, 413.0], [1142.8, 583.6], [580.0, 583.6]]]'::jsonb
where nombre in ('POLLO');

update public.sectores set contorno = '[[[289.8, 1028.7], [556.8, 1028.7], [556.8, 1200.3], [289.8, 1200.3]]]'::jsonb
where nombre in ('ROPA');

update public.sectores set contorno = '[[[1678.3, 1411.9], [1830.0, 1411.9], [1830.0, 1451.7], [1678.3, 1451.7]]]'::jsonb
where nombre in ('SERVICIO TECNICO','SERVICIO TÉCNICO','SERV. TECNICO');

update public.sectores set contorno = '[[[437.0, 348.1], [588.4, 348.1], [588.4, 387.9], [437.0, 387.9]]]'::jsonb
where nombre in ('T. TECNOLOGIA','TECNOLOGÍA','TECNOLOGIA');

update public.sectores set contorno = '[[[1187.3, 348.9], [1682.7, 348.9], [1682.7, 389.7], [1187.3, 389.7]]]'::jsonb
where nombre in ('TELEFONIA');

update public.sectores set contorno = '[[[2180.6, 349.0], [2430.4, 349.0], [2430.4, 389.0], [2180.6, 389.0]]]'::jsonb
where nombre in ('TIENDA DE CONVENIENCIA');

update public.sectores set contorno = '[[[1658.0, 413.4], [1732.5, 413.4], [1732.5, 779.3], [1658.0, 779.3]]]'::jsonb
where nombre in ('TOMATES');

update public.sectores set contorno = '[[[1756.1, 413.0], [2417.6, 413.0], [2417.6, 779.7], [1756.1, 779.7]], [[2051.0, 819.4], [2417.6, 819.4], [2417.6, 990.0], [2051.0, 990.0]]]'::jsonb
where nombre in ('VERDURAS');

update public.sectores set contorno = '[[[1267.7, 413.4], [1340.2, 413.4], [1340.2, 583.9], [1267.7, 583.9]]]'::jsonb
where nombre in ('YUCA / OLLUCO');

update public.sectores set contorno = '[[[1560.0, 413.4], [1634.4, 413.4], [1634.4, 779.3], [1560.0, 779.3]]]'::jsonb
where nombre in ('ZAPALLOS','ZAPALLO');

-- Revisar manualmente: sectores que quedaron sin contorno (deberian ser, como
-- maximo, los 4 anotados arriba mas cualquier nombre que no haya hecho match).
select id, nombre, rubro, orden
from public.sectores
where contorno = '[]'::jsonb
order by orden, nombre;