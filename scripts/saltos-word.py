"""Marca en las plantillas los cortes de pagina REALES de Word, para que la vista previa web
salga con las mismas hojas que Word (constancia 3, contrato 18, reglamento 63) y las firmas
en las mismas hojas.

Como funciona:
  1. llena cada plantilla con el socio de ejemplo (scripts/llenar-ejemplo.ts);
  2. Word (por COM, solo Windows con Office) abre cada ejemplo, lo pagina y lo guarda: al
     guardar escribe <w:lastRenderedPageBreak/> donde empieza cada hoja;
  3. esos cortes se copian a la plantilla por el identificador de parrafo (w14:paraId), que
     docxtemplater conserva al llenar.
La vista previa (src/lib/documentos/generar.ts) usa esas marcas como saltos de hoja.

Uso (despues de scripts/crear-plantillas.py):  python scripts/saltos-word.py
"""
import io
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from lxml import etree

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
W14 = 'http://schemas.microsoft.com/office/word/2010/wordml'
q = lambda t: f'{{{W}}}{t}'
PARA_ID = f'{{{W14}}}paraId'
PLANT = Path('supabase/privado/plantillas')
DOCS = ['contrato', 'anexo-i', 'constancia', 'reglamento']

PS_WORD = r'''
$ErrorActionPreference = 'Stop'
$w = New-Object -ComObject Word.Application
$w.Visible = $false
try {
  foreach ($a in $args[1..($args.Length-1)]) {
    $src = Join-Path $args[0] "$a.docx"; $dst = Join-Path $args[0] "$a.word.docx"
    $d = $w.Documents.Open($src, $false, $false, $false)
    $d.Repaginate()
    Write-Output ("{0} {1}" -f $a, $d.ComputeStatistics(2))
    $d.SaveAs2($dst, 16)
    $d.Close($false)
  }
} finally { $w.Quit() }
'''


def documento(path):
    return etree.fromstring(zipfile.ZipFile(path).read('word/document.xml'))


def texto(e):
    return ''.join(t.text or '' for t in e.iter(q('t')))


def cortes_de_word(root, duplicados):
    """paraId donde Word empieza una hoja. Si Word parte un parrafo y la mayor parte queda
    arriba, el corte pasa al parrafo siguiente (la hoja de arriba se ajusta)."""
    parrafos = [p for p in root.iter(q('p')) if p.find('.//' + q('p')) is None]
    pos = {id(p): i for i, p in enumerate(parrafos)}
    ids = []
    for lr in root.iter(q('lastRenderedPageBreak')):
        p = next(a for a in lr.iterancestors() if a.tag == q('p'))
        if any(a.tag == q('txbxContent') for a in p.iterancestors()):
            continue
        antes = 0
        total = len(texto(p))
        # caracteres antes del corte dentro del parrafo
        for el in p.iter():
            if el is lr:
                break
            if el.tag == q('t'):
                antes += len(el.text or '')
        if total and antes / total > 0.5:
            i = pos[id(p)] + 1
            p = parrafos[i] if i < len(parrafos) else p
        pid = p.get(PARA_ID)
        if pid and pid not in duplicados and pid not in ids:
            ids.append(pid)
    return ids


def marcar(p):
    """Pone el corte de hoja al inicio del parrafo p."""
    r = etree.Element(q('r'))
    etree.SubElement(r, q('lastRenderedPageBreak'))
    ppr = p.find(q('pPr'))
    if ppr is not None:
        ppr.addnext(r)
    else:
        p.insert(0, r)


def cortes_fijos(root):
    """Cortes del Anexo I que no dependen del ejemplo: en el Word el corte de la hoja 11 cae en
    las filas de precios de los locales, que cambian con cada socio (con un local todo se
    comprime en una hoja y el contrato sale con una menos; con varios se parte en cualquier
    fila). Siempre: hoja nueva en el desglose financiero, y el titulo DATOS DE PAGO va con su
    contenido (Word lo deja solo al pie)."""
    filas = list(root.iter(q('tr')))
    tiene = lambda f: any(True for _ in f.iter(q('lastRenderedPageBreak')))
    primer_p = lambda f: next(f.iter(q('p')))
    for i, f in enumerate(filas):
        t = texto(f)
        if '{titulo_desglose}' in t and not tiene(f):
            marcar(primer_p(f))
        if t.strip() == 'DATOS DE PAGO' and i + 1 < len(filas) and tiene(filas[i + 1]) and not tiene(f):
            for lr in list(filas[i + 1].iter(q('lastRenderedPageBreak'))):
                r = lr.getparent()
                r.remove(lr)
                if len(r) == 0:
                    r.getparent().remove(r)
            marcar(primer_p(f))


def aplicar(plantilla, ids):
    zin = zipfile.ZipFile(plantilla)
    root = etree.fromstring(zin.read('word/document.xml'))
    for lr in list(root.iter(q('lastRenderedPageBreak'))):  # cortes viejos (del Word original)
        lr.getparent().remove(lr)
    por_id = {p.get(PARA_ID): p for p in root.iter(q('p')) if p.get(PARA_ID)}
    n = 0
    for pid in ids:
        p = por_id.get(pid)
        if p is None:
            continue
        marcar(p)
        n += 1
    cortes_fijos(root)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            data = zin.read(info.filename)
            if info.filename == 'word/document.xml':
                data = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
            zout.writestr(info, data)
    zin.close()
    plantilla.write_bytes(buf.getvalue())
    return n


def main():
    tmp = Path(tempfile.mkdtemp(prefix='saltos-word-'))
    subprocess.run(['npx', 'tsx', 'scripts/llenar-ejemplo.ts', str(tmp)], check=True, shell=sys.platform == 'win32')
    ps = tmp / 'word.ps1'
    ps.write_text(PS_WORD, encoding='utf-8-sig')
    out = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(ps), str(tmp), *DOCS],
                         check=True, capture_output=True, text=True).stdout
    paginas = dict(line.split() for line in out.strip().splitlines())
    for a in DOCS:
        lleno = documento(tmp / f'{a}.docx')
        vistos, duplicados = set(), set()
        for p in lleno.iter(q('p')):  # filas repetidas (cronograma): mismo paraId, no sirven de corte
            pid = p.get(PARA_ID)
            (duplicados if pid in vistos else vistos).add(pid)
        ids = cortes_de_word(documento(tmp / f'{a}.word.docx'), duplicados)
        n = aplicar(PLANT / f'{a}.docx', ids)
        print(f'  {a}: Word {paginas[a]} hojas, {n} cortes marcados')


if __name__ == '__main__':
    main()
