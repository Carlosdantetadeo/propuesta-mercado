"""Migra la matriz "ANEXO I SOCIO A, B Y C OFICIAL.xlsx" a Supabase (tablas de
supabase/migrations/202612180001_matriz_socios.sql) y genera un reporte de
inconsistencias para revision humana.

Salidas (ambas con datos personales -> supabase/privado/, ignorado por git; el
repositorio es PUBLICO):
  supabase/privado/import_matriz_socios.sql
  supabase/privado/reporte_matriz.md

Nada se corrige en silencio: toda limpieza o diferencia queda en el reporte.
Los montos derivados no se importan; la base los recalcula con la formula del
SIMULADOR. El reporte compara ese calculo con lo que dice el Excel.

Uso:  python scripts/prepare-matriz-socios.py [ruta.xlsx] [tabla_mercado.md]
"""
import collections
import datetime as dt
import hashlib
import json
import re
import sys
from pathlib import Path

import openpyxl
from openpyxl.utils import column_index_from_string as ci

XLSX = Path(sys.argv[1] if len(sys.argv) > 1 else 'ANEXO I SOCIO A, B Y C OFICIAL.xlsx')
TABLA = Path(sys.argv[2] if len(sys.argv) > 2 else
             'trabajo JOHANA mejorado/TABLA_DE_MERCADO_1028_actualizado_17-12.md')
OUT = Path('supabase/privado')
TEA, DESG, PORTES = 0.17, 0.0005, 10.0
TZ = '-05'  # America/Lima

# Columnas de la hoja "SOCIOS Y COMPRADORES A, B Y C" (fila 3 = cabecera, datos desde 6)
LOCAL_COLS = [('AC', 'AD', 'AE', 'AV'), ('AF', 'AG', 'AH', 'AW'), ('AI', 'AJ', 'AK', 'AX'),
              ('AL', 'AM', 'AN', 'AY'), ('AO', 'AP', 'AQ', 'AZ'), ('AR', 'AS', 'AT', 'BA')]
ESTADOS_CIVILES = {'SOLTERO', 'SOLTERA', 'CASADO', 'CASADA', 'CONVIVIENTE', 'DIVORCIADO',
                   'DIVORCIADA', 'VIUDO', 'VIUDA'}

obs = collections.defaultdict(list)   # n_orden -> [(categoria, detalle)]
globales = []


def flag(n, cat, msg):
    obs[n].append((cat, msg))


def txt(v):
    if v is None:
        return None
    s = re.sub(r'\s+', ' ', str(v)).strip()
    return s or None


def num(v):
    if v in (None, ''):
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).replace(',', '').replace('$', '').strip())
    except ValueError:
        return None


def si(v):
    return (txt(v) or '').upper() in ('SI', 'SÍ', 'OK', 'X')


def fecha(v, n, campo):
    if v in (None, ''):
        return None
    if isinstance(v, dt.datetime):
        return v.date()
    s = txt(v)
    d = re.sub(r'\D', '', s)
    for fmt, src in (('%d/%m/%Y', s), ('%d-%m-%Y', s), ('%d%m%Y', d)):
        try:
            return dt.datetime.strptime(src, fmt).date()
        except ValueError:
            pass
    flag(n, 'Fecha', f'{campo}: no se pudo leer "{s}" (queda vacía)')
    return None


def norm_codigo(raw):
    m = re.match(r'^([A-Za-z]+)\s*-?\s*(\d+)$', (txt(raw) or ''))
    return f'{m.group(1).upper()}-{int(m.group(2))}' if m else None


def cuota(monto, n):
    if not monto or not n or monto <= 0:
        return 0.0
    tem = (1 + TEA) ** (1 / 12) - 1
    return round(monto * tem / (1 - (1 + tem) ** -n) + monto * DESG + PORTES, 2)


def q(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(round(v, 6)) if isinstance(v, float) else str(v)
    if isinstance(v, dt.date):
        return f"'{v.isoformat()}'"
    return "'" + str(v).replace("'", "''") + "'"


def tokens(nombre):
    return {t for t in re.sub(r'[^A-ZÑ ]', ' ', (nombre or '').upper()).split() if len(t) > 2}


# ------------------------------------------------------------------ inventario
inventario = {}
if TABLA.exists():
    for line in TABLA.read_text(encoding='utf-8').splitlines():
        if not line.startswith('|'):
            continue
        p = [x.strip() for x in line.strip('|').split('|')]
        cod = norm_codigo(p[0]) if p else None
        if cod and len(p) >= 7:
            inventario[cod] = {'status': p[4].upper(), 'nombre': f'{p[5]} {p[6]}'.strip()}
else:
    globales.append(f'No se encontró {TABLA}: no se cruzaron los puestos con el inventario.')

# ------------------------------------------------------------------ lectura
ws = openpyxl.load_workbook(XLSX, data_only=True).worksheets[0]
socios, locales, firmas = [], [], []
dueno_puesto = {}
cell = lambda r, L: r[ci(L) - 1]

for r in ws.iter_rows(min_row=6, values_only=True):
    nombre = txt(cell(r, 'G'))
    if not nombre:
        continue
    n = int(cell(r, 'A'))
    nombre = re.sub(r'\s+', ' ', nombre.upper()).strip()
    # dos titulares en la misma celda: "A Y B" / "A - B" (y "dni1 Y dni2" en la columna H)
    partes = [x.strip() for x in re.split(r'\s+Y\s+|\s+-\s+', nombre) if x.strip()]
    # "GARCIA Y GARCIA" es un solo apellido: se separa solo si hay dos DNI o dos nombres completos
    dos_dni = len(re.findall(r'[0-9O]{7,8}', str(cell(r, 'H') or '').upper())) == 2
    nombre2 = partes[1] if len(partes) == 2 and (dos_dni or min(len(x.split()) for x in partes) >= 3) else None
    if len(partes) == 2 and not nombre2:
        partes = [nombre]
    if len(partes) > 2:
        flag(n, 'Dos titulares', f'"{nombre}" tiene más de dos personas (se deja igual)')
    elif nombre2:
        nombre = partes[0]

    # tipo A/B/C
    tipos = [t for t, L in (('A', 'B'), ('B', 'C'), ('C', 'D')) if txt(cell(r, L))]
    tipo = tipos[0] if len(tipos) == 1 else None
    if len(tipos) != 1:
        flag(n, 'Tipo de socio', 'sin tipo A/B/C marcado' if not tipos else f'marcado como {"+".join(tipos)}')

    # DNI
    raw = cell(r, 'H')
    dni_raw = str(int(raw)) if isinstance(raw, float) else (txt(raw) or '')
    dnis = re.findall(r'[0-9O]{7,8}', dni_raw.upper())
    dni2 = None
    if nombre2:
        if len(dnis) == 2:
            dni_raw, dni2 = dnis[0], dnis[1].replace('O', '0').zfill(8)
        else:
            flag(n, 'Dos titulares', f'falta el DNI de {nombre2} (solo hay "{dni_raw}")')
    dni = re.sub(r'[^0-9A-Z]', '', dni_raw.upper())
    if 'O' in dni and re.fullmatch(r'[0-9O]+', dni):
        flag(n, 'DNI', f'"{dni_raw}" tenía la letra O en vez de cero → {dni.replace("O", "0")}')
        dni = dni.replace('O', '0')
    if re.fullmatch(r'\d{5,7}', dni):
        flag(n, 'DNI', f'"{dni_raw}" tiene {len(dni)} dígitos: Excel quitó los ceros iniciales → {dni.zfill(8)} (verificar)')
        dni = dni.zfill(8)
    if not (re.fullmatch(r'\d{8}', dni) or re.fullmatch(r'[A-Z0-9]{9,12}', dni)):
        flag(n, 'DNI', f'"{dni_raw}" no es un DNI válido (queda vacío)')
        dni = None

    # fechas
    nac = fecha(cell(r, 'J'), n, 'Fecha de nacimiento')
    cad_raw = cell(r, 'K')
    no_caduca = (txt(cad_raw) or '').upper().replace(' ', '') == 'NOCADUCA'
    cad = None if no_caduca else fecha(cad_raw, n, 'Caducidad DNI')
    if cad and cad.year < 2000:
        flag(n, 'Caducidad DNI', f'{cad.strftime("%d/%m/%Y")} es imposible (queda vacía)')
        cad = None
    if nac and not (1920 <= nac.year <= 2008):
        flag(n, 'Fecha de nacimiento', f'{nac.strftime("%d/%m/%Y")} fuera de rango (queda vacía)')
        nac = None
    if cad and cad < dt.date(2026, 12, 18):
        flag(n, 'Caducidad DNI', f'DNI vencido el {cad.strftime("%d/%m/%Y")}')

    # teléfono
    tel_raw = txt(cell(r, 'L'))
    tel = re.sub(r'\D', '', str(int(cell(r, 'L'))) if isinstance(cell(r, 'L'), float) else (tel_raw or ''))
    if tel_raw and not re.fullmatch(r'9\d{8}', tel):
        flag(n, 'Teléfono', f'"{tel_raw}" no es un celular de 9 dígitos' + ('' if tel else ' (queda vacío)'))
    tel = tel or None

    civil = (txt(cell(r, 'U')) or '').upper()
    casados = civil.startswith('CASAD')
    if nombre2:
        # estado civil de dos personas ("SOLTERA Y DIVORCIADO"): se toma el del primer titular
        civil = re.split(r'\s+Y\s+|\s+-\s+', civil)[0].strip() if civil else civil
        if civil == 'CASADOS':
            civil = 'CASADO'
    if civil == 'CASADOS':
        civil = 'CASADO'
        flag(n, 'Estado civil', '"CASADOS" → CASADO')
    if civil and civil not in ESTADOS_CIVILES:
        flag(n, 'Estado civil', f'"{civil}" no reconocido (queda vacío)')
        civil = ''
    if not civil:
        flag(n, 'Estado civil', 'vacío')
    if civil in ('CASADO', 'CASADA') and not nombre2:
        flag(n, 'Cónyuge', 'casado/a: falta cargar nombre y DNI del cónyuge para el contrato')

    direccion = txt(cell(r, 'T'))
    if not direccion:
        flag(n, 'Dirección', 'vacía (el contrato la necesita)')

    tipo_comp = (txt(cell(r, 'AB')) or 'COMERCIANTE').upper()

    # locales
    total_precios = 0.0
    n_loc = 0
    for orden, (Lc, La, Lcf, Lp) in enumerate(LOCAL_COLS, 1):
        cod_raw, precio = cell(r, Lc), num(cell(r, Lp))
        if not txt(cod_raw):
            if precio:
                flag(n, 'Locales', f'local {orden}: precio {precio:,.0f} sin código de puesto')
            continue
        cod = norm_codigo(cod_raw)
        if not cod:
            flag(n, 'Locales', f'local {orden}: código "{txt(cod_raw)}" ilegible (no se importa)')
            continue
        if txt(cod_raw).upper() != cod:
            pass  # espacios / "C- 1027": normalización trivial, no se reporta
        n_loc += 1
        total_precios += precio or 0
        if not precio:
            flag(n, 'Locales', f'{cod}: precio 0 o vacío')
        area, coef = num(cell(r, La)) or None, cell(r, Lcf)
        coef = float(coef) if isinstance(coef, (int, float)) else None
        if cod in dueno_puesto:
            flag(n, 'Puesto duplicado', f'{cod} también está asignado al socio N° {dueno_puesto[cod]} (no se importa aquí)')
            flag(dueno_puesto[cod], 'Puesto duplicado', f'{cod} también aparece en el socio N° {n}')
            continue
        dueno_puesto[cod] = n
        inv = inventario.get(cod)
        if inventario and not inv:
            flag(n, 'Inventario', f'{cod} no existe en la tabla de mercado')
        elif inv:
            if inv['status'] != 'VENDIDO':
                flag(n, 'Inventario', f'{cod} figura como {inv["status"] or "sin estado"} en la tabla de mercado, no VENDIDO')
            elif inv['nombre'] and len(tokens(inv['nombre']) & tokens(nombre)) < 2:
                flag(n, 'Inventario', f'{cod} en la tabla de mercado está a nombre de "{inv["nombre"]}"')
        locales.append((n, orden, cod, area, coef, precio or 0))
    if n_loc == 0:
        flag(n, 'Locales', 'sin locales asignados (no podrá generar contrato)')

    # montos
    desc, anticipo = num(cell(r, 'BC')) or 0, num(cell(r, 'BE')) or 0
    c10, p3m = num(cell(r, 'BG')) or 0, num(cell(r, 'BJ')) or 0
    ncuotas = int(num(cell(r, 'BM'))) if num(cell(r, 'BM')) else None
    final = total_precios - desc
    pendiente = final - anticipo
    financiar = pendiente - c10 - p3m
    cuota_calc = cuota(financiar, ncuotas)
    for etiqueta, col, calc in (('Precio total', 'BB', total_precios), ('Precio final', 'BD', final),
                                ('Monto pendiente', 'BF', pendiente), ('Monto a financiar', 'BL', financiar),
                                ('Cuota mensual', 'BO', cuota_calc)):
        excel = num(cell(r, col))
        if excel is not None and abs((excel or 0) - calc) > 0.05:
            extra = ''
            if col == 'BO' and ncuotas and abs(cuota(financiar, 60) - (excel or 0)) <= 0.05 and ncuotas != 60:
                extra = f' — el Excel calculó con 60 cuotas aunque dice {ncuotas}'
            flag(n, 'Montos', f'{etiqueta}: Excel {excel:,.2f} vs simulador {calc:,.2f}{extra}')
    if financiar < 0:
        flag(n, 'Montos', f'monto a financiar negativo ({financiar:,.2f})')
    if c10 and final and abs(c10 - 0.10 * final) > 1 and abs(c10 + anticipo - 0.10 * final) > 1:
        flag(n, 'Montos', f'"Contrato 10%" = {c10:,.2f}, no es el 10% del precio final ({0.10 * final:,.2f}) ni 10% menos lo anticipado')
    for (_, _, cod, area, cf, _) in [x for x in locales if x[0] == n]:
        esperado = {9.0: 0.00098, 10.0: 0.001}.get(area)
        if cf is not None and esperado and abs(cf - esperado) > 1e-7:
            flag(n, 'Coeficiente', f'{cod} ({area:g} m²) dice {cf * 100:.3f}% en el Excel; el reglamento da '
                 f'{esperado * 100:.3f}% (el sistema usa el área del puesto en la app)')

    # firmas / seguimiento
    cita_raw, cita, cita_nota = cell(r, 'O'), None, None
    if isinstance(cita_raw, dt.datetime):
        cita = cita_raw.strftime('%Y-%m-%d %H:%M') + TZ
    elif txt(cita_raw):
        s = txt(cita_raw).upper()
        m = re.match(r'^(\d{1,2})/(\d{1,2})(?:/(\d{4}))?\s*\(?\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\)?$', s)
        if m:
            d, mo, y, h, mi, ap = m.groups()
            h = int(h) % 12 + (12 if ap == 'PM' else 0)
            cita = f'{y or 2026}-{int(mo):02d}-{int(d):02d} {h:02d}:{int(mi or 0):02d}{TZ}'
        else:
            cita_nota = txt(cita_raw)
    notas = [x for x in (
        txt(cell(r, 'P')),
        f'Pagó 10%: {txt(cell(r, "BH"))}' if txt(cell(r, 'BH')) else None,
        f'Pagó contado 10%: {txt(cell(r, "BI"))}' if txt(cell(r, 'BI')) else None,
        f'Copia DNI: {txt(cell(r, "I"))}' if txt(cell(r, 'I')) and (txt(cell(r, 'I')) or '').upper() not in ('SI', 'NO') else None,
    ) if x]

    socios.append(dict(
        n_orden=n, tipo_socio=tipo, item=txt(cell(r, 'E')), nombre=nombre, dni=dni,
        # casados: el segundo es el conyuge y tambien titular; si no, segundo titular
        conyuge_nombre=nombre2 if nombre2 and casados else None, conyuge_dni=dni2 if nombre2 and casados else None,
        conyuge_cotitular=bool(nombre2 and casados),
        cocomprador_nombre=nombre2 if nombre2 and not casados else None, cocomprador_dni=dni2 if nombre2 and not casados else None,
        copia_dni=(txt(cell(r, 'I')) or '').upper() == 'SI', fecha_nacimiento=nac, dni_caducidad=cad,
        dni_no_caduca=no_caduca, telefono=tel, direccion=direccion.upper() if direccion else None,
        estado_civil=civil or None, ciudad=(txt(cell(r, 'V')) or '').upper() or None,
        distrito=(txt(cell(r, 'W')) or '').upper() or None, rubro=txt(cell(r, 'Y')),
        mercado_actual=txt(cell(r, 'X')), tipo_comprador=tipo_comp if tipo_comp in ('COMERCIANTE', 'INVERSOR') else 'COMERCIANTE',
        fecha_registro=fecha(cell(r, 'Z'), n, 'Fecha'), aporte=num(cell(r, 'AA')) or 0,
        descuento=desc, pago_anticipado=anticipo, contrato_10=c10, pago_3_meses=p3m,
        fecha_pago_3_meses=fecha(cell(r, 'BK'), n, 'Fecha pago 3 meses'), n_cuotas=ncuotas,
        inicio_cuotas=fecha(cell(r, 'BN'), n, 'Inicio cuotas'), observaciones=' | '.join(notas) or None,
    ))
    firmas.append(dict(
        n_orden=n, anexo_enviado=si(cell(r, 'M')), anexo_firmado=si(cell(r, 'N')), programado=si(cell(r, 'R')),
        cita_contrato=cita, cita_nota=cita_nota, contrato_firmado=si(cell(r, 'S')),
        letras_pendientes=txt(cell(r, 'F')),
    ))
    if (txt(cell(r, 'M')) or '').upper() not in ('', 'SI'):
        flag(n, 'Seguimiento', f'"Se envió Anexo 1" = "{txt(cell(r, "M"))}"')

# ------------------------------------------------------------------ SQL
OUT.mkdir(parents=True, exist_ok=True)
# Cuentas y firmantes reales: en supabase/privado/datos_privados.json (fuera de git, repo publico).
PARAMS = json.loads(Path('supabase/privado/datos_privados.json').read_text(encoding='utf8'))['parametros']
sha = hashlib.sha256(XLSX.read_bytes()).hexdigest()
L = [f'-- Importación inicial de la matriz de socios desde "{XLSX.name}" (SHA256 {sha}).',
     '-- Generado por scripts/prepare-matriz-socios.py. CONTIENE DATOS PERSONALES: no subir a git.',
     '-- Requiere 202612180001_matriz_socios.sql. Solo corre sobre una matriz vacía.',
     '-- Locales cuyo puesto no existe en public.puestos o ya está tomado se omiten y se listan al final.',
     'begin;',
     'do $$ begin if exists (select 1 from public.socios) then',
     "  raise exception 'La matriz ya tiene socios: esta importación inicial no sobrescribe datos.'; end if; end $$;",
     '',
     'insert into public.matriz_parametros (id, tea, desgravamen_mensual, portes_mensual, moneda, banco, titular_cuenta,',
     '  cuenta_dolares, cci_dolares, cuenta_soles, cci_soles, vendedor_razon_social, vendedor_ruc, vendedor_domicilio,',
     '  vendedor_partida, firmante1_nombre, firmante1_dni, firmante1_cargo, firmante2_nombre, firmante2_dni, firmante2_cargo)',
     'values (1, ' + ', '.join(q(PARAMS[k]) for k in ('tea', 'desgravamen_mensual', 'portes_mensual', 'moneda', 'banco',
       'titular_cuenta', 'cuenta_dolares', 'cci_dolares', 'cuenta_soles', 'cci_soles', 'vendedor_razon_social', 'vendedor_ruc',
       'vendedor_domicilio', 'vendedor_partida', 'firmante1_nombre', 'firmante1_dni', 'firmante1_cargo', 'firmante2_nombre',
       'firmante2_dni', 'firmante2_cargo')) + ')',
     'on conflict (id) do nothing;', '']
cols = list(socios[0].keys())
L.append(f'insert into public.socios ({", ".join(cols)}) values')
L.append(',\n'.join('  (' + ', '.join(q(s[c]) for c in cols) + ')' for s in socios) + ';')
L += ['', 'create temp table _locales (n_orden int, orden smallint, codigo text, precio numeric) on commit drop;',
      'insert into _locales values']
L.append(',\n'.join(f'  ({n}, {o}, {q(c)}, {q(p)})' for n, o, c, _a, _cf, p in locales) + ';')
L += ['-- area y coeficiente no se importan: salen del puesto en la app (coeficientes_area).',
      'insert into public.socio_locales (socio_id, orden, puesto_codigo, precio)',
      'select s.id, l.orden, p.codigo, l.precio',
      'from _locales l join public.socios s on s.n_orden = l.n_orden',
      'join public.puestos p on p.codigo = l.codigo;',
      '']
fcols = [c for c in firmas[0] if c != 'n_orden']
L.append('insert into public.socio_firmas (socio_id, ' + ', '.join(fcols) + ')')
L.append('select s.id, ' + ', '.join(f'f.{c}' for c in fcols) + ' from (values')
L.append(',\n'.join('  (' + ', '.join([str(f['n_orden'])] + [q(f[c]) for c in fcols]) + ')' for f in firmas))
L.append(') as f(n_orden, ' + ', '.join(fcols) + ')')
L.append('join public.socios s on s.n_orden = f.n_orden;')
L += ['',
      "do $$ declare v text; begin",
      "  select string_agg(format('N° %s: %s', n_orden, codigo), ', ' order by n_orden) into v",
      "  from _locales l where not exists (select 1 from public.puestos p where p.codigo = l.codigo);",
      "  if v is not null then raise notice 'Locales OMITIDOS (puesto inexistente en public.puestos): %', v; end if;",
      "end $$;",
      "select (select count(*) from public.socios) socios, (select count(*) from public.socio_locales) locales,",
      "  (select count(*) from _locales) locales_en_excel;",
      'commit;']
sql = '\n'.join(L) + '\n'
# los timestamps de la cita van como texto; castear en el VALUES
sql = sql.replace("f.cita_contrato,", "f.cita_contrato::timestamptz,")
(OUT / 'import_matriz_socios.sql').write_text(sql, encoding='utf-8')

# ------------------------------------------------------------------ reporte
por_cat = collections.Counter(c for v in obs.values() for c, _ in v)
R = [f'# Reporte de migración de la matriz — {dt.date.today():%d/%m/%Y}', '',
     f'Fuente: `{XLSX.name}` (SHA256 `{sha[:16]}…`). Cruce de puestos con `{TABLA.name}`.', '',
     f'- **Socios:** {len(socios)}  ·  **Locales:** {len(locales)}  ·  '
     f'**Socios con observaciones:** {len(obs)}', '']
R += [f'> {g}' for g in globales]
R += ['## Resumen por tipo', '', '| Tipo | Casos |', '|---|---:|']
R += [f'| {c} | {k} |' for c, k in por_cat.most_common()]
R += ['', '## Detalle por socio', '', '| N° | Socio | Tipo | Observación |', '|---:|---|---|---|']
nombres = {s['n_orden']: s['nombre'] for s in socios}
orden_cat = ['Montos', 'Coeficiente', 'Puesto duplicado', 'Inventario', 'Locales', 'DNI', 'Caducidad DNI',
             'Fecha de nacimiento', 'Fecha', 'Teléfono', 'Tipo de socio', 'Estado civil', 'Cónyuge', 'Dirección', 'Seguimiento']
for n in sorted(obs):
    for c, m in sorted(obs[n], key=lambda x: orden_cat.index(x[0]) if x[0] in orden_cat else 99):
        R.append(f'| {n} | {nombres.get(n, "")} | {c} | {m} |')
(OUT / 'reporte_matriz.md').write_text('\n'.join(R) + '\n', encoding='utf-8')

print(f'socios={len(socios)} locales={len(locales)} con_observaciones={len(obs)}')
for c, k in por_cat.most_common():
    print(f'  {c}: {k}')
for g in globales:
    print('  !', g)
