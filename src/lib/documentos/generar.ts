// Llena una plantilla Word con los datos del socio (docxtemplater) y la muestra
// paginada para imprimir / guardar como PDF (docx-preview).
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';

const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function llenarPlantilla(plantilla: ArrayBuffer, datos: Record<string, unknown>): Blob {
  const doc = new Docxtemplater(new PizZip(plantilla), {
    paragraphLoop: true,   // {#hay_conyuge}...{/hay_conyuge} quita los parrafos enteros
    linebreaks: true,
    nullGetter: () => '',
  });
  doc.render(datos);
  return doc.getZip().generate({ type: 'blob', mimeType: MIME_DOCX, compression: 'DEFLATE' }) as Blob;
}

/** Texto de error legible a partir de los errores de docxtemplater (plantilla mal formada). */
export function errorPlantilla(e: any): string {
  const errs = e?.properties?.errors;
  if (Array.isArray(errs) && errs.length)
    return 'La plantilla tiene campos mal escritos: ' + errs.slice(0, 5).map((x: any) => x?.properties?.explanation || x.message).join(' · ');
  return e?.message || String(e);
}

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

interface Seccion { continua: boolean; apaisada: boolean }

/** Por cada seccion del Word: si empieza "continua" (misma hoja) y si es horizontal. */
async function secciones(docx: Blob): Promise<Seccion[]> {
  const xml = new PizZip(await docx.arrayBuffer()).file('word/document.xml')!.asText();
  const dom = new DOMParser().parseFromString(xml, 'application/xml');
  return [...dom.getElementsByTagNameNS(W_NS, 'sectPr')]
    .filter(s => s.parentElement?.localName !== 'sectPrChange')
    .map(s => {
      const pg = s.getElementsByTagNameNS(W_NS, 'pgSz')[0];
      const w = +(pg?.getAttributeNS(W_NS, 'w') || 0), h = +(pg?.getAttributeNS(W_NS, 'h') || 0);
      return {
        continua: s.getElementsByTagNameNS(W_NS, 'type')[0]?.getAttributeNS(W_NS, 'val') === 'continuous',
        apaisada: pg?.getAttributeNS(W_NS, 'orient') === 'landscape' || w > h,
      };
    });
}

const MM = 96 / 25.4; // px por mm
const alto = (s: HTMLElement) => (s.classList.contains('apaisada') ? 210 : 297) * MM;
const AJUSTE_MAX = 1.45;
const AJUSTE_MAX_WORD = 1.8;
/** Cuanto mas abajo del limite se parte una tabla larga (la hoja luego se ajusta). */
const HOLGURA_TABLA = 1.11;

/**
 * docx-preview dibuja cada seccion del Word como una hoja y no pagina el texto. Estos Word
 * (convertidos desde PDF) tienen una seccion por pagina y firmas en secciones "continuas" de
 * 2 columnas. Aqui se arma la paginacion real en A4:
 *  1. las secciones continuas se juntan con la hoja anterior (como hace Word);
 *  2. una hoja que se pasa hasta un 45 % se ajusta a la hoja (Word la comprime igual); si se
 *     pasa mas, el resto pasa a una hoja nueva (las tablas se parten por filas y repiten su
 *     fila de titulos);
 *  el encabezado (logo) se repite en cada hoja y el pie lleva "n | total".
 */
function paginar(d: Document, info: Seccion[]) {
  const wrap = d.querySelector('.docx-wrapper') as HTMLElement;
  const hojas = () => [...wrap.querySelectorAll<HTMLElement>(':scope > section.docx')];
  const contenido = (s: HTMLElement) => [...s.children].filter(e => e.tagName !== 'HEADER' && e.tagName !== 'FOOTER') as HTMLElement[];

  // 0. saltos de columna marcados en el Word
  const it = d.createTreeWalker(wrap, NodeFilter.SHOW_TEXT);
  const marcas: Text[] = [];
  while (it.nextNode()) if ((it.currentNode as Text).data.includes(MARCA_COLUMNA)) marcas.push(it.currentNode as Text);
  for (const t of marcas) {
    t.data = t.data.replace(MARCA_COLUMNA, '');
    const p = t.parentElement?.closest('p');
    if (p) p.style.breakBefore = 'column';
  }

  // 0a. cuadros de firma de la derecha: flotan a la derecha y las firmas de la izquierda
  // (EL VENDEDOR) quedan a su lado, como en Word; asi la hoja de firmas no se alarga
  const it3 = d.createTreeWalker(wrap, NodeFilter.SHOW_TEXT);
  const der: Text[] = [];
  while (it3.nextNode()) if ((it3.currentNode as Text).data.includes(MARCA_DERECHA)) der.push(it3.currentNode as Text);
  for (const t of der) {
    t.data = t.data.split(MARCA_DERECHA).join('');
    const tabla = t.parentElement?.closest('table') as HTMLElement | null;
    if (!tabla) continue;
    tabla.style.float = 'right';
    tabla.style.marginLeft = '6mm';
    tabla.style.position = 'relative';
    tabla.style.zIndex = '1';
    // no ocupa alto en el flujo: el bloque de dos columnas de EL VENDEDOR (que no se acomoda
    // junto a un flotante) sube a su lado; el vendedor va en la mitad izquierda
    tabla.style.marginBottom = `-${Math.ceil(tabla.getBoundingClientRect().height)}px`;
  }

  // 0b. cortes de pagina de Word: el bloque (fila de tabla o parrafo) donde empieza cada hoja
  const it2 = d.createTreeWalker(wrap, NodeFilter.SHOW_TEXT);
  const textosPag: Text[] = [];
  while (it2.nextNode()) if ((it2.currentNode as Text).data.includes(MARCA_PAGINA)) textosPag.push(it2.currentNode as Text);
  const cortes: HTMLElement[] = [];
  for (const t of textosPag) {
    t.data = t.data.split(MARCA_PAGINA).join('');
    const b = (t.parentElement?.closest('tr') || t.parentElement?.closest('p')) as HTMLElement | null;
    if (b && cortes[cortes.length - 1] !== b) cortes.push(b);
  }

  // 1. juntar secciones continuas
  const secs = hojas();
  if (secs.length === info.length) {
    secs.forEach((x, i) => x.classList.toggle('apaisada', info[i].apaisada));
    for (let i = secs.length - 1; i > 0; i--) {
      // Word empieza hoja nueva si cambia la orientacion, aunque la seccion sea continua
      if (!info[i].continua || info[i].apaisada !== info[i - 1].apaisada) continue;
      const prev = secs[i - 1], pie = prev.querySelector(':scope > footer');
      for (const el of contenido(secs[i])) prev.insertBefore(el, pie);
      secs[i].remove();
    }
  }

  // 2. encabezado (logo) en cada hoja. El logo esta "flotando" y sobresale del encabezado:
  // se reserva su alto para que no se monte sobre el texto.
  let cab: HTMLElement | null = null, cabAlto = 0;
  // hoja que ya trae el logo como imagen al inicio del texto (p. ej. el Anexo II)
  const logoPropio = (s: HTMLElement) => {
    const ini = s.getBoundingClientRect().top;
    return [...(contenido(s)[0]?.querySelectorAll('img') || [])].some(i => i.getBoundingClientRect().top - ini < 220);
  };
  for (const s of hojas()) {
    let h = s.querySelector<HTMLElement>(':scope > header');
    const vacio = h && !h.querySelector('img, svg') && !h.textContent?.trim();
    if (h && !vacio) { cab = h; cabAlto = h.getBoundingClientRect().top - s.getBoundingClientRect().top; }
    else if (cab && !logoPropio(s)) {
      const c = cab.cloneNode(true) as HTMLElement;
      if (h) h.replaceWith(c); else s.insertBefore(c, s.firstChild);
      h = c;
      // misma altura que en la hoja de origen, aunque esta seccion tenga otro margen superior
      h.style.marginTop = `${cabAlto - parseFloat(getComputedStyle(s).paddingTop)}px`;
    }
    if (!h) continue;
    const base = h.getBoundingClientRect().bottom;
    const fondo = Math.max(base, ...[...h.querySelectorAll('img, svg')].map(e => e.getBoundingClientRect().bottom));
    h.style.marginBottom = fondo > base ? `${Math.ceil(fondo - base + 6)}px` : '';
  }

  // 3. ajustar o partir hojas largas
  const limite = (s: HTMLElement) => {
    const cs = getComputedStyle(s);
    return s.getBoundingClientRect().top + alto(s) - parseFloat(cs.paddingBottom);
  };
  const desborde = (s: HTMLElement) => {
    const cont = contenido(s);
    const fin = Math.max(...cont.map(e => e.getBoundingClientRect().bottom));
    const ini = cont[0]?.getBoundingClientRect().top ?? s.getBoundingClientRect().top;
    return (fin - ini) / (limite(s) - ini);
  };
  const nuevaHoja = (s: HTMLElement) => {
    const n = s.cloneNode(false) as HTMLElement;
    const h = s.querySelector(':scope > header');
    if (h) n.appendChild(h.cloneNode(true));
    s.after(n);
    return n;
  };
  // parte la hoja s justo antes de el: el y todo lo que sigue pasan a una hoja nueva
  const partir = (s: HTMLElement, el: HTMLElement) => {
    const nueva = nuevaHoja(s);
    const camino: HTMLElement[] = [];
    for (let n: HTMLElement | null = el; n && n !== s; n = n.parentElement) camino.unshift(n);
    let destino: HTMLElement = nueva;
    camino.forEach((nodo, i) => {
      const ultimo = i === camino.length - 1;
      const sig = (n: ChildNode | null) => { while (n) { const x = n.nextSibling; if (!(n instanceof HTMLElement && /^(HEADER|FOOTER)$/.test(n.tagName))) destino.appendChild(n); n = x; } };
      if (ultimo) { sig(nodo); return; }
      const copia = nodo.cloneNode(false) as HTMLElement;
      // la tabla conserva el ancho de sus columnas
      if (nodo.tagName === 'TABLE') nodo.querySelectorAll(':scope > colgroup').forEach(c => copia.appendChild(c.cloneNode(true)));
      destino.appendChild(copia);
      sig(nodo.nextSibling);
      destino = copia;
    });
    // tabla tipo listado (cronograma): repetir la fila de titulos
    if (el.tagName === 'TR') {
      const tOrig = camino.find(n => n.tagName === 'TABLE');
      const filas = tOrig ? [...tOrig.querySelectorAll<HTMLElement>(':scope > tbody > tr, :scope > tr')] : [];
      const tNueva = el.closest('table');
      if (filas.length > 1 && filas[0].children.length >= 4 && tNueva && el.parentElement) el.parentElement.insertBefore(filas[0].cloneNode(true), el);
    }
    return nueva;
  };
  const achicarVacios = (s: HTMLElement, r: number) => {
    const vacios = contenido(s).flatMap(a => [...a.querySelectorAll<HTMLElement>('p')])
      .filter(p => !p.textContent?.trim() && !p.querySelector('img, svg'));
    const cont = contenido(s), ini = cont[0]?.getBoundingClientRect().top ?? 0;
    const sobra = (limite(s) - ini) * (r - 1);
    const alturas = vacios.map(p => p.getBoundingClientRect().height);
    const total = alturas.reduce((a, b) => a + b, 0);
    if (!total) return;
    const f = Math.max(0.25, 1 - sobra / total);
    vacios.forEach((p, i) => {
      const h = Math.max(2, alturas[i] * f);
      Object.assign(p.style, { height: `${h}px`, minHeight: '0', lineHeight: `${h}px`, marginTop: '0', marginBottom: '0', overflow: 'hidden' });
    });
  };
  const primeraLinea = (s: HTMLElement) => contenido(s)[0]?.getBoundingClientRect().top ?? 0;
  for (const b of cortes) {
    const s = b.closest('section.docx') as HTMLElement | null;
    if (!s || b.getBoundingClientRect().top - primeraLinea(s) < 4) continue; // ya empieza hoja
    partir(s, b);
  }

  for (let guard = 0, k = 0; k < hojas().length && guard < 400; guard++) {
    const s = hojas()[k];
    let r = desborde(s);
    const ultima = k === hojas().length - 1;
    // ultima hoja (cierre con firmas): Word la deja en una pagina; antes de achicar la letra se
    // achican los renglones vacios que separan las firmas (el navegador los dibuja mas altos)
    if (r > 1.001 && ultima && cortes.length) achicarVacios(s, r);
    r = desborde(s);
    if (r <= 1.001) { k++; continue; }
    // Una hoja que en Word cabe en una pagina (estos Word comprimen el ancho de letra, w:w, que el
    // navegador no aplica) se ajusta a la hoja; solo se parten los bloques de varias paginas
    // (Anexo I + cronograma), que se pasan mucho mas.
    // la ultima hoja (cierre con firmas) Word la deja en una sola pagina: con los cortes de Word
    // se ajusta aunque se pase mas, para no crear una hoja de firmas que Word no tiene
    if (r <= (cortes.length && ultima ? AJUSTE_MAX_WORD : AJUSTE_MAX)) {
      for (const a of contenido(s)) a.style.zoom = String((parseFloat(a.style.zoom || '1') / r) * 0.995);
      k++; continue;
    }
    const tope = limite(s);
    // las tablas largas (cronograma) se parten un poco mas abajo y la hoja se ajusta: el
    // navegador dibuja las filas mas altas que Word, que pone 22 cuotas por hoja (aqui salian 20
    // y las firmas pasaban a una hoja de mas)
    const iniHoja = primeraLinea(s);
    const topeTabla = iniHoja + (tope - iniHoja) * HOLGURA_TABLA;
    const destino = nuevaHoja(s);
    let movido = false;
    for (const art of contenido(s)) {
      const rect = art.getBoundingClientRect();
      if (rect.bottom <= tope) continue;
      if (rect.top >= tope || art.tagName !== 'ARTICLE') { destino.appendChild(art); movido = true; continue; }
      // el articulo cruza el limite: partirlo por bloques
      const art2 = art.cloneNode(false) as HTMLElement;
      destino.appendChild(art2);
      for (const b of [...art.children] as HTMLElement[]) {
        const rb = b.getBoundingClientRect();
        if (rb.bottom <= tope) continue;
        if (b.tagName === 'TABLE' && rb.top < tope) {
          const filas = [...b.querySelectorAll<HTMLElement>(':scope > tbody > tr, :scope > tr')];
          const corte = filas.findIndex(f => f.getBoundingClientRect().bottom > topeTabla);
          if (corte > 0) {
            const t2 = b.cloneNode(false) as HTMLElement;
            const cuerpo = document.createElement('tbody');
            // repetir la fila de titulos solo en tablas tipo listado (cronograma), no en fichas de 2 columnas
            const cab = corte > 1 && filas[0].children.length >= 4 ? filas[0].cloneNode(true) : null;
            if (cab) cuerpo.appendChild(cab);
            for (const f of filas.slice(corte)) cuerpo.appendChild(f);
            t2.appendChild(cuerpo);
            art2.appendChild(t2);
            movido = true;
            continue;
          }
        }
        art2.appendChild(b);
        movido = true;
      }
    }
    if (!movido || !contenido(destino).length) { destino.remove(); k++; continue; }
    const rs = desborde(s);
    if (rs > 1.001) for (const a of contenido(s)) a.style.zoom = String((parseFloat(a.style.zoom || '1') / rs) * 0.995);
    k++;
  }

  // 3b. firmas alineadas: "EL VENDEDOR" y "EL COMPRADOR" (uno al lado del otro) empiezan a la
  // misma altura, y sus lineas punteadas tambien (en el Word quedan un poco desfasadas). Va al
  // final: ajustar la hoja (zoom, renglones vacios) cambia las alturas
  alinearFirmas(wrap);

  // 4. numeracion "n | total" (los pies del Word quedaban solo en la primera hoja)
  const todas = hojas();
  todas.forEach((s, i) => {
    s.querySelectorAll(':scope > footer').forEach(f => f.remove());
    const pie = d.createElement('div');
    pie.className = 'pie-pagina';
    pie.textContent = `${i + 1} | ${todas.length}`;
    s.appendChild(pie);
  });
  return todas.length;
}

function alinearFirmas(wrap: HTMLElement) {
  const ps = [...wrap.querySelectorAll<HTMLElement>('p')];
  const txt = (p: HTMLElement) => (p.textContent || '').replace(/\s+/g, ' ').trim();
  const top = (e: HTMLElement) => e.getBoundingClientRect().top;
  const izq = (e: HTMLElement) => e.getBoundingClientRect().left;
  // base de la primera letra (para lineas punteadas de distinto tamano de letra)
  const base = (e: HTMLElement) => {
    const w = e.ownerDocument.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let n: Text | null;
    while ((n = w.nextNode() as Text | null) && !n.data.trim());
    if (!n) return e.getBoundingClientRect().bottom;
    const r = e.ownerDocument.createRange(), i = n.data.search(/\S/);
    r.setStart(n, i); r.setEnd(n, i + 1);
    return r.getBoundingClientRect().bottom;
  };
  const esPuntos = (p: HTMLElement) => /^[.…]{8,}$/.test(txt(p).replace(/\s/g, ''));
  // mueve el elemento d px (positivo baja, negativo sube). Solo se mueve el lado del comprador:
  // si creciera la columna del vendedor, el navegador reacomoda las columnas y un bloque de
  // firma salta al otro lado
  const mover = (e: HTMLElement, d: number) => {
    if (Math.abs(d) < 0.5) return;
    if (d > 0) e.style.paddingTop = `${(parseFloat(e.style.paddingTop) || 0) + d}px`;
    else e.style.marginTop = `${(parseFloat(e.style.marginTop) || 0) + d}px`;
  };
  // b (y lo que sigue en su columna) se mueve hasta quedar a la altura de a. Primero cambiando
  // espacios; si eso hace que el navegador reacomode las columnas (un bloque cambia de lado),
  // se deshace y el bloque solo se desplaza en la vista (sin cambiar alturas).
  const nivelar = (a: HTMLElement, b: HTMLElement, medir = top) => {
    const zona = (b.closest('article') || b.closest('section')) as HTMLElement;
    const lados = () => [...zona.querySelectorAll<HTMLElement>('p')].map(p => Math.round(izq(p) / 50)).join();
    const f = b.closest('table') as HTMLElement | null;
    // desplazar solo en la vista (no cambia alturas): b y lo que le sigue en su columna o cuadro
    const correr = (d: number) => {
      if (f && f.style.float === 'right' && f.querySelector('p') === b) { f.style.top = `${(parseFloat(f.style.top) || 0) + d}px`; return; }
      const x = izq(b) - 5;
      for (const p of ps.slice(ps.indexOf(b)).filter(p => (f && f.style.float === 'right' ? f.contains(p) : zona.contains(p)) && izq(p) >= x)) {
        p.style.position = 'relative';
        p.style.top = `${(parseFloat(p.style.top) || 0) + d}px`;
      }
    };
    // se repite: con la hoja achicada (zoom) cada ajuste corrige solo una parte
    const repetir = (paso: (d: number) => void) => {
      for (let i = 0; i < 6; i++) {
        const d = medir(a) - medir(b);
        if (Math.abs(d) < 1) break;
        paso(d);
      }
    };
    // en el cuadro flotante (EL COMPRADOR a la derecha) solo se desplaza en la vista: cambiar
    // sus espacios lo agranda y empuja las firmas del vendedor
    if (f && f.style.float === 'right') { repetir(correr); return; }
    // en columnas se cambian los espacios; si el navegador reacomoda las columnas (un bloque
    // cambia de lado), se deshace y se desplaza solo en la vista
    const antes = lados(), estilos = [b.style.cssText, f?.style.cssText ?? ''];
    repetir(d => mover(b, d));
    if (lados() === antes) return;
    b.style.cssText = estilos[0]; if (f) f.style.cssText = estilos[1];
    repetir(correr);
  };
  // solo las etiquetas de firma (no las clausulas que empiezan con "EL COMPRADOR ...")
  const vendedores = ps.filter(p => /^EL VENDEDOR( PROMMASA)?$/.test(txt(p)));
  for (const r of ps.filter(p => /^EL COMPRADOR$/.test(txt(p)))) {
    const l = vendedores.filter(v => izq(v) < izq(r) - 80 && v.closest('section') === r.closest('section'))
      .sort((x, y) => Math.abs(top(x) - top(r)) - Math.abs(top(y) - top(r)))[0];
    if (!l || Math.abs(top(l) - top(r)) > 60) continue;
    nivelar(l, r);
    // lineas punteadas de cada lado (la primera despues de la etiqueta, en su columna)
    const desde = (e: HTMLElement, lado: (p: HTMLElement) => boolean) =>
      ps.slice(ps.indexOf(e) + 1).find(p => esPuntos(p) && lado(p) && top(p) > top(e));
    const borde = izq(r) - 40;
    const ld = desde(l, p => izq(p) < borde), rd = desde(r, p => izq(p) >= borde);
    if (!ld || !rd || Math.abs(top(ld) - top(rd)) > 60) continue;
    nivelar(ld, rd, base);
  }
  // firmas sin etiqueta arriba (la constancia empieza con la linea punteada): se nivelan las
  // lineas punteadas que estan una al lado de la otra
  // (en la constancia la linea del comprador va en el mismo parrafo que su nombre: basta con
  // que el parrafo empiece con la linea)
  const puntos = ps.filter(p => /^[.…]{8,}/.test(txt(p).replace(/\s/g, '')));
  for (const rd of puntos) {
    const ld = puntos.filter(p => izq(p) < izq(rd) - 150 && p.closest('section') === rd.closest('section') && Math.abs(top(p) - top(rd)) < 30)
      .sort((x, y) => Math.abs(top(x) - top(rd)) - Math.abs(top(y) - top(rd)))[0];
    if (ld) nivelar(ld, rd, base);
  }
}

// Fuentes: los Word usan Aptos (fuente de Office que los navegadores no traen) y Arial.
// Respaldo con las mismas medidas: Calibri/Carlito para Aptos, Arimo para Arial (Google Fonts).
const FUENTES_WEB = 'https://fonts.googleapis.com/css2?family=Carlito:ital,wght@0,400;0,700;1,400;1,700&family=Arimo:ital,wght@0,400;0,700;1,400;1,700&display=block';
/** Agrega fuentes de respaldo a una lista font-family del Word (que trae una sola fuente). */
function conRespaldo(lista: string): string {
  if (/Carlito|Arimo|sans-serif|serif|monospace/.test(lista)) return lista;
  const f = lista.replace(/["']/g, '').split(',')[0].trim().toLowerCase();
  if (!f || f.startsWith('var(')) return lista;
  if (f.startsWith('aptos') || f.startsWith('calibri')) return `${lista}, Calibri, Carlito, sans-serif`;
  if (f.startsWith('arial') || f === 'helvetica') return `${lista}, Arimo, sans-serif`;
  if (f.startsWith('times') || f === 'cambria') return `${lista}, "Times New Roman", serif`;
  return `${lista}, sans-serif`;
}

function fuentesConRespaldo(d: Document) {
  d.querySelectorAll('style').forEach(st => {
    st.textContent = (st.textContent || '').replace(/font-family:\s*([^;}]+)/g, (_, l) => `font-family: ${conRespaldo(l.trim())}`);
  });
  d.querySelectorAll<HTMLElement>('[style*="font-family"]').forEach(e => { e.style.fontFamily = conRespaldo(e.style.fontFamily); });
}

const ESTILO_HOJAS = `
  html,body{margin:0;background:#e9ece6}
  .docx-wrapper{background:#e9ece6!important;padding:24px 0!important}
  .docx-wrapper>section.docx{box-shadow:0 2px 14px #0b140f26!important;margin:0 auto 22px!important;position:relative;box-sizing:border-box!important;width:210mm!important;min-height:297mm!important}
  article[style*="column-count"] :is(table,tr,p){break-inside:avoid}
  .docx-wrapper>section.docx.apaisada{width:297mm!important;min-height:210mm!important;page:apaisada}
  .pie-pagina{position:absolute;right:20mm;bottom:10mm;font:9pt Arial,Helvetica,sans-serif;color:#444}
  @media screen{.docx-wrapper{zoom:var(--ajuste,1)}}
  @page{size:A4;margin:0}
  @page apaisada{size:A4 landscape;margin:0}
  @media print{
    html,body,.docx-wrapper{background:#fff!important;padding:0!important}
    .docx-wrapper>section.docx{box-shadow:none!important;margin:0!important;height:297mm!important;break-after:page;overflow:hidden}
    .docx-wrapper>section.docx.apaisada{height:210mm!important}
    .docx-wrapper>section.docx:last-child{break-after:auto}
  }`;

const NS = {
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  wps: 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
};

/**
 * Las firmas de los anexos y los titulos verdes del Anexo II son cuadros de texto flotantes,
 * que el visor no dibuja. Cada cuadro pasa a ser una tabla sin bordes, en su lugar del texto,
 * con su ancho, su sangria y su color de fondo.
 */
const MARCA_COLUMNA = '⁣COL⁣';
const MARCA_PAGINA = '⁣PAG⁣';
/** Cuadro de firma que en Word va a la derecha (EL COMPRADOR): en la vista flota a la derecha. */
const MARCA_DERECHA = '⁣DER⁣';

function cuadrosEnLinea(xml: string): string {
  const dom = new DOMParser().parseFromString(xml, 'application/xml');
  if (dom.getElementsByTagName('parsererror').length) return xml;
  const W = W_NS, el = (n: string) => dom.createElementNS(W, 'w:' + n);
  const conAttr = (n: string, at: Record<string, string>) => { const e = el(n); for (const k in at) e.setAttributeNS(W, 'w:' + k, at[k]); return e; };
  // Cortes de pagina que Word guardo al dibujar el documento (w:lastRenderedPageBreak): se usan
  // como saltos obligatorios para que cada hoja (y cada firma) caiga donde cae en Word.
  for (const lr of [...dom.getElementsByTagNameNS(W, 'lastRenderedPageBreak')]) {
    let x: Node | null = lr.parentNode, enCuadro = false;
    while (x) { if ((x as Element).localName === 'txbxContent') { enCuadro = true; break; } x = x.parentNode; }
    if (enCuadro) { lr.remove(); continue; }
    const t = el('t'); t.textContent = MARCA_PAGINA;
    lr.parentNode!.replaceChild(t, lr);
  }

  const alts = [...dom.getElementsByTagNameNS(NS.mc, 'AlternateContent')];
  let cambios = 0;
  for (const alt of alts) {
    if (!alt.isConnected) continue;
    const choice = alt.getElementsByTagNameNS(NS.mc, 'Choice')[0];
    const caja = choice?.getElementsByTagNameNS(NS.wps, 'txbx')[0];
    const contenido = caja?.getElementsByTagNameNS(W, 'txbxContent')[0];
    if (!contenido) continue;
    // solo cuadros de primer nivel (no uno dentro de otro)
    let x: Node | null = alt.parentNode, anidado = false;
    while (x) { if ((x as Element).localName === 'txbxContent') { anidado = true; break; } x = x.parentNode; }
    if (anidado) continue;
    const parrafo = (() => { let n: Node | null = alt.parentNode; while (n && (n as Element).localName !== 'p') n = n.parentNode; return n as Element | null; })();
    if (!parrafo) continue;
    // cuadro vacio (sin texto ni imagen, p. ej. el recuadro suelto junto a las firmas del
    // contrato): no aporta nada y en la hoja de firmas se ve como un cuadrado raro; se quita
    if (!contenido.textContent?.trim() && !contenido.getElementsByTagNameNS(NS.a, 'blip').length) {
      let r: Node | null = alt;
      while (r && (r as Element).localName !== 'r') r = r.parentNode;
      (r || alt).parentNode!.removeChild(r || alt);
      cambios++;
      continue;
    }
    const ancla = choice.getElementsByTagNameNS(NS.wp, 'anchor')[0] || choice.getElementsByTagNameNS(NS.wp, 'inline')[0];
    const ext = ancla?.getElementsByTagNameNS(NS.wp, 'extent')[0];
    const ancho = Math.max(1000, Math.round(+(ext?.getAttribute('cx') || 6000000) / 635));
    let sangria = 0;
    const ph = ancla?.getElementsByTagNameNS(NS.wp, 'positionH')[0];
    const relH = ph?.getAttribute('relativeFrom');
    const offH = Math.round(+(ph?.getElementsByTagNameNS(NS.wp, 'posOffset')[0]?.textContent || 0) / 635);
    // a mas de 4 cm del margen: es la columna derecha de una hoja de firmas (va al lado, no debajo)
    const derecha = (relH === 'column' || relH === 'margin') && offH > 2268;
    if (relH === 'column' && !derecha) sangria = Math.max(0, offH);
    const spPr = choice.getElementsByTagNameNS(NS.wps, 'spPr')[0];
    const relleno = spPr && [...spPr.children].find(c => c.localName === 'solidFill')?.getElementsByTagNameNS(NS.a, 'srgbClr')[0]?.getAttribute('val');

    const tbl = el('tbl'), pr = el('tblPr');
    pr.appendChild(conAttr('tblW', { w: String(ancho), type: 'dxa' }));
    if (sangria) pr.appendChild(conAttr('tblInd', { w: String(sangria), type: 'dxa' }));
    // borde del cuadro (a:ln), si tiene linea visible
    const ln = spPr && [...spPr.children].find(c => c.localName === 'ln');
    const conLinea = ln && ![...ln.children].some(c => c.localName === 'noFill') && [...ln.children].some(c => c.localName === 'solidFill');
    const colorLinea = ln?.getElementsByTagNameNS(NS.a, 'srgbClr')[0]?.getAttribute('val') || '000000';
    const bordes = el('tblBorders');
    for (const b of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'])
      bordes.appendChild(conAttr(b, conLinea && !b.startsWith('inside') ? { val: 'single', sz: '6', space: '0', color: colorLinea } : { val: 'nil' }));
    pr.appendChild(bordes);
    pr.appendChild(conAttr('tblLayout', { type: 'fixed' }));
    tbl.appendChild(pr);
    const grid = el('tblGrid'); grid.appendChild(conAttr('gridCol', { w: String(ancho) })); tbl.appendChild(grid);
    const tr = el('tr'), tc = el('tc'), tcPr = el('tcPr');
    tcPr.appendChild(conAttr('tcW', { w: String(ancho), type: 'dxa' }));
    if (relleno) tcPr.appendChild(conAttr('shd', { val: 'clear', color: 'auto', fill: relleno }));
    // cuadro de firma que empieza con la linea punteada (directora del cronograma): espacio para
    // firmar sobre la linea, que en Word queda pegada al texto de arriba
    if (/^[\s.…]{8,}$/.test(contenido.getElementsByTagNameNS(W, 'p')[0]?.textContent || '')) {
      const mar = el('tcMar'); mar.appendChild(conAttr('top', { w: '900', type: 'dxa' })); tcPr.appendChild(mar);
    }
    tc.appendChild(tcPr);
    for (const c of [...contenido.childNodes]) tc.appendChild(c);
    if ((tc.lastElementChild as Element | null)?.localName !== 'p') tc.appendChild(el('p'));
    if (derecha) {
      const p1 = [...tc.children].find(c => c.localName === 'p');
      if (p1) {
        const r = el('r'), t = el('t'); t.textContent = MARCA_DERECHA; r.appendChild(t);
        const pPr = [...p1.children].find(c => c.localName === 'pPr');
        p1.insertBefore(r, pPr ? pPr.nextSibling : p1.firstChild);
      }
    }
    tr.appendChild(tc); tbl.appendChild(tr);

    // quitar el cuadro flotante (su run completo) y poner la tabla despues del parrafo
    let run: Node | null = alt;
    while (run && (run as Element).localName !== 'r') run = run.parentNode;
    (run || alt).parentNode!.removeChild(run || alt);
    parrafo.parentNode!.insertBefore(tbl, parrafo.nextSibling);
    if ((parrafo.parentNode as Element).localName === 'tc' && parrafo.parentNode!.lastChild === tbl) parrafo.parentNode!.appendChild(el('p'));
    cambios++;
  }
  // Saltos de columna (firmas a dos columnas): el visor no los respeta. El parrafo se parte en
  // el salto y el segundo trozo lleva una marca para forzar el salto en la vista.
  for (const br of [...dom.getElementsByTagNameNS(W, 'br')]) {
    if (br.getAttributeNS(W, 'type') !== 'column' && br.getAttribute('w:type') !== 'column') continue;
    const run = br.parentNode as Element, p = run?.parentNode as Element;
    if (run?.localName !== 'r' || p?.localName !== 'p') continue;
    const p2 = el('p');
    const pPr = [...p.children].find(c => c.localName === 'pPr');
    if (pPr) { const copia = pPr.cloneNode(true) as Element; [...copia.children].filter(c => c.localName === 'sectPr').forEach(c => c.remove()); p.insertBefore(copia, p.firstChild); p2.appendChild(pPr); }
    const marca = el('r'), t = el('t'); t.textContent = MARCA_COLUMNA; marca.appendChild(t); p2.appendChild(marca);
    // lo que sigue al salto dentro del mismo run
    const resto = el('r'), rPr = [...run.children].find(c => c.localName === 'rPr');
    if (rPr) resto.appendChild(rPr.cloneNode(true));
    let n = br.nextSibling; while (n) { const sig = n.nextSibling; resto.appendChild(n); n = sig; }
    if (resto.childNodes.length > (rPr ? 1 : 0)) p2.appendChild(resto);
    br.remove();
    let m = run.nextSibling; while (m) { const sig = m.nextSibling; p2.appendChild(m); m = sig; }
    p.parentNode!.insertBefore(p2, p.nextSibling);
    cambios++;
  }

  // Logos pegados en el cuerpo pero anclados en la franja del encabezado: el visor los pondria
  // en medio del texto. El logo ya sale en el encabezado de cada hoja.
  for (const anc of [...dom.getElementsByTagNameNS(NS.wp, 'anchor')]) {
    const pv = anc.getElementsByTagNameNS(NS.wp, 'positionV')[0];
    const off = +(pv?.getElementsByTagNameNS(NS.wp, 'posOffset')[0]?.textContent ?? NaN);
    if (pv?.getAttribute('relativeFrom') !== 'page' || !(off < 914400 * 1.5)) continue;
    if (!anc.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/picture', 'pic').length) continue;
    let run: Node | null = anc;
    while (run && (run as Element).localName !== 'r') run = run.parentNode;
    if (run?.parentNode) { run.parentNode.removeChild(run); cambios++; }
  }
  return new XMLSerializer().serializeToString(dom);
}

/**
 * Estos Word comprimen el ancho de letra (w:w = 75-90 %), algo que el navegador no sabe hacer:
 * el texto ocupa mas y la hoja no alcanza. Esos tramos se pasan a Arial Narrow (82 % de ancho),
 * que es lo que mas se le parece.
 */
async function letraComprimida(docx: Blob): Promise<Blob> {
  const zip = new PizZip(await docx.arrayBuffer());
  const xml = zip.file('word/document.xml')!.asText();
  const nuevo = xml.replace(/<w:rPr>((?:(?!<\/w:rPr>).)*?)<w:w w:val="(\d+)"\/>/gs, (m, antes: string, val: string) => {
    if (+val > 88) return m;
    const fuente = '<w:rFonts w:ascii="Arial Narrow" w:hAnsi="Arial Narrow" w:cs="Arial Narrow"/>';
    return '<w:rPr>' + (/<w:rFonts[^>]*\/>/.test(antes) ? antes.replace(/<w:rFonts[^>]*\/>/, fuente) : fuente + antes) + `<w:w w:val="${val}"/>`;
  });
  const final = cuadrosEnLinea(nuevo);
  if (final === xml) return docx;
  zip.file('word/document.xml', final);
  return zip.generate({ type: 'blob', mimeType: MIME_DOCX }) as Blob;
}

/** Dibuja el .docx en A4, paginado como Word, dentro de un iframe (vista previa = lo que se imprime). */
export async function vistaPrevia(docx: Blob, frame: HTMLIFrameElement): Promise<number> {
  const { renderAsync } = await import('docx-preview');
  const d = frame.contentDocument!;
  d.open();
  d.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  d.close();
  await renderAsync(await letraComprimida(docx), d.body, d.head, {
    className: 'docx', inWrapper: true, ignoreWidth: false, ignoreHeight: false, breakPages: true,
    renderHeaders: true, renderFooters: true, renderFootnotes: true, experimental: true, useBase64URL: true,
  });
  // despues de dibujar: docx-preview reemplaza el contenido del <head>
  const estilo = d.createElement('style');
  estilo.textContent = ESTILO_HOJAS;
  d.head.appendChild(estilo);
  const fuentes = d.createElement('link');
  fuentes.rel = 'stylesheet'; fuentes.href = FUENTES_WEB;
  d.head.appendChild(fuentes);
  fuentesConRespaldo(d);
  await new Promise(r => { fuentes.onload = fuentes.onerror = r; setTimeout(r, 4000); });
  await d.fonts?.ready;
  const n = paginar(d, await secciones(docx));
  // en pantallas angostas (celular) la hoja se achica para verse entera; al imprimir no aplica
  const ajustar = () => {
    const ancho = frame.clientWidth || d.documentElement.clientWidth;
    const hoja = (d.querySelector('section.docx.apaisada') ? 297 : 210) * MM + 24;
    d.documentElement.style.setProperty('--ajuste', String(Math.min(1, ancho / hoja)));
  };
  ajustar();
  frame.contentWindow?.addEventListener('resize', ajustar);
  return n;
}

export function descargar(blob: Blob, nombre: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
