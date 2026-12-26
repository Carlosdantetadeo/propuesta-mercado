// Graficos del agente en SVG (sin librerias): barras horizontales (se leen bien en el celular) y lineas
// con fecha real en el eje. Mismos colores que el tablero de ctadeo. Funciones puras que devuelven HTML.
import type { Grafico } from './herramientas';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const num = (n: number) => n.toLocaleString('es-PE');
export function valorCorto(v: number, unidad: 'usd' | 'n' | 'pct'): string {
  if (unidad === 'pct') return `${v}%`;
  if (unidad === 'n') return num(v);
  const a = Math.abs(v);
  if (a >= 1e6) return `$ ${(v / 1e6).toLocaleString('es-PE', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e4) return `$ ${Math.round(v / 1e3).toLocaleString('es-PE')} mil`;
  return '$ ' + Math.round(v).toLocaleString('es-PE');
}
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fCorta = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]}`;

function barras(g: Extract<Grafico, { tipo: 'barras' }>): string {
  if (!g.datos.length) return '<p class="ag-vacio">Sin datos para graficar.</p>';
  const max = Math.max(...g.datos.map(d => d.valor), 0) || 1;
  const filas = g.datos.map(d => {
    const w = Math.max(0, (100 * d.valor) / max);
    const val = valorCorto(d.valor, g.unidad);
    return `<div class="ag-barra" title="${esc(`${d.label}: ${val}${d.nota ? ` · ${d.nota}` : ''}`)}">
      <span class="ag-b-nom">${esc(d.label)}</span>
      <span class="ag-b-pista"><i style="width:${w.toFixed(1)}%;background:${esc(d.color ?? '#2563eb')}"></i></span>
      <span class="ag-b-val"><b>${esc(val)}</b>${d.nota ? `<small>${esc(d.nota)}</small>` : ''}</span>
    </div>`;
  }).join('');
  return `<figure class="ag-graf" role="img" aria-label="${esc(g.titulo)}"><figcaption>${esc(g.titulo)}</figcaption>${filas}</figure>`;
}

function lineas(g: Extract<Grafico, { tipo: 'lineas' }>): string {
  const pts = g.puntos;
  if (!pts.length) return '<p class="ag-vacio">Sin datos para graficar.</p>';
  const W = 440, H = 230, L = 38, R = 104, T = 12, B = 26;   // viewBox angosto: el texto se lee en el celular
  const ts = pts.map(p => Date.parse(p.fecha));
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const vals = pts.flatMap(p => g.series.map(s => p.valores[s.id] ?? 0));
  const vmax = Math.max(...vals, 1);
  const paso = Math.pow(10, Math.floor(Math.log10(vmax))) * (vmax / Math.pow(10, Math.floor(Math.log10(vmax))) > 5 ? 2 : 1);
  const top = Math.ceil(vmax / paso) * paso;
  const x = (t: number) => (t1 === t0 ? L + (W - L - R) / 2 : L + ((t - t0) / (t1 - t0)) * (W - L - R));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const grid = Array.from({ length: Math.round(top / paso) + 1 }, (_, i) => i * paso)
    .map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="ag-grid"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" class="ag-eje" text-anchor="end">${num(v)}</text>`).join('');
  const marcas = [pts[0], pts[Math.floor(pts.length / 2)], pts[pts.length - 1]].filter((p, i, a) => a.findIndex(q => q.fecha === p.fecha) === i)
    .map(p => `<text x="${x(Date.parse(p.fecha)).toFixed(1)}" y="${H - 8}" class="ag-eje" text-anchor="middle">${fCorta(p.fecha)}</text>`).join('');
  // etiquetas al final de cada linea, separadas para que no se encimen
  const finales = g.series.map(s => ({ s, yv: y(pts[pts.length - 1].valores[s.id] ?? 0) })).sort((a, b) => a.yv - b.yv);
  for (let i = 1; i < finales.length; i++) if (finales[i].yv - finales[i - 1].yv < 16) finales[i].yv = finales[i - 1].yv + 16;
  const series = g.series.map(s => {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(ts[i]).toFixed(1)},${y(p.valores[s.id] ?? 0).toFixed(1)}`).join('');
    const puntos = pts.map((p, i) => `<circle cx="${x(ts[i]).toFixed(1)}" cy="${y(p.valores[s.id] ?? 0).toFixed(1)}" r="4" fill="${s.color}" stroke="#fff" stroke-width="2"><title>${esc(`${s.label} · ${fCorta(p.fecha)}: ${num(p.valores[s.id] ?? 0)}`)}</title></circle>`).join('');
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${puntos}`;
  }).join('');
  const etiquetas = finales.map(({ s, yv }) => `<text x="${W - R + 8}" y="${(yv + 4).toFixed(1)}" class="ag-fin">${esc(s.label)} ${num(pts[pts.length - 1].valores[s.id] ?? 0)}</text>`).join('');
  const leyenda = `<div class="ag-leyenda">${g.series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`;
  return `<figure class="ag-graf" role="img" aria-label="${esc(g.titulo)}"><figcaption>${esc(g.titulo)}</figcaption>${leyenda}
    <svg viewBox="0 0 ${W} ${H}" class="ag-svg">${grid}${marcas}${series}${etiquetas}</svg></figure>`;
}

export const dibujar = (g: Grafico) => (g.tipo === 'barras' ? barras(g) : lineas(g));
