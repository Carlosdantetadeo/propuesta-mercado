# Especificación: Documentos

**Carpeta**: `specs/004-documentos` · **Estado**: Implementado (18–21 dic 2026) · **Ruta**: `/gestion/documentos`

## Resumen

Genera, a partir de la matriz (003), los documentos de cada persona listos para imprimir o
guardar como PDF: **contrato de compraventa de bien futuro** (con Anexo I y cronograma),
**Anexo I suelto**, **constancia de separación** y **reglamento interno**. Además imprime en
bloque la **constancia de accionista** de los socios A, B y C.

## Escenarios de usuario y pruebas

### Historia 1 — Imprimir los documentos de una persona (P1)
1. **Dado** un comercial o el superadmin, **cuando** busca a la persona (DNI enmascarado en
   pantalla) y la elige, **entonces** ve qué documentos puede generar y qué falta para los bloqueados.
2. **Dado** que elige la fecha de firma y **un director** (socios N° 2 a 8), **cuando** pulsa
   "Ver e imprimir", **entonces** cada documento sale en su pestaña, paginado como Word, con el
   PDF completo (DNI sin enmascarar).
3. **Dado** dos titulares, **entonces** el Anexo I y todas las firmas los nombran a los dos con
   sus DNI; el reglamento se redacta en plural.
4. **Dado** el superadmin, **entonces** también puede descargar el Word editable.

### Historia 2 — Constancias de accionista en bloque (P1)
1. **Dado** el botón "Constancias en bloque", **cuando** filtra por tipo (A/B/C), busca y marca
   una, varias o todas, **entonces** sale una hoja A4 por socio en una sola impresión.
2. **Dado** la fecha (por defecto 22/12/2026, editable) o "dejar el día en blanco",
   **entonces** el texto dice "Suscrito en Independencia, a los N días…".
3. **Dado** dos titulares, **entonces** la constancia los nombra a los dos ("como accionistas") con tres firmas.
4. El número grande de la hoja es el N° de orden.

### Historia 3 — Plantillas (P2)
1. **Dado** el superadmin, **cuando** sube una plantilla Word en "Plantillas", **entonces**
   reemplaza la anterior en el bucket privado `plantillas`.

### Casos borde
- Falta un dato → el documento se muestra bloqueado con la lista de faltantes.
- Plantilla no subida → mensaje "el superadministrador debe subirla en Plantillas".
- Migración de BD no aplicada → mensaje que nombra la migración que falta.
- Compradores: no tienen constancia de accionista ni pueden ser director.

## Requisitos

- **FR-001**: Cada consulta de datos y cada emisión quedan en `documentos_emitidos` (quién, qué, formato, fecha, director).
- **FR-002**: Comerciales ven DNI/teléfono enmascarados en la búsqueda; el documento sale completo.
- **FR-003**: Ningún documento sale con un `{campo}` sin llenar.
- **FR-004**: Un documento con datos faltantes no se puede generar.
- **FR-005**: Paginación igual a Word (constancia 3 hojas; contrato 18 con firmas en 8, 15 y 18; reglamento 63).
- **FR-006**: Word editable solo para superadmin.
- **FR-007**: Constancias de accionista solo para socios A, B, C; máximo 500 por bloque.

## Entidades clave

Plantilla (Word con `{campos}`), Emisión (`documentos_emitidos`), Director firmante (socio N° 2–8).

## Criterios de éxito

- **SC-001**: Con la matriz completa, una persona tiene sus 4 documentos en menos de 1 minuto sin escribir nada.
- **SC-002**: Ningún documento con datos de otra persona (se generan solo desde la matriz).

## Riesgos y brechas

- Plantillas fuera de git: si se regeneran (`scripts/crear-plantillas.py`) hay que volver a
  subirlas a mano; no hay versión de plantilla registrada en cada emisión.
- Paginación "como Word" depende de marcas calculadas con Word instalado (`scripts/saltos-word.py`).
- El texto de la constancia de accionista está fijo en el código (plazo "trimestre del año 2027").
- El trato (señor/señora) se deduce del estado civil.
