"""Importacion de COMPRADORES desde "ANEXO I - COMPRADORES*.xlsx" (hoja COMPRADORES).

Genera (fuera de git, datos personales):
  supabase/privado/import_compradores.sql   -> pegar en Supabase > SQL Editor (una transaccion)
  supabase/privado/reporte_compradores.md   -> lo que se corrigio o falta revisar

Reglas (decisiones del usuario 2026-12-20):
  * numeracion propia: "12-C" -> n_orden 12, tipo_socio COMPRADOR;
  * dos personas en una fila: si estan casados, la segunda es el conyuge; si no, co-comprador
    (ambos firman el contrato);
  * sin cuotas (N. CUOTAS vacio) -> forma_pago CONTADO;
  * el coeficiente del Excel NO se importa (sale del area del puesto, reglamento);
  * la fecha limite del 2.o 20% NO se importa: se calcula al emitir (firma + 3 meses);
  * estado civil plural ("CASADOS", "SOLTEROS") no dice el genero de la persona: queda vacio
    para que el editor lo elija (los documentos se bloquean hasta completarlo).

Uso: python scripts/prepare-compradores.py
"""
import datetime as dt
import glob
import re
import sys
from pathlib import Path

import openpyxl

COL = {  # columnas de la hoja COMPRADORES (fila 6 en adelante)
    'orden': 'A', 'nombre': 'B', 'dni': 'C', 'copia': 'D', 'nac': 'E', 'cad': 'F', 'tel': 'G', 'dir': 'H',
    'civil': 'I', 'ciudad': 'J', 'distrito': 'K', 'rubro': 'L', 'status': 'M', 'tipo': 'N', 'constancia': 'O',
    'dep20': 'P', 'fdep': 'Q', 'firma': 'R', 'notaria': 'S', 'desc': 'AP', 'anticipado': 'AR', 'c20': 'AT',
    'm20': 'AU', 'cuotas': 'AX', 'inicio': 'AY',
}
LOCALES = [('T', 'AJ'), ('W', 'AK'), ('Z', 'AL'), ('AC', 'AM'), ('AF', 'AN')]
CIVILES = {'SOLTERO', 'SOLTERA', 'CASADO', 'CASADA', 'CONVIVIENTE', 'DIVORCIADO', 'DIVORCIADA', 'VIUDO', 'VIUDA'}

archivo = glob.glob('ANEXO I - COMPRADORES*.xlsx')
if len(archivo) != 1:
    sys.exit(f'Se esperaba 1 archivo "ANEXO I - COMPRADORES*.xlsx", hay {len(archivo)}')
ws = openpyxl.load_workbook(archivo[0], data_only=True)['COMPRADORES']
notas_rep = []


def cell(r, k):
    v = ws[f'{COL.get(k, k)}{r}'].value
    return v.strip() if isinstance(v, str) else v


def dos(v):
    """'A y B' / 'A Y B' / 'A ; B' / 'A/ B' -> [A, B]."""
    if v is None:
        return []
    if not isinstance(v, str):
        return [v]
    return [x.strip() for x in re.split(r'\s+[yY]\s+|\s*;\s*|\s*/\s*', v.strip()) if x.strip()]


def dni(v, quien, n):
    if v is None:
        return None
    t = str(int(v)) if isinstance(v, float) else str(v).strip().upper()
    if re.fullmatch(r'O\d{7}', t):  # letra O en vez de cero
        notas_rep.append(f'{n}: DNI de {quien} "{t}" empezaba con la letra O; se importa con cero.')
        t = '0' + t[1:]
    if isinstance(v, float) and len(t) == 7:
        t = '0' + t
    if not (re.fullmatch(r'\d{8}', t) or re.fullmatch(r'[A-Z0-9]{9,12}', t)):
        notas_rep.append(f'{n}: DNI de {quien} "{t}" no es válido; queda vacío.')
        return None
    return t


def fecha(v):
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    if isinstance(v, str):
        m = re.fullmatch(r'(\d{1,2})/(\d{1,2})/(\d{4})', v.strip())
        if m:
            return f'{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}'
    return None


def num(v):
    return float(v) if isinstance(v, (int, float)) else 0.0


def sql(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(round(v, 2)) if isinstance(v, float) else str(v)
    return "'" + str(v).replace("'", "''") + "'"


compradores = []
for r in range(6, ws.max_row + 1):
    orden = cell(r, 'orden')
    if not isinstance(orden, str) or not re.fullmatch(r'\d+-C', orden):
        continue
    n = int(orden[:-2])
    nombres = [re.sub(r'\s+', ' ', x).upper() for x in dos(cell(r, 'nombre'))]
    dnis = dos(cell(r, 'dni'))
    nacs, cads = dos(cell(r, 'nac')), dos(cell(r, 'cad'))
    civil = (cell(r, 'civil') or '').upper()
    if len(nombres) > 2:
        sys.exit(f'{orden}: más de dos personas en el nombre')
    casados = civil.startswith('CASAD')
    segundo = nombres[1] if len(nombres) == 2 else None
    dni1 = dni(dnis[0] if dnis else None, nombres[0], orden)
    dni2 = dni(dnis[1] if len(dnis) > 1 else None, segundo, orden) if segundo else None
    if civil in CIVILES and not segundo:
        estado = civil
    elif civil == 'CASADO' and segundo:
        estado = 'CASADO'
    else:
        estado = None
        notas_rep.append(f'{orden}: estado civil "{civil}" de dos personas; elegir en la ficha el de {nombres[0]}.')
    cad = cads[0] if cads else None
    no_caduca = isinstance(cad, str) and 'NO CADUCA' in cad.upper()
    locales = []
    for cc, cp in LOCALES:
        cod = ws[f'{cc}{r}'].value
        if cod:
            locales.append((str(cod).strip().upper().replace(' ', ''), num(ws[f'{cp}{r}'].value)))
    contado = not cell(r, 'cuotas')
    obs = []
    for k, et in (('constancia', 'Constancia de separación firmada'), ('dep20', 'Depósito del 20%'),
                  ('fdep', 'Fecha de depósito'), ('notaria', 'Notaría')):
        v = cell(r, k)
        if v not in (None, ''):
            obs.append(f'{et}: {v.date().strftime("%d/%m/%Y") if isinstance(v, dt.datetime) else v}')
    firma = fecha(cell(r, 'firma'))
    if firma:
        obs.append(f'Firma de contrato (Excel): {firma[8:]}/{firma[5:7]}/{firma[:4]}')
    if num(cell(r, 'status')) != num(cell(r, 'anticipado')):
        notas_rep.append(f'{orden}: aportación ({num(cell(r, "status")):,.0f}) distinta del pago anticipado ({num(cell(r, "anticipado")):,.0f}).')
    compradores.append(dict(
        n_orden=n, tipo_socio='COMPRADOR', nombre=nombres[0], dni=dni1, copia_dni=(cell(r, 'copia') or '').upper() == 'SI',
        fecha_nacimiento=fecha(nacs[0] if nacs else None), dni_caducidad=None if no_caduca else fecha(cad),
        dni_no_caduca=no_caduca, telefono=str(int(cell(r, 'tel'))) if isinstance(cell(r, 'tel'), float) else cell(r, 'tel'),
        direccion=re.sub(r'\s+', ' ', cell(r, 'dir') or '').upper() or None, estado_civil=estado,
        conyuge_nombre=segundo if segundo and casados else None, conyuge_dni=dni2 if segundo and casados else None,
        cocomprador_nombre=segundo if segundo and not casados else None, cocomprador_dni=dni2 if segundo and not casados else None,
        ciudad=(cell(r, 'ciudad') or 'LIMA').upper(), distrito=(cell(r, 'distrito') or '').upper() or None,
        rubro=(cell(r, 'rubro') or '').upper() or None,
        tipo_comprador='INVERSOR' if (cell(r, 'tipo') or '').upper().startswith('INVERS') else 'COMERCIANTE',
        aporte=num(cell(r, 'status')), descuento=num(cell(r, 'desc')), pago_anticipado=num(cell(r, 'anticipado')),
        contrato_10=num(cell(r, 'c20')), pago_3_meses=num(cell(r, 'm20')),
        n_cuotas=int(cell(r, 'cuotas')) if not contado else None, inicio_cuotas=fecha(cell(r, 'inicio')) if not contado else None,
        separacion_monto=num(cell(r, 'status')) or None, forma_pago='CONTADO' if contado else 'CUOTAS',
        observaciones=' | '.join(obs) or None, _locales=locales, _firmado=bool(firma), _orden=orden,
    ))
    if estado is None and not segundo:
        pass
    if fecha(cad) and fecha(cad) < dt.date.today().isoformat() and not no_caduca:
        notas_rep.append(f'{orden}: DNI vencido ({fecha(cad)}).')

# mismos datos personales en dos filas (posible duplicado)
vistos = {}
for c in compradores:
    clave = (c['fecha_nacimiento'], c['telefono'], c['direccion'])
    if clave in vistos:
        notas_rep.append(f'{vistos[clave]} y {c["_orden"]}: misma fecha de nacimiento, teléfono y dirección (¿duplicado o mellizos?).')
    vistos[clave] = c['_orden']

cols = [k for k in compradores[0] if not k.startswith('_')]
L = ['-- Importacion de COMPRADORES (generado por scripts/prepare-compradores.py). Datos personales: no subir a git.',
     '-- Requiere la migracion 202612200001_compradores.sql. Una sola transaccion: si algo falla, no cambia nada.',
     'begin;', '',
     'do $$ begin',
     "  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'socios' and column_name = 'forma_pago') then",
     "    raise exception 'Falta aplicar la migracion 202612200001_compradores.sql. No se cambio nada.';",
     '  end if;',
     "  if exists (select 1 from public.socios where tipo_socio = 'COMPRADOR') then",
     "    raise exception 'Ya hay compradores en la matriz: esta importacion es solo para la carga inicial. No se cambio nada.';",
     '  end if;',
     'end $$;', '',
     'create temp table _c (' + ', '.join(f'{k} text' for k in cols) + ') on commit drop;',
     'insert into _c values']
L.append(',\n'.join('  (' + ', '.join(sql(c[k]) for k in cols) + ')' for c in compradores) + ';')
L += ['',
      'insert into public.socios (' + ', '.join(cols) + ')',
      'select ' + ', '.join(
          f'{k}::{t}' for k, t in [(k, {'n_orden': 'integer', 'copia_dni': 'boolean', 'dni_no_caduca': 'boolean',
                                        'fecha_nacimiento': 'date', 'dni_caducidad': 'date', 'inicio_cuotas': 'date',
                                        'n_cuotas': 'smallint', 'aporte': 'numeric', 'descuento': 'numeric',
                                        'pago_anticipado': 'numeric', 'contrato_10': 'numeric', 'pago_3_meses': 'numeric',
                                        'separacion_monto': 'numeric'}.get(k, 'text')) for k in cols]) + ' from _c;', '',
      '-- locales: el puesto debe existir y no ser de otro socio (si no, falla y no cambia nada)',
      'insert into public.socio_locales (socio_id, orden, puesto_codigo, precio) values']
filas_loc = []
for c in compradores:
    for i, (cod, precio) in enumerate(c['_locales'], 1):
        filas_loc.append(f"  ((select id from public.socios where tipo_socio = 'COMPRADOR' and n_orden = {c['n_orden']}), {i}, {sql(cod)}, {precio})")
L.append(',\n'.join(filas_loc) + ';')
firmados = [c['n_orden'] for c in compradores if c['_firmado']]
L += ['', '-- contrato firmado segun la columna FIRMA DE CONTRATO del Excel',
      'insert into public.socio_firmas (socio_id, contrato_firmado)',
      "select id, n_orden = any(array[" + ', '.join(map(str, firmados)) + "]) from public.socios where tipo_socio = 'COMPRADOR';", '',
      'commit;', '',
      "select count(*) as compradores_importados, (select count(*) from public.socio_locales l join public.socios s on s.id = l.socio_id"
      " where s.tipo_socio = 'COMPRADOR') as locales from public.socios where tipo_socio = 'COMPRADOR';"]
Path('supabase/privado/import_compradores.sql').write_text('\n'.join(L) + '\n', encoding='utf8')

rep = ['# Importación de compradores', '', f'Archivo: {archivo[0]}', f'Compradores: {len(compradores)} · locales: {len(filas_loc)}'
       f' · al contado: {sum(c["forma_pago"] == "CONTADO" for c in compradores)} · con contrato firmado: {len(firmados)}', '',
       '## Revisar', ''] + [f'- {x}' for x in notas_rep]
Path('supabase/privado/reporte_compradores.md').write_text('\n'.join(rep) + '\n', encoding='utf8')
print(f'compradores={len(compradores)} locales={len(filas_loc)} notas={len(notas_rep)}')
