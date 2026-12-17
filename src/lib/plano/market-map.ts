import layout from '../../data/plano-geometria.json';
import { Camera } from './camera';
import { Provider } from './provider';
import { acciones, type Accion, type Puesto, type Rect, type Sector, type Snapshot } from './types';

const $ = <T extends Element = HTMLElement>(id:string) => document.getElementById(id)! as unknown as T;
const esc = (v:unknown) => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const normal = (v:string) => v.normalize('NFD').replace(/[\u0300-\u036f\s-]/g,'').toLowerCase();
const stateLabel = {disponible:'Disponible',vendido:'Ocupado · vendido',separado:'Separado',bloqueado:'Bloqueado'};
const geometry = layout.stalls as Record<string,Rect>;
const money=(n:number|null)=>n===null?'Por confirmar':new Intl.NumberFormat('es-PE',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);
const bounds=(rects:Rect[]):Rect=>{
  const x=Math.min(...rects.map(r=>r.x)),y=Math.min(...rects.map(r=>r.y));
  return {x,y,w:Math.max(...rects.map(r=>r.x+r.w))-x,h:Math.max(...rects.map(r=>r.y+r.h))-y};
};
const shortName=(s:string)=>({'PLASTICOS Y LIMPIEZA':'PLÁSTICOS Y LIMPIEZA','LECHE, HUEVOS QUESOS Y':'LECHE / HUEVOS / QUESOS','PRODUCTOS DE LA SIERRA':'PRODUCTOS DE LA SIERRA','PRODUCTOS NATURALES':'P. NATURALES','TIENDA DE CONVENIENCIA':'CONVENIENCIA','PAPAS Y TUBERCULOS':'PAPAS Y TUBÉRCULOS','ESPECERIA / MOLIDOS':'ESPECIAS / MOLIDOS','JOYERIA':'JOYERÍA'}[s]??s);
const actionLabel:Record<Accion,string>={separar:'Separar',liberar:'Liberar',vender:'Vender',bloquear:'Bloquear',desbloquear:'Desbloquear'};
// Tarifario comercial PROMMASA (Nov 2026). Todo en USD con IGV incluido.
type Tipo={cat:string;area:number;dim:string};
const tipoDePuesto=(codigo:string):Tipo=>{
  const pre=codigo.split('-')[0];
  if(pre==='C') return {cat:'Comida',area:10,dim:'2.5 × 4 m'};
  if(pre==='S') return {cat:'Servicios',area:9,dim:'2 × 4.5 m'};
  return {cat:'Alimentos y varios',area:9,dim:'3 × 3 m'};
};
// Puestos de servicio (S-...): en el plano se muestran siempre como Bloqueados
// (naranja), no como ocupados, aunque en la base figuren vendidos a PROMMASA.
const esServicio=(codigo:string)=>codigo.startsWith('S-');
const comoSeMuestra=(p:Puesto):Puesto=>esServicio(p.codigo)?{...p,estado:'bloqueado'}:p;
const estadoCorto=(p:Puesto)=>p.estado==='disponible'?'Disponible':p.estado==='bloqueado'?'Bloqueado':'Ocupado';
const ubicacionPuesto=(cat:string,precio:number):string=>({
  'Alimentos y varios':{71000:'Esquina',66000:'Centro'},
  'Comida':{82000:'Isla',77000:'Esquina',71000:'Centro'},
  'Servicios':{88000:'Entrada',82000:'Centro'},
} as Record<string,Record<number,string>>)[cat]?.[precio]??'';
// Oferta económica (oferta economica.txt): cuota mensual del 60% financiado a 60 meses.
// Esquina (71000) = 1063, Centro (66000) = 989; el resto se estima proporcional.
const cuotaMensual=(precio:number):number=>{
  if(precio===71000) return 1063;
  if(precio===66000) return 989;
  return Math.round(precio*0.015);
};
function financeHTML(p:Puesto):string{
  if(p.precio===null) return '';
  const inicial=p.precio*0.4, saldo=p.precio*0.6, cuota=cuotaMensual(p.precio);
  const row=(label:string,val:string,note='')=>`<div class="fin-row"><span>${label}${note?` <i>${note}</i>`:''}</span><b>${val}</b></div>`;
  return `<div class="detail-finance">
    <div class="fin-title">Oferta económica</div>
    ${row('Precio total',money(p.precio),'IGV incluido')}
    ${row('Inicial 40%',money(inicial),'contrato de compra de bien futuro')}
    ${row('Saldo 60% financiado',money(saldo),'60 cuotas · inicio enero 2028')}
    ${row('Cuota mensual (60 meses)',money(cuota),'incluye interés')}
    <p class="fin-note">Inicial 40% + saldo 60% = ${money(p.precio)} (precio total, IGV incluido). Tasa de interés entre 15% y 20%. Valores de referencia sujetos a confirmación.</p>
  </div>`;
}
const needsMotivo=new Set<Accion>(['bloquear','desbloquear','vender']);
const roleLabel={admin:'Administrador',asesor:'Asesor',lector:'Lector'} as const;

export async function startMarketMap(opts?:{admin?:boolean}){
  const admin=!!opts?.admin;
  const svg=$<SVGSVGElement>('market-svg'),camera=new Camera(svg),provider=new Provider();
  let puestos:Puesto[]=[],sectores=new Map<string,Sector>(),selected='',state='',initialized=false;
  const nodes=new Map<string,SVGGElement>();
  // En celular vertical se encuadra solo el edificio (sin las vías) para que se vea más grande.
  const portrait=matchMedia("(max-width:850px) and (orientation:portrait)").matches;
  // Celular vertical: todo el edificio (sin las vías), centrado.
  const commercial=portrait?{x:236,y:310,w:2905,h:1180}:{x:40,y:150,w:3290,h:1350};
  const initialView=commercial;
  // Móvil: el panel superior (logo + filtros) flota sobre el plano; se mide para
  // encuadrar el plano en el hueco libre de abajo.
  const mobile=matchMedia('(max-width:850px)');
  function measureInsets(){
    const app=$('market-app');
    if(!mobile.matches){camera.insets={top:0,bottom:0};return;}
    const head=document.querySelector<HTMLElement>('.market-header')?.offsetHeight??0;
    app.style.setProperty('--toolbar-top',`${head}px`);
    const bar=document.querySelector<HTMLElement>('.market-toolbar');
    const top=head+(bar?.offsetHeight??0);
    camera.insets={top,bottom:0};
    app.style.setProperty('--head-h',`${top}px`);
  }
  measureInsets();
  const fitAll=()=>{measureInsets();camera.fit(commercial);};
  window.addEventListener('resize',measureInsets);
  // Tocar el logo recentra el plano (no recarga la página).
  document.querySelector('.market-header .brand-logo')?.addEventListener('click',e=>{e.preventDefault();clearSector(false);fitAll();});
  // Aviso de gestos (solo móvil): se va al primer toque o a los 5 s.
  const hint=document.getElementById('map-hint');
  const hideHint=()=>{if(hint&&!hint.classList.contains('gone')){hint.classList.add('gone');setTimeout(()=>hint.remove(),450);}};
  svg.addEventListener('pointerdown',hideHint,{once:true});setTimeout(hideHint,5000);
  // Buscador de rubros/puestos (móvil): botón pequeño que abre una hoja con la lista.
  const panel=document.getElementById('sector-panel'),qInput=document.getElementById('sector-q') as HTMLInputElement|null;
  function libresPorSector(){
    const libres=new Map<string,number>(),total=new Map<string,number>();
    for(const p of puestos){if(!geometry[p.codigo])continue;total.set(p.sector_id,(total.get(p.sector_id)??0)+1);if(p.estado==='disponible')libres.set(p.sector_id,(libres.get(p.sector_id)??0)+1);}
    return {libres,total};
  }
  function renderSectorList(){
    const list=document.getElementById('sector-list');if(!list)return;
    const q=normal(qInput?.value??''),current=$<HTMLSelectElement>('map-sector').value;
    const {libres,total}=libresPorSector();
    const items:string[]=[];
    if(q){
      const hits=puestos.filter(p=>geometry[p.codigo]&&normal(p.codigo).startsWith(q)).slice(0,6);
      for(const p of hits)items.push(`<li class="code-hit"><button type="button" data-puesto="${esc(p.id)}"><i style="background:${esc(sectores.get(p.sector_id)?.color??'#ccc')}"></i><span class="grow">Puesto ${esc(p.codigo)} · ${esc(shortName(sectores.get(p.sector_id)?.nombre??''))}</span><small>${esc(estadoCorto(p))}</small></button></li>`);
    }
    if(!q)items.push(`<li><button type="button" data-sector="" aria-current="${current===''}"><i style="background:linear-gradient(135deg,#2fa35a 50%,#dc4b43 50%)"></i><span class="grow">Todo el mercado</span></button></li>`);
    for(const s of sectores.values()){
      if(!total.get(s.id))continue;
      if(q&&!normal(shortName(s.nombre)).includes(q)&&!normal(s.nombre).includes(q))continue;
      const n=libres.get(s.id)??0;
      items.push(`<li><button type="button" data-sector="${esc(s.id)}" aria-current="${s.id===current}"><i style="background:${esc(s.color)}"></i><span class="grow">${esc(shortName(s.nombre))}</span><small class="${n?'':'none'}">${n?`${n} disponibles`:'agotado'}</small></button></li>`);
    }
    list.innerHTML=items.join('')||'<li class="empty">No se encontró ningún rubro ni puesto.</li>';
  }
  function openPanel(){if(!panel)return;panel.hidden=false;if(qInput)qInput.value='';renderSectorList();setTimeout(()=>qInput?.focus(),60);}
  function closePanel(){if(panel)panel.hidden=true;}
  document.getElementById('sector-search-btn')?.addEventListener('click',openPanel);
  document.getElementById('sector-close')?.addEventListener('click',closePanel);
  panel?.addEventListener('click',e=>{if(e.target===panel)closePanel();});
  qInput?.addEventListener('input',renderSectorList);
  document.getElementById('sector-list')?.addEventListener('click',e=>{
    const b=(e.target as Element).closest<HTMLButtonElement>('button');if(!b)return;
    closePanel();
    if(b.dataset.puesto){detail(b.dataset.puesto,true);return;}
    const sel=$<HTMLSelectElement>('map-sector');sel.value=b.dataset.sector??'';
    if(!sel.value){clearSector(true);return;}
    sel.dispatchEvent(new Event('change'));
  });
  function syncSectorTag(){
    const tag=document.getElementById('active-sector');if(!tag)return;
    const s=sectores.get($<HTMLSelectElement>('map-sector').value);
    tag.hidden=!s;
    if(s)tag.innerHTML=`<i style="background:${esc(s.color)}"></i>${esc(shortName(s.nombre))}`;
    requestAnimationFrame(measureInsets);
  }
  function clearSector(refit:boolean){
    const sel=$<HTMLSelectElement>('map-sector');if(!sel.value){if(refit)fitAll();return;}
    sel.value='';selected='';$('map-detail').hidden=true;filters();syncSectorTag();if(refit)fitAll();
  }
  document.getElementById('active-sector')?.addEventListener('click',()=>clearSector(true));
  function message(text=''){ $('map-message').textContent=text;$('map-message').hidden=!text; }
  function matches(p:Puesto){
    const q=normal($<HTMLInputElement>('map-search').value),sector=$<HTMLSelectElement>('map-sector').value;
    return (!state||(state==='ocupado'?p.estado==='vendido':p.estado===state))&&(!sector||p.sector_id===sector)&&(!q||normal(p.codigo).includes(q)||normal(sectores.get(p.sector_id)?.nombre??'').includes(q));
  }
  function filters(){let count=0;for(const p of puestos){const match=matches(p);if(match&&geometry[p.codigo])count++;nodes.get(p.id)?.classList.toggle('dimmed',!match);}$('visible-map-count').textContent=`${count} de ${puestos.filter(p=>geometry[p.codigo]).length} puestos`;$('map-detail').hidden=!selected;}
  function lod(){const scale=Math.hypot(svg.getScreenCTM()?.a??1,svg.getScreenCTM()?.b??0);nodes.forEach((node)=>{const w=Number(node.dataset.width);node.classList.toggle('code-hidden',w*scale<23);});document.getElementById('map-rubros')?.classList.toggle('rubros-off',scale>=0.82);}
  camera.onFrame=lod;
  const canManage=()=>admin;
  function renderActions(p:Puesto){
    const box=document.getElementById('detail-actions');if(!box)return;
    // "Separar" y "Bloquear" se ocultan del plano por pedido del cliente.
    const open:('separar'|'liberar')[]=p.estado==='separado'?['liberar']:[];
    const adminExtra=provider.role==='admin'&&!esServicio(p.codigo)?acciones(p,'admin','').filter(a=>needsMotivo.has(a)&&a!=='bloquear'):[];
    box.innerHTML=open.map(a=>`<button type="button" data-kind="open" data-action="${a}" class="detail-action-btn">${actionLabel[a]}</button>`).join('')
      +adminExtra.map(a=>`<button type="button" data-kind="admin" data-action="${a}" class="detail-action-btn warn">${actionLabel[a]}</button>`).join('')
      +(provider.role==='admin'?`<label class="detail-assign">Mover a sector<select id="assign-sector-select"><option value="">—</option>${[...sectores.values()].map(s=>`<option value="${esc(s.id)}" ${s.id===p.sector_id?'selected':''}>${esc(shortName(s.nombre))}</option>`).join('')}</select></label>`:'')
      +`<div id="action-confirm" class="action-confirm" hidden><input id="action-motivo" type="text" placeholder="Motivo (obligatorio)" /><button type="button" id="action-confirm-go">Confirmar</button><button type="button" id="action-confirm-cancel">Cancelar</button></div>`
      +`<p id="action-error" class="action-error" hidden></p>`;
    const confirmBox=document.getElementById('action-confirm') as HTMLElement;
    const motivoInput=document.getElementById('action-motivo') as HTMLInputElement;
    const errorBox=document.getElementById('action-error') as HTMLElement;
    const showError=(msg:string)=>{errorBox.textContent=msg;errorBox.hidden=false;};
    const runOpen=async(action:'separar'|'liberar')=>{
      errorBox.hidden=true;
      try{ await provider.openChange([p],action); }
      catch(e){ showError(e instanceof Error?e.message:'No se pudo completar la acción.'); }
    };
    const runAdmin=async(action:Accion,motivo:string)=>{
      errorBox.hidden=true;
      try{ await provider.change([p],action,motivo); confirmBox.hidden=true; }
      catch(e){ showError(e instanceof Error?e.message:'No se pudo completar la acción.'); }
    };
    box.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn=>btn.addEventListener('click',()=>{
      const action=btn.dataset.action!,kind=btn.dataset.kind;
      errorBox.hidden=true;
      if(kind==='open'){ void runOpen(action as 'separar'|'liberar'); return; }
      confirmBox.hidden=false; motivoInput.value=''; motivoInput.focus();
      document.getElementById('action-confirm-go')!.onclick=()=>void runAdmin(action as Accion,motivoInput.value);
    }));
    const cancelBtn=document.getElementById('action-confirm-cancel');
    if(cancelBtn) cancelBtn.onclick=()=>{confirmBox.hidden=true;errorBox.hidden=true;};
    const sectorSelect=document.getElementById('assign-sector-select') as HTMLSelectElement|null;
    if(sectorSelect) sectorSelect.addEventListener('change',async()=>{
      const sectorId=sectorSelect.value;if(!sectorId||sectorId===p.sector_id)return;
      const motivo=prompt('Motivo del cambio de sector:')??'';
      if(!motivo.trim()){sectorSelect.value=p.sector_id;return;}
      try{ await provider.assign([{id:p.id,sector_id:sectorId,version:p.version}],motivo); }
      catch(e){ showError(e instanceof Error?e.message:'No se pudo reasignar el sector.'); sectorSelect.value=p.sector_id; }
    });
  }
  function detail(id:string,zoom=false){
    const p=puestos.find(p=>p.id===id);if(!p)return;
    if(!canManage()&&(p.estado==='vendido'||p.estado==='bloqueado')){
      selected='';nodes.forEach(n=>n.classList.remove('selected'));
      $('map-detail').hidden=true;
      for(const field of ['detail-code','detail-rubro','detail-status','detail-price'])$(field).textContent='';
      if(zoom){const r=geometry[p.codigo];if(r)camera.fit({x:r.x-110,y:r.y-110,w:r.w+220,h:r.h+220});message('Este puesto no está disponible.');}
      return;
    }
    selected=id;nodes.forEach((n,key)=>n.classList.toggle('selected',key===id));
    const t=tipoDePuesto(p.codigo), ubic=p.precio!==null?ubicacionPuesto(t.cat,p.precio):'';
    $('detail-code').textContent=p.codigo;
    $('detail-rubro').textContent=sectores.get(p.sector_id)?.nombre??'';
    $('detail-tipo').textContent=`${t.cat} · ${t.area} m² (${t.dim})`;
    const statusEl=$('detail-status');statusEl.textContent=stateLabel[p.estado];statusEl.className=`detail-badge estado-${p.estado}`;
    const ubicEl=$('detail-ubic');
    if(ubic){ubicEl.textContent=ubic;ubicEl.hidden=false;ubicEl.classList.toggle('premium',ubic==='Esquina'||ubic==='Isla'||ubic==='Entrada');}
    else ubicEl.hidden=true;
    $('detail-price').textContent=money(p.precio);$('map-detail').hidden=false;
    $('detail-finance').innerHTML=financeHTML(p);
    if(canManage())renderActions(p);
    if(zoom){const r=geometry[p.codigo];if(r)camera.fit({x:r.x-110,y:r.y-110,w:r.w+220,h:r.h+220});}
  }
  let washDrawn=false;
  function drawSectorWash(data:Snapshot){
    if(washDrawn)return; // Los contornos no cambian en vivo; se dibujan una sola vez.
    const wash=document.getElementById('map-sector-wash');if(!wash)return;
    const parts:string[]=[];
    for(const s of data.sectores){
      const polys=s.contorno as unknown as number[][][];
      if(!Array.isArray(polys)||!polys.length)continue;
      for(const ring of polys){
        if(!Array.isArray(ring)||ring.length<3)continue;
        const points=ring.map(pt=>`${pt[0]},${pt[1]}`).join(' ');
        parts.push(`<polygon points="${esc(points)}" fill="${esc(s.color)}"/>`);
      }
    }
    if(parts.length){wash.innerHTML=parts.join('');washDrawn=true;}
  }
  function render(data:Snapshot){
    puestos=data.puestos.map(comoSeMuestra);sectores=new Map(data.sectores.map(s=>[s.id,s]));
    drawSectorWash(data);
    const selector=$<HTMLSelectElement>('map-sector'),previous=selector.value;
    selector.innerHTML='<option value="">Todos los sectores</option>'+data.sectores.map(s=>`<option value="${esc(s.id)}">${esc(shortName(s.nombre))}</option>`).join('');selector.value=previous;
    // Los contadores cuentan solo los puestos que existen en el plano (DWG 5-DIC):
    // los que siguen en la base sin ubicación física no se suman.
    const enPlano=puestos.filter(p=>geometry[p.codigo]);
    $('count-free').textContent=String(enPlano.filter(p=>p.estado==='disponible').length);
    $('count-occupied').textContent=String(enPlano.filter(p=>p.estado==='vendido').length);
    const cBlocked=document.getElementById('count-blocked');if(cBlocked)cBlocked.textContent=String(enPlano.filter(p=>p.estado==='bloqueado').length);
    $('count-total').textContent=String(enPlano.length);
    const fFree=document.getElementById('f-free'),fOcc=document.getElementById('f-occ');
    if(fFree)fFree.textContent=$('count-free').textContent;const fBlk=document.getElementById('f-blocked');if(fBlk)fBlk.textContent=cBlocked?.textContent??'';if(fOcc)fOcc.textContent=$('count-occupied').textContent;
    $('market-stalls').replaceChildren();nodes.clear();
    for(const p of puestos){
      const r=geometry[p.codigo];if(!r)continue;
      const n=document.createElementNS('http://www.w3.org/2000/svg','g');
      n.classList.add('map-unit',p.estado);n.dataset.id=p.id;n.dataset.code=p.codigo;n.dataset.width=String(r.w);n.setAttribute('role','button');n.setAttribute('tabindex','0');n.setAttribute('aria-label',`${p.codigo}, ${sectores.get(p.sector_id)?.nombre}, ${stateLabel[p.estado]}`);
      const text=p.codigo;
      n.innerHTML=`<title>${esc(p.codigo)} · ${esc(sectores.get(p.sector_id)?.nombre)} · ${esc(stateLabel[p.estado])}</title><rect x="${r.x+.35}" y="${r.y+.35}" width="${r.w-.7}" height="${r.h-.7}" rx=".45"/><text x="${r.x+r.w/2}" y="${r.y+r.h/2}" font-size="${Math.min(5,r.w/(text.length*.65))}">${esc(text)}</text>`;
      nodes.set(p.id,n);$('market-stalls').append(n);
    }
    // La imagen de fondo ya trae los rótulos de sector impresos; no se dibujan
    // rótulos propios encima (duplicaban el texto y ensuciaban la vista).
    if(selected)detail(selected);filters();lod();
    if(!initialized){measureInsets();camera.fit(initialView,false);initialized=true;}
    if(admin&&nodes.size!==puestos.length)message(`${puestos.length-nodes.size} puestos de la base sin ubicación en el plano.`);
  }
  function closeDetail(){selected='';$('map-detail').hidden=true;nodes.forEach(n=>n.classList.remove('selected'));message();}
  svg.addEventListener('click',e=>{if(camera.suppressClick)return;const n=(e.target as Element).closest<SVGGElement>('[data-id]');if(n)detail(n.dataset.id!);else if(!$('map-detail').hidden)closeDetail();});
  svg.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){const n=(e.target as Element).closest<SVGGElement>('[data-id]');if(n){e.preventDefault();detail(n.dataset.id!);}}});
  function search(){const q=normal($<HTMLInputElement>('map-search').value);if(!q)return;const exact=puestos.find(p=>normal(p.codigo)===q||p.codigo.split('-')[1]===q);if(exact){message();detail(exact.id,true);return;}const found=puestos.filter(matches).map(p=>geometry[p.codigo]).filter(Boolean);if(found.length){message();camera.fit(bounds(found));}else message('No se encontró ese puesto. Prueba con su código o sector.');}
  $('search-go').addEventListener('click',search);$('map-search').addEventListener('input',()=>{message();filters();});$('map-search').addEventListener('keydown',e=>{if((e as KeyboardEvent).key==='Enter')search();});
  $('map-sector').addEventListener('change',()=>{filters();syncSectorTag();measureInsets();const found=puestos.filter(matches).map(p=>geometry[p.codigo]).filter(Boolean);if(found.length)camera.fit(bounds(found));});
  document.querySelectorAll<HTMLButtonElement>('[data-state]').forEach(b=>b.addEventListener('click',()=>{state=b.dataset.state!;document.querySelectorAll('[data-state]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));filters();}));
  $('market-plus').addEventListener('click',()=>camera.zoom(.65));$('market-minus').addEventListener('click',()=>camera.zoom(1.5));$('market-fit').addEventListener('click',fitAll);
  $('reset-map').addEventListener('click',()=>{$<HTMLInputElement>('map-search').value='';$<HTMLSelectElement>('map-sector').value='';state='';selected='';document.querySelectorAll<HTMLElement>('[data-state]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.state==='')));message();filters();camera.fit({x:20,y:120,w:3330,h:1400});});
  $('close-map-detail').addEventListener('click',closeDetail);
  window.addEventListener('keydown',e=>{if(e.key==='Escape')$('close-map-detail').click();});
  camera.fit(initialView,false);
  function refreshAccountUI(){
    const badge=document.getElementById('account-badge');
    const trigger=document.getElementById('admin-login-trigger');
    const isAdmin=provider.role==='admin';
    if(badge){ badge.hidden=!isAdmin;
      if(isAdmin){ const nameEl=document.getElementById('account-name'); if(nameEl) nameEl.textContent=`${provider.nombre||'Cuenta'} · ${roleLabel[provider.role]}`; }
    }
    if(trigger) trigger.hidden=isAdmin;
    if(selected) detail(selected);
  }
  if(admin){
    const loginPanel=document.getElementById('login-panel');
    const loginForm=document.getElementById('login-form') as HTMLFormElement|null;
    const loginError=document.getElementById('login-error');
    document.getElementById('admin-login-trigger')?.addEventListener('click',()=>{ if(loginPanel) loginPanel.hidden=false; });
    document.getElementById('login-cancel')?.addEventListener('click',()=>{ if(loginPanel) loginPanel.hidden=true; });
    loginForm?.addEventListener('submit',async e=>{
      e.preventDefault();
      const email=(document.getElementById('login-email') as HTMLInputElement).value.trim();
      const password=(document.getElementById('login-password') as HTMLInputElement).value;
      const submitBtn=loginForm.querySelector('button[type=submit]') as HTMLButtonElement;
      submitBtn.disabled=true; if(loginError) loginError.hidden=true;
      try{ await provider.login(email,password); if(loginPanel) loginPanel.hidden=true; refreshAccountUI(); }
      catch(err){ if(loginError){loginError.textContent=err instanceof Error?err.message:'No se pudo iniciar sesión.';loginError.hidden=false;} }
      finally{ submitBtn.disabled=false; }
    });
    document.getElementById('account-logout')?.addEventListener('click',async()=>{ await provider.logout(); refreshAccountUI(); });
    refreshAccountUI();
  }
  await provider.start({snapshot:render,change:p=>{const index=puestos.findIndex(x=>x.id===p.id);if(index>=0)puestos[index]=p;render({puestos,sectores:[...sectores.values()]});},connection:(state,text)=>{
    $('map-connection').textContent=state==='ready'?'Disponibilidad actualizada':'Actualizando…';
    $('map-loading').hidden=state==='ready'||initialized;
    if(state==='error'||text)message(text??'No se pudo actualizar la disponibilidad.');else if(state==='ready')message();
  }});
}
