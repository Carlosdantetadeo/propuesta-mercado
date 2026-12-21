# Constitución — App Mercado Mayorista Naranjal (PROMMASA)

Principios que toda especificación, plan y cambio de esta app debe respetar. Se derivan
de decisiones ya tomadas por la dueña del producto (dic-2026) y del código existente.

**Versión**: 1.0.0 · **Ratificada**: 2026-12-21 · **Última enmienda**: 2026-12-21

---

## I. Una sola fuente de verdad

- La **matriz de socios y compradores vive en Supabase**. El Excel ya no se edita: solo se
  exporta (reportes CSV).
- El **inventario de puestos de la app** (`public.puestos`) manda sobre cualquier otra lista
  de puestos.
- Los documentos (contrato, Anexo I, constancias, reglamento) **nunca se corrigen en Word**:
  se corrige el dato en la matriz y se vuelve a generar.

## II. Calcular, no escribir a mano

- Lo que se puede derivar se calcula: coeficiente de participación (por área del puesto),
  cuota (fórmula del simulador: francés, TEA, desgravamen, portes), fecha del 2.º pago
  (cita de firma + 3 meses, día en hora de Lima), totales y saldos.
- Los parámetros del cálculo son editables solo por el superadministrador.

## III. Un documento no sale incompleto

- Si falta un dato para un documento (DNI, dirección, cónyuge de casados, precios, cuotas…),
  ese documento queda **bloqueado** y se dice exactamente qué falta.
- Toda plantilla se llena sin dejar `{campos}` vacíos (lo verifican las pruebas).

## IV. Rastro de todo (nada se borra en silencio)

- Pagos y escaneos **no se editan ni se borran**: se **anulan con motivo**.
- Eliminar un socio exige doble confirmación y guarda una copia (snapshot).
- Cambios en matriz, firmas y puestos quedan en tablas de auditoría (actor, antes, después).
- Cada emisión de documento queda registrada (`documentos_emitidos`).

## V. Mínimo privilegio y privacidad

- **Superadministrador** (uno solo, con **2FA obligatorio**): único que modifica la matriz,
  parámetros, pagos y plantillas.
- **Comerciales/asesores**: imprimen documentos, agendan citas, marcan firmas; ven DNI y
  teléfono **enmascarados** en pantalla (el PDF sale completo).
- Datos de compradores en puestos (`ocupante`): solo administrador.
- Toda escritura sensible pasa por funciones `security definer` que verifican el rol; RLS
  en todas las tablas. Nunca una clave `service_role` en el navegador.
- El repositorio es **público**: datos personales, Excel, Word con datos y plantillas viven
  fuera de git (`supabase/privado/`, raíz ignorada).

## VI. Concurrencia segura

- Ediciones con **control de versión** (columna `version` / `actualizado_en`): si otro
  cambió el registro, se rechaza y se recargan los datos; nunca se pisa en silencio.

## VII. Agilidad operativa

- Reducir pasos para el equipo: acciones de un clic (marcar firmado), impresión en bloque,
  escaneo opcional. Ninguna regla de agilidad puede romper los principios III, IV y V.

## VIII. Idioma y usuarios

- Interfaz, mensajes y documentos en **español (Perú)**; montos en dólares; fechas
  `dd/mm/aaaa`; zona horaria America/Lima.
- Mensajes de error dicen qué hacer, no códigos técnicos.

## IX. Calidad

- Pruebas: unitarias (`npm run test:unit`), base de datos con PGlite (`npm run test:db`),
  e2e Playwright (`npm run test:e2e`), tipos (`npm run typecheck`).
- Las migraciones son aditivas y fechadas (`supabase/migrations/AAAAMMDDNNNN_*.sql`); se
  aplican manualmente en el SQL Editor de Supabase **antes** del deploy que las necesita.

## Gobierno

- Esta constitución prevalece sobre preferencias de implementación. Una excepción se
  documenta en el `plan.md` de la funcionalidad, en "Constitution Check", con su motivo.
- Enmiendas: cambiar versión (MAJOR si se elimina o invierte un principio, MINOR si se
  agrega, PATCH si se aclara) y la fecha.
