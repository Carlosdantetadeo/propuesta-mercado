-- Asigna un color por "familia" de rubro a cada sector, para la nueva capa
-- visual de zonas del mapa (fondo tenue detrás de los puestos; el color de
-- estado -- disponible/vendido/separado -- sigue siendo el del puesto mismo).
--
-- Todos los sectores nacieron con color='#64748b' (gris placeholder, ver
-- 20261021_inventario_mercado.sql) y nunca se tocó desde entonces. Esta
-- migración solo actualiza la columna `color`; no toca nombre, rubro, orden
-- ni ningún puesto.
--
-- Paleta: 8 colores categóricos validados (skill de dataviz del repo,
-- contraste y separación para daltonismo verificados con
-- scripts/validate_palette.js). El color es un apoyo visual secundario --
-- cada sector sigue identificado por su nombre (etiqueta siempre visible o
-- a un clic/búsqueda de distancia), así que un color repetido entre dos
-- familias nunca es la única forma de distinguirlas.
--
-- Por cada candidato de nombre se intentan las variantes de ortografía
-- vistas en el historial de este repo (coma/sin coma, singular/plural,
-- con/sin tilde, abreviado) porque esta máquina no tiene credenciales para
-- leer la tabla real antes de escribir este archivo. Al final hay una
-- consulta que lista cualquier sector que haya quedado en el gris original:
-- revísala después de correr el UPDATE y avisa si algo quedó afuera.
--
-- Revisar antes de correr. No se aplica desde esta máquina (sin credenciales
-- de producción).

update public.sectores set color = v.hex
from (values
  -- Carnes, pescado y lácteos (rojo)
  ('CARNE','#e34948'),
  ('POLLO','#e34948'),
  ('PESCADO','#e34948'),
  ('LECHE, HUEVOS QUESOS Y EMBUTIDOS','#e34948'),
  ('LECHE, HUEVOS QUESOS Y','#e34948'),
  ('EMBUTIDOS','#e34948'),

  -- Verduras, frutas y tubérculos (verde)
  ('VERDURAS','#008300'),
  ('FRUTAS','#008300'),
  ('CEBOLLA','#008300'),
  ('CEBOLLA Y AJOS','#008300'),
  ('TOMATES','#008300'),
  ('LIMONES','#008300'),
  ('ZAPALLOS','#008300'),
  ('ZAPALLO','#008300'),
  ('CHOCLO','#008300'),
  ('CHOCLOS','#008300'),
  ('GRANOS VERDES','#008300'),
  ('AJI AMARILLO-ROCOTO-KION','#008300'),
  ('PAPA Y TUBERCULOS','#008300'),
  ('PAPAS Y TUBERCULOS','#008300'),
  ('YUCA / OLLUCO','#008300'),
  ('YUCA','#008300'),
  ('OLLUCO','#008300'),
  ('FLORES','#008300'),

  -- Comida preparada y bebidas (amarillo)
  ('PATIO DE COMIDAS','#eda100'),
  ('CHIFA','#eda100'),
  ('JUGUERIA','#eda100'),
  ('LICORERIA','#eda100'),
  ('TIENDA DE CONVENIENCIA','#eda100'),

  -- Ropa, bazar y regalos (magenta)
  ('ROPA','#e87ba4'),
  ('CALZADO','#e87ba4'),
  ('BAZAR','#e87ba4'),
  ('JUGUETERIA','#e87ba4'),
  ('COSTURA','#e87ba4'),
  ('JOLLERIA Y REGALOS','#e87ba4'),
  ('JOYERIA','#e87ba4'),
  ('JOLLERIA','#e87ba4'),
  ('REGALO','#e87ba4'),
  ('MALETA','#e87ba4'),
  ('PAPELERIA','#e87ba4'),
  ('LIBRERIA','#e87ba4'),

  -- Salud y cuidado personal (aqua)
  ('FARMACIA','#1baf7a'),
  ('COSMETICO','#1baf7a'),
  ('COSMETICOS','#1baf7a'),
  ('CUIDADO PERSONAL','#1baf7a'),
  ('PELUQUERIA','#1baf7a'),

  -- Abarrotes y secos (naranja)
  ('ABARROTES','#eb6834'),
  ('FRUTOS SECOS','#eb6834'),
  ('P. NATURALES','#eb6834'),
  ('PROD. NATURALES','#eb6834'),
  ('PRODUCTOS NATURALES','#eb6834'),
  ('P. SIERRA Y MENESTRA','#eb6834'),
  ('PRODUCTOS DE LA SIERRA','#eb6834'),
  ('PRODUCTOS DE LA SIERRA Y MENESTRAS','#eb6834'),
  ('ESPECERIA / MOLIDOS','#eb6834'),
  ('ESPECIERIAS','#eb6834'),
  ('GOLOSINAS','#eb6834'),

  -- Limpieza, ferretería y mascotas (violeta)
  ('PLASTICOS Y LIMPIEZA','#4a3aa7'),
  ('PLASTICOS Y PRODUCTOS DE LIMPIEZA','#4a3aa7'),
  ('FERRETERIA','#4a3aa7'),
  ('ARTICULOS PARA MASCOTAS','#4a3aa7'),
  ('MASCOTAS','#4a3aa7'),
  ('PARA ANIMALES','#4a3aa7'),

  -- Tecnología, servicios y varios (azul)
  ('TELEFONIA','#2a78d6'),
  ('T. TECNOLOGIA','#2a78d6'),
  ('TECNOLOGÍA','#2a78d6'),
  ('TECNOLOGIA','#2a78d6'),
  ('SERVICIO TECNICO','#2a78d6'),
  ('SERVICIO TÉCNICO','#2a78d6'),
  ('SERV. TECNICO','#2a78d6'),
  ('BANCOS O CAJAS','#2a78d6'),
  ('APUESTAS','#2a78d6'),
  ('LIBRES','#2a78d6')
) as v(nombre, hex)
where public.sectores.nombre = v.nombre;

-- Revisar manualmente: sectores que quedaron en el gris original porque
-- ningún candidato de arriba coincidió con su nombre real en la tabla.
select id, nombre, rubro, orden
from public.sectores
where color = '#64748b'
order by orden, nombre;
