// Informe de la carga en modo prueba (Fase 2). Oculta los datos personales: nombres como iniciales,
// DNI y telefonos con solo los ultimos digitos, direcciones/fechas de nacimiento/notas sin mostrar.
// Aun asi se guarda en reports/ (fuera de git).
import type { Cambio, Resultado } from './comparar';
import type { Hoja, Lectura } from './hoja';

const PERSONALES = new Set(['nombre', 'dni', 'telefono', 'direccion', 'fecha_nacimiento', 'dni_caducidad', 'observaciones',
  'cita_nota', 'conyuge_nombre', 'conyuge_dni', 'cocomprador_nombre', 'cocomprador_dni']);
const COLUMNAS_PERSONALES = /NOMBRE|DNI|TELEF|DIRECC|NACIMIENTO|CADUCIDAD|OBSERV|PENDIENTE FIRMA/;

export const iniciales = (s: string) => s.split(/\s+/).filter(Boolean).map(p => `${p[0]}.`).join(' ');
const ultimos = (s: string, n = 3) => `${'•'.repeat(Math.max(0, s.length - n))}${s.slice(-n)}`;

export function ocultar(campo: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '(vacío)';
  if (!PERSONALES.has(campo)) {
    if (Array.isArray(v)) return v.map(l => `${l.puesto_codigo} ($${Number(l.precio).toLocaleString('en-US')})`).join(', ') || '(ninguno)';
    if (typeof v === 'boolean') return v ? 'sí' : 'no';
    return String(v);
  }
  const s = String(v);
  if (/nombre/.test(campo)) return iniciales(s);
  if (/dni|telefono/.test(campo)) return ultimos(s);
  return '(dato personal)';
}

const ETIQUETA: Record<Resultado['estado'], string> = {
  NUEVA: 'Nuevas', MODIFICADA: 'Modificadas', SIN_CAMBIOS: 'Sin cambios', REVISION: 'A revisión (no se cargan)', NO_ESTA_EN_HOJA: 'En la matriz pero no en la hoja',
};
const codigo = (h: Hoja, n: number) => (h === 'COMPRADORES' ? `${n}-C` : `N° ${n}`);
const celda = (s: string) => s.replace(/\|/g, '/').replace(/\n/g, ' ');

export function informe(lecturas: Lectura[], resultados: Resultado[], opciones: { fecha: string; conBase: boolean }): string {
  const L: string[] = [];
  L.push(`# Carga desde hoja: modo prueba (${opciones.fecha})`, '');
  L.push('No se escribió nada en Supabase ni en las hojas. Datos personales ocultos.', '');
  if (!opciones.conBase) L.push('> **Sin conexión a la base:** no se comparó con la matriz; todas las fichas válidas figuran como nuevas.', '');

  for (const l of lecturas) {
    const rs = resultados.filter(r => r.hoja === l.hoja);
    L.push(`## ${l.hoja === 'SOCIOS' ? 'Socios A, B y C' : 'Compradores'}`, '');
    if (l.error) { L.push(`**Carga cancelada:** ${l.error}`, ''); continue; }
    L.push('| Situación | Fichas |', '|---|---|', `| Filas leídas | ${l.leidas} |`);
    (Object.keys(ETIQUETA) as Resultado['estado'][]).forEach(e => L.push(`| ${ETIQUETA[e]} | ${rs.filter(r => r.estado === e).length} |`));
    L.push(`| Pagos que se registrarían | ${rs.reduce((a, r) => a + r.pagos_nuevos.length, 0)} |`);
    L.push(`| Avisos (se cargan igual) | ${rs.reduce((a, r) => a + r.problemas.filter(p => !p.bloquea).length, 0)} |`, '');

    const revision = rs.filter(r => r.estado === 'REVISION');
    if (revision.length) {
      L.push('### A revisión: no se cargan', '', '| Ficha | Fila | Columna | Motivo |', '|---|---|---|---|');
      for (const r of revision) for (const p of r.problemas.filter(x => x.bloquea))
        L.push(`| ${codigo(r.hoja, r.n_orden)} | ${r.fila ?? ''} | ${p.columna} | ${celda(p.motivo)}${p.valor && !COLUMNAS_PERSONALES.test(p.columna) ? ` ("${celda(p.valor)}")` : ''} |`);
      L.push('');
    }
    const sinOrden = l.problemas.filter(p => !p.n_orden);
    if (sinOrden.length) {
      L.push('### Filas sin N° de orden válido', '');
      sinOrden.forEach(p => L.push(`- Fila ${p.fila}: ${p.motivo}`));
      L.push('');
    }

    const mods = rs.filter(r => r.estado === 'MODIFICADA' || r.estado === 'NUEVA');
    const porCampo = new Map<string, number>();
    mods.forEach(r => r.cambios.forEach(c => porCampo.set(`${c.tabla}.${c.campo}`, (porCampo.get(`${c.tabla}.${c.campo}`) ?? 0) + 1)));
    if (porCampo.size) {
      L.push('### Campos que cambiarían', '', '| Campo | Fichas |', '|---|---|');
      [...porCampo].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => L.push(`| ${k} | ${n} |`));
      L.push('', '#### Ejemplos (antes → después)', '');
      const vistos = new Map<string, number>();
      for (const r of mods) for (const c of r.cambios as Cambio[]) {
        const k = `${c.tabla}.${c.campo}`;
        if ((vistos.get(k) ?? 0) >= 3) continue;
        vistos.set(k, (vistos.get(k) ?? 0) + 1);
        L.push(`- ${codigo(r.hoja, r.n_orden)} · ${k}: ${celda(ocultar(c.campo, c.antes))} → ${celda(ocultar(c.campo, c.despues))}`);
      }
      L.push('');
    }
    const conservados = rs.filter(r => r.conservados.length);
    if (conservados.length) {
      L.push('### Se mantiene lo de la matriz (la hoja trae un dato inválido)', '');
      conservados.forEach(r => L.push(`- ${codigo(r.hoja, r.n_orden)}: ${r.conservados.join(', ')}`));
      L.push('');
    }
    const pagos = rs.filter(r => r.pagos_nuevos.length && r.estado !== 'REVISION');
    if (pagos.length) {
      L.push('### Pagos que se registrarían', '', '| Ficha | Concepto | Monto USD | Fecha | Origen |', '|---|---|---|---|---|');
      pagos.forEach(r => r.pagos_nuevos.forEach(p => L.push(`| ${codigo(r.hoja, r.n_orden)} | ${p.concepto} | ${p.monto.toLocaleString('en-US')} | ${p.fecha} | ${p.nota.replace('Carga desde hoja: ', '')} |`)));
      L.push('');
    }
    const avisos = new Map<string, string[]>();
    rs.forEach(r => r.problemas.filter(p => !p.bloquea).forEach(p => {
      const k = `${p.gravedad === 'REVISION' ? '🔎' : '⚠️'} ${p.columna}: ${p.motivo}`;
      avisos.set(k, [...(avisos.get(k) ?? []), codigo(r.hoja, r.n_orden)]);
    }));
    if (avisos.size) {
      L.push('### Avisos (la ficha se carga igual)', '', '🔎 = conviene revisar el valor en la hoja · ⚠️ = el campo queda vacío o se ajustó', '');
      [...avisos].sort().forEach(([k, fs]) => L.push(`- ${celda(k)} — ${fs.length}: ${fs.slice(0, 25).join(', ')}${fs.length > 25 ? '…' : ''}`));
      L.push('');
    }
    const fuera = rs.filter(r => r.estado === 'NO_ESTA_EN_HOJA');
    if (fuera.length) L.push('### En la matriz pero no en la hoja (no se borran)', '', fuera.map(r => codigo(r.hoja, r.n_orden)).join(', '), '');
  }
  return L.join('\n');
}
