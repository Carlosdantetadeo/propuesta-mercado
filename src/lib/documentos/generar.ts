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

/** Dibuja el .docx paginado dentro de un iframe (vista previa = lo que se imprime). */
export async function vistaPrevia(docx: Blob, frame: HTMLIFrameElement) {
  const { renderAsync } = await import('docx-preview');
  const d = frame.contentDocument!;
  d.open();
  d.write(`<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;background:#e9ece6}
    .docx-wrapper{background:#e9ece6!important;padding:24px 0!important}
    .docx-wrapper>section.docx{box-shadow:0 2px 14px #0b140f26!important;margin:0 auto 22px!important}
    @media print{
      html,body,.docx-wrapper{background:#fff!important;padding:0!important}
      .docx-wrapper>section.docx{box-shadow:none!important;margin:0!important;break-after:page}
      .docx-wrapper>section.docx:last-child{break-after:auto}
      @page{margin:0}
    }</style></head><body></body></html>`);
  d.close();
  await renderAsync(docx, d.body, d.head, {
    className: 'docx', inWrapper: true, ignoreWidth: false, ignoreHeight: false, breakPages: true,
    renderHeaders: true, renderFooters: true, renderFootnotes: true, experimental: true, useBase64URL: true,
  });
}

export function descargar(blob: Blob, nombre: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
