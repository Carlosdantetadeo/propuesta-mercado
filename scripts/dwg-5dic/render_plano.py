import sys, time, numpy as np
sys.path.insert(0,'tools')
from fixhdr import fix_headers, fix_hatches
from ezdxf import recover, bbox as ebbox
from ezdxf.addons.drawing import Frontend, RenderContext, layout, config
from ezdxf.addons.drawing.pymupdf import PyMuPdfBackend
t=time.time()
doc,_=recover.readfile(sys.argv[1])
msp=doc.modelspace()
A=np.load('affine.npy').T
sx,tx=A[0,0],A[0,2]; sy,ty=A[1,1],A[1,2]
X0=(0-tx)/sx; X1=(3370-tx)/sx; Y1=(0-ty)/sy; Y0=(1871-ty)/sy
print('hdr',fix_headers(doc,msp),'hatch',fix_hatches(msp), flush=True)
# --- textos segun master plan 1-DIC + correccion A-491 ---
def find(layer, text, x, y, tol=1.5):
    r=[e for e in msp.query('TEXT MTEXT') if e.dxf.layer==layer and (e.plain_text() if e.dxftype()=='MTEXT' else e.dxf.text).strip()==text and abs(e.dxf.insert[0]-x)<tol and abs(e.dxf.insert[1]-y)<tol]
    assert len(r)==1,(layer,text,x,y,len(r)); return r[0]
def settext(e, s):
    if e.dxftype()=='MTEXT': e.text=s; e.dxf.width=0
    else: e.dxf.text=s
settext(find('CUADROS','LIBRES',5232.0,8139.3),'T. TECNOLOGIA')
v=[e for e in msp.query('TEXT MTEXT') if e.dxf.layer=='CUADROS' and (e.plain_text() if e.dxftype()=='MTEXT' else e.dxf.text).strip()=='VARIOS']
assert len(v)==1; settext(v[0],'ARTICULOS PARA MASCOTAS')
msp.delete_entity(find('CUADROS','T. TECNOLOGIA',5213.5,8036.9))
settext(find('AR_TEXTO','497',5157.0,8130.5,0.3),'491')
print('textos ok', flush=True)
keep=set(); cache=ebbox.Cache()
for e in msp:
    if e.dxftype()=='VIEWPORT': continue
    try: b=ebbox.extents([e],cache=cache,fast=True)
    except Exception: continue
    if b.has_data and b.extmin.x>=X0 and b.extmax.x<=X1 and b.extmin.y>=Y0 and b.extmax.y<=Y1: keep.add(e.dxf.handle)
for a,b in [((X0,Y0),(X1,Y0)),((X1,Y0),(X1,Y1)),((X1,Y1),(X0,Y1)),((X0,Y1),(X0,Y0))]:
    keep.add(msp.add_line(a,b,dxfattribs={'true_color':0xFFFFFF}).dxf.handle)
print('keep',len(keep), time.time()-t, flush=True)
ctx=RenderContext(doc); be=PyMuPdfBackend()
cfg=config.Configuration(background_policy=config.BackgroundPolicy.WHITE, color_policy=config.ColorPolicy.COLOR)
Frontend(ctx,be,config=cfg).draw_layout(msp, filter_func=lambda e: e.dxf.handle in keep)
print('drawn', time.time()-t, flush=True)
page=layout.Page(3370/72*25.4, 1871/72*25.4, layout.Units.mm, margins=layout.Margins.all(0))
open(sys.argv[2],'wb').write(be.get_pdf_bytes(page, settings=layout.Settings(fit_page=True)))
print('done', time.time()-t, flush=True)
