-- Corrige el typo de rubro "JOLLERIA" -> "JOYERIA". Solo renombra el sector
-- (columnas nombre y rubro); no toca puestos, precios, estados ni ocupantes.
-- Revisar antes de correr. No se aplica desde esta máquina (sin credenciales de producción).
update public.sectores set nombre='JOYERIA', rubro='JOYERIA' where nombre='JOLLERIA';
