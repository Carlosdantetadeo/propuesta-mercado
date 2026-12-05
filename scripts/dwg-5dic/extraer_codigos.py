import pickle,re,math,collections,csv
rows=pickle.load(open('texts.pkl','rb'))
ar=[r for r in rows if r[0]=='AR_TEXTO' and r[1]]
pre=[r for r in ar if re.fullmatch(r'[AVSC]-',r[1])]
num=[r for r in ar if re.fullmatch(r'\d{1,4}',r[1])]
codes=collections.defaultdict(list); bad=[]
for p in pre:
    h=p[4]
    cand=[n for n in num if 0<n[2]-p[2]<3*h and abs(n[3]-p[3])<0.4*h and abs(n[4]-h)<0.05]
    if not cand: bad.append(p); continue
    n=min(cand,key=lambda n:n[2]-p[2])
    codes[p[1]+n[1]].append((p,n))
print('codes',len(codes),'bad',len(bad),[ (c,[(round(a[0][2],1),round(a[0][3],1)) for a in v]) for c,v in codes.items() if len(v)>1])
src=list(csv.DictReader(open(r'C:/Users/berna/OneDrive/Escritorio/PROYECTOS/Propuesta mercado/docs/mercado/puestos-extraidos.csv',encoding='utf-8-sig')))
S1=set(r['codigo'] for r in src); S2=set(codes)
k=lambda c:int(c.split('-')[1])
print('both',len(S1&S2),'solo csv',sorted(S1-S2,key=k),'solo dwg',sorted(S2-S1,key=k))
pickle.dump(dict(codes),open('codes.pkl','wb'))
