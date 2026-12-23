// Comparativo de dos cortes de la tabla de mercado, en HTML listo para imprimir o guardar en PDF.
// Mismas secciones que "Cambios_Tabla_Mercado_21-12_vs_22-12.pdf". Los textos salen de reglas fijas.
import { norm, type Comparativo, type Mov } from './mercado';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const n = (x: number) => x.toLocaleString('en-US');
const varia = (d: number) => (d > 0 ? `+${d}` : String(d));
const total = (k: number, que = 'puestos') => `<p class="tot">Total: ${k} ${k === 1 ? que.replace(/s$/, '') : que}</p>`;
const lista = (l: string[]) => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);

/** Orden del informe: por letra del puesto y luego por numero (A-..., C-..., S-..., V-...). */
const pre = (c: string) => c.split('-')[0];
const num = (c: string) => Number(c.split('-')[1]) || 0;
const orden = <T extends { codigo: string }>(l: T[]) => [...l].sort((a, b) => pre(a.codigo).localeCompare(pre(b.codigo)) || num(a.codigo) - num(b.codigo));
/** 'V-121 a V-130 y S-978 a S-986': codigos seguidos de la misma letra se escriben como rango. */
export function rangos(cods: string[]): string {
  const g: string[][] = [];
  for (const c of cods) {
    const u = g[g.length - 1], ult = u?.[u.length - 1];
    if (ult && pre(ult) === pre(c) && num(c) === num(ult) + 1) u.push(c); else g.push([c]);
  }
  return lista(g.map(x => (x.length > 2 ? `${x[0]} a ${x[x.length - 1]}` : x.join(', '))));
}

function tabla(cls: string, cab: string[], filas: string[][]) {
  return `<table class="cmp ${cls}"><thead><tr>${cab.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>` +
    filas.map(f => `<tr>${f.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
}

/** Agrupa puestos por titular: 'ALICIA (A-232, A-276), JHONNY (A-278)'. Los que mas puestos tienen, primero. */
function porTitular(movs: Mov[]) {
  const g = new Map<string, { titular: string; cods: string[] }>();
  for (const m of movs) {
    const k = norm(m.titular) || '(sin titular)';
    const x = g.get(k) ?? { titular: m.titular || '(sin titular)', cods: [] };
    x.cods.push(m.codigo); g.set(k, x);
  }
  return [...g.values()].sort((a, b) => b.cods.length - a.cods.length).map(x => `${x.titular} (${x.cods.join(', ')})`);
}

export function informeHTML(c: Comparativo, corteA: string, corteB: string, fechaHoy: string): string {
  const A = c.antes, B = c.despues;
  const filasResumen: string[][] = [
    ['OCUPADOS (vendidos)', n(A.vendidos), n(B.vendidos), varia(B.vendidos - A.vendidos)],
    ['DISPONIBLES', n(A.disponibles), n(B.disponibles), varia(B.disponibles - A.disponibles)],
    ['BLOQUEADOS', n(A.bloqueados), n(B.bloqueados), varia(B.bloqueados - A.bloqueados)],
    ...(A.separados || B.separados ? [['SEPARADOS', n(A.separados), n(B.separados), varia(B.separados - A.separados)]] : []),
    ['Total puestos vigentes', String(A.total), String(B.total), varia(B.total - A.total)],
    ['ELIMINADOS (dados de baja)', n(A.eliminados), n(B.eliminados), varia(B.eliminados - A.eliminados)],
  ];

  // ---- pasan a ocupado
  const reub = new Map(c.reubicados.map(r => [norm(r.titular), r]));
  const tomas = new Map<string, { titular: string; cods: string[] }>();
  for (const m of c.a_ocupado) {
    const k = norm(m.titular); const x = tomas.get(k) ?? { titular: m.titular || '(sin titular)', cods: [] };
    x.cods.push(m.codigo); tomas.set(k, x);
  }
  const textoOcupado = [...tomas].map(([k, x]) => {
    const r = reub.get(k);
    const antes = r ? [...new Set(c.a_disponible.filter(d => r.libera.includes(d.codigo) && norm(d.titular) !== k).map(d => d.titular))] : [];
    return `${esc(x.titular)} toma ${esc(lista(x.cods))}${r ? ` y libera ${esc(lista(r.libera))}` : ''}${antes.length ? ` (figuraba como ${esc(lista(antes))})` : ''}.`;
  }).join(' ');

  // ---- cambio de titular: el mismo cambio en varios puestos se escribe una vez ('A-826 a A-830 (X a Y)')
  const agrupar = (l: typeof c.titular) => {
    const g = new Map<string, { cods: string[]; antes: string; despues: string }>();
    for (const t of l) { const k = norm(t.antes) + '|' + norm(t.despues); const x = g.get(k) ?? { cods: [], antes: t.antes, despues: t.despues }; x.cods.push(t.codigo); g.set(k, x); }
    return [...g.values()].map(x => `${rangos(x.cods)} (${x.antes} a ${x.despues})`);
  };
  const corr = c.titular.filter(t => t.correccion), pers = c.titular.filter(t => !t.correccion);
  const textoTitular = !c.titular.length ? '' :
    [corr.length ? `${corr.length === c.titular.length ? `Los ${corr.length} cambios son` : `${corr.length} son`} de escritura del nombre, no de persona: ${esc(lista(agrupar(corr)))}.` : '',
     pers.length ? `${pers.length === c.titular.length ? `Los ${pers.length} cambios son` : `${pers.length} son`} de persona (otro titular): ${esc(lista(pers.map(t => t.codigo)))}.` : ''].filter(Boolean).join(' ');

  const sec = (titulo: string, cuerpo: string) => `<section class="cmp-sec"><h3>${titulo}</h3>${cuerpo}</section>`;
  const vacio = (txt: string) => `<p class="tot">Total: 0 puestos</p><p class="nota">${txt}</p>`;

  return `<article class="informe">
  <p class="fecha">${esc(fechaHoy)}</p>
  <h1>Comparativo Tabla de Mercado — ${esc(corteA)} vs ${esc(corteB)}</h1>
  <p class="sub">PROMMASA / Mercado Mayorista Naranjal — ${n(B.total)} puestos vigentes (${n(B.total + B.eliminados)} registros menos ${n(B.eliminados)} eliminados)</p>
  ${sec('Resumen general', tabla('resumen', ['Estado', `Corte ${corteA}`, `Corte ${corteB}`, 'Variacion'], filasResumen))}
  ${sec('Puestos que pasan a OCUPADO', c.a_ocupado.length
    ? tabla('rojo', ['Puesto', 'Rubro', 'Titular'], orden(c.a_ocupado).map(m => [m.codigo, m.rubro, m.titular || '(sin titular)'])) + total(c.a_ocupado.length) + `<p class="nota">${textoOcupado}</p>`
    : vacio('Ningún puesto pasó a ocupado.'))}
  ${sec('Puestos que pasan a DISPONIBLE', c.a_disponible.length
    ? tabla('verde', ['Puesto', 'Rubro', 'Titular anterior'], orden(c.a_disponible).map(m => [m.codigo, m.rubro, m.titular || '(sin titular)'])) + total(c.a_disponible.length) +
      `<p class="nota">Liberan: ${esc(lista(porTitular(c.a_disponible)))}.${c.reubicados.length ? ` Varios titulares liberan unos puestos y toman otros en el mismo corte (${esc(lista(c.reubicados.map(r => r.titular)))}): parecen cambios de ubicacion; es una deduccion de los datos.` : ''}</p>`
    : vacio('Ningún puesto pasó a disponible.'))}
  ${sec('Puestos que siguieron OCUPADOS pero cambiaron de titular', c.titular.length
    ? (pers.length
      ? tabla('gris', ['Puesto', 'Rubro', `Titular ${corteA}`, `Titular ${corteB}`, 'Tipo'], c.titular.map(t => [t.codigo, t.rubro, t.antes, t.despues, t.correccion ? 'Corrección de nombre' : 'Cambio de persona']))
      : tabla('gris', ['Puesto', 'Rubro', `Titular ${corteA}`, `Titular ${corteB}`], c.titular.map(t => [t.codigo, t.rubro, t.antes, t.despues]))) + total(c.titular.length) +
      `<p class="nota">${textoTitular}${c.vendidos_sin_titular.length ? ` ${esc(lista(c.vendidos_sin_titular))} ${c.vendidos_sin_titular.length === 1 ? 'sigue' : 'siguen'} VENDIDO sin titular.` : ''}</p>`
    : vacio(`Ningún puesto vendido cambió de titular.${c.vendidos_sin_titular.length ? ` ${esc(lista(c.vendidos_sin_titular))} ${c.vendidos_sin_titular.length === 1 ? 'sigue' : 'siguen'} VENDIDO sin titular.` : ''}`))}
  ${sec('Puestos BLOQUEADOS', (c.bloqueados.length
    ? tabla('gris', ['Puesto', 'Rubro'], c.bloqueados.map(m => [m.codigo, m.rubro])) + total(c.bloqueados.length, 'puestos nuevos')
    : `<p class="tot">Total: 0 puestos nuevos</p><p class="nota">Los ${n(B.bloqueados)} puestos${c.cod_bloqueados.length ? ` (${esc(rangos(c.cod_bloqueados))})` : ''} siguen BLOQUEADOS, sin cambios.</p>`) +
    (c.desbloqueados.length ? `<p class="nota">Desbloqueados: ${esc(lista(c.desbloqueados.map(m => m.codigo)))}.</p>` : ''))}
  ${c.separados.length ? sec('Puestos SEPARADOS', tabla('gris', ['Puesto', 'Rubro'], c.separados.map(m => [m.codigo, m.rubro])) + total(c.separados.length)) : ''}
  ${sec('Puestos marcados como ELIMINADO (dados de baja)', (c.eliminados.length
    ? tabla('gris', ['Puesto', 'Rubro', 'Titular anterior'], c.eliminados.map(m => [m.codigo, m.rubro, m.titular])) + total(c.eliminados.length)
    : `<p class="tot">Total: 0 puestos</p><p class="nota">Los ${n(B.eliminados)} puestos ya marcados como ELIMINADO en el corte del ${esc(corteA)}${c.cod_eliminados.length ? ` (${esc(rangos(c.cod_eliminados))})` : ''} se mantienen sin cambios.</p>`) +
    (c.restaurados.length ? `<p class="nota">Vuelven a estar vigentes: ${esc(lista(c.restaurados.map(m => m.codigo)))}.</p>` : ''))}
  ${sec('Cambios de rubro (mismo puesto, mismo titular/estado)', c.datos.length
    ? tabla('gris', ['Puesto', 'Dato', `Corte ${corteA}`, `Corte ${corteB}`], c.datos.map(d => [d.codigo, d.campo === 'm2' ? 'm2' : d.campo === 'precio' ? 'Precio' : 'Rubro', d.antes, d.despues])) + total(new Set(c.datos.map(d => d.codigo)).size)
    : vacio('No hay cambios de rubro, de precio ni de m2 entre los dos cortes.'))}
  ${c.nuevos.length || c.faltan.length ? sec('Puestos que aparecen o desaparecen de la tabla',
    (c.nuevos.length ? `<p class="nota">Nuevos en ${esc(corteB)}: ${esc(lista(c.nuevos.map(m => m.codigo)))}.</p>` : '') +
    (c.faltan.length ? `<p class="nota">Ya no están en ${esc(corteB)}: ${esc(lista(c.faltan.map(m => m.codigo)))}.</p>` : '')) : ''}
</article>`;
}
