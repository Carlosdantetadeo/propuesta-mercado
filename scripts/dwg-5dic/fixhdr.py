import re
def fix_headers(doc, msp):
    if 'HDR_BI' not in doc.styles:
        s=doc.styles.new('HDR_BI', dxfattribs={'font':'arialbi.ttf'})
    n=0
    for e in msp.query('MTEXT'):
        if e.dxf.layer=='CUADROS' and '|b1|i1' in e.text:
            plain=e.plain_text().strip()
            e.text=plain.replace('\n','\P'); e.dxf.style='HDR_BI'; n+=1
    return n
def fix_hatches(msp):
    n=0
    for h in msp.query('HATCH'):
        if h.dxf.hatch_style==1: h.dxf.hatch_style=0; n+=1
    return n
