"""Convierte los Word oficiales (llenados para un socio de ejemplo) en PLANTILLAS
docxtemplater: los datos del socio se reemplazan por {campos}; el resto del
documento (clausulas, formato, firmas del vendedor, imagenes) queda intacto.

Entrada (raiz del repo, ignorados por git):
  CONTRATO DE COMPRAVENTA DE BIEN FUTURO OFICIALL_*.docx
  CONSTANCIA_SEPARACION_*.docx
  REGLAMENTO_PROMMASA_FINAL_63_PAGINAS_*.docx
Salida (ignorada por git; el admin las sube al bucket privado "plantillas"):
  supabase/privado/plantillas/{contrato,anexo-i,constancia,reglamento}.docx

Cada reemplazo debe encontrarse exactamente las veces esperadas; si el Word
cambia, el script falla en vez de producir una plantilla incompleta.

Uso: python scripts/crear-plantillas.py
"""
import copy
import glob
import io
import json
import re
import sys
import zipfile
from pathlib import Path

from lxml import etree

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
NS = {'w': W}
q = lambda tag: f'{{{W}}}{tag}'
XML_SPACE = '{http://www.w3.org/XML/1998/namespace}space'
OUT = Path('supabase/privado/plantillas')

# Datos del socio de ejemplo con que vienen llenos los Word. Son datos personales
# reales: se leen de supabase/privado/datos_privados.json (fuera de git, repo publico).
_EJ = json.loads(Path('supabase/privado/datos_privados.json').read_text(encoding='utf8'))['ejemplo_plantillas']
EJ_NOMBRE, EJ_DNI, EJ_DIR, EJ_TEL = _EJ['nombre'], _EJ['dni'], _EJ['direccion'], _EJ['telefono']
# Directora que firma en los Word oficiales: pasa a ser el director que elige el asesor.
_DIR = json.loads(Path('supabase/privado/datos_privados.json').read_text(encoding='utf8'))['directora_plantilla']


def un_archivo(patron):
    f = glob.glob(patron)
    if len(f) != 1:
        sys.exit(f'Se esperaba 1 archivo para "{patron}", hay {len(f)}')
    return f[0]


def texto(e):
    return ''.join(t.text or '' for t in e.iter(q('t')))


def parrafos_hoja(root):
    return [p for p in root.iter(q('p')) if p.find('.//' + q('p')) is None]


def reemplazar_en_parrafo(p, viejo, nuevo):
    """Reemplaza 'viejo' por 'nuevo' aunque Word lo haya partido en varios runs.
    Conserva el formato del run donde empieza la coincidencia. Devuelve cuantas veces."""
    ts = list(p.iter(q('t')))
    full = ''.join(t.text or '' for t in ts)
    n = 0
    start = full.rfind(viejo)
    while start != -1:
        end = start + len(viejo)
        pos = 0
        primero = True
        for t in ts:
            s = t.text or ''
            a, b = pos, pos + len(s)
            pos = b
            if b <= start or a >= end:
                continue
            ini, fin = max(start, a) - a, min(end, b) - a
            if primero:
                t.text = s[:ini] + nuevo + s[fin:]
                primero = False
            else:
                t.text = s[:ini] + s[fin:]
            t.set(XML_SPACE, 'preserve')
        n += 1
        full = ''.join(t.text or '' for t in ts)
        start = full.rfind(viejo, 0, start)
    return n


def reemplazar(root, viejo, nuevo, esperado, donde=None):
    """Reemplaza en todos los parrafos (o en los que cumplan 'donde'). Verifica el conteo."""
    n = 0
    for p in parrafos_hoja(root):
        if donde and not donde(p):
            continue
        if viejo in texto(p):
            n += reemplazar_en_parrafo(p, viejo, nuevo)
    if esperado is not None and n != esperado:
        sys.exit(f'"{viejo[:50]}" -> se esperaban {esperado} reemplazos, hubo {n}')
    return n


def poner_texto(p, nuevo):
    """Deja el parrafo con un solo texto (en el primer w:t), conservando su formato."""
    ts = list(p.iter(q('t')))
    if not ts:
        r = p.find(q('r'))
        if r is None:
            r = etree.SubElement(p, q('r'))
        t = etree.SubElement(r, q('t'))
        ts = [t]
    ts[0].text = nuevo
    ts[0].set(XML_SPACE, 'preserve')
    for t in ts[1:]:
        t.text = ''


def celdas(tr):
    return tr.findall(q('tc'))


def poner_celda(tc, nuevo):
    ps = tc.findall(q('p'))
    poner_texto(ps[0], nuevo)
    for p in ps[1:]:
        for t in p.iter(q('t')):
            t.text = ''


def en_tabla(p):
    return any(a.tag == q('tc') for a in p.iterancestors())


def en_caja(p):
    return any(a.tag == q('txbxContent') for a in p.iterancestors())


def parrafo_simple(modelo, txt):
    """Parrafo nuevo con el formato de 'modelo' (pPr + rPr del primer run de texto), sin dibujos."""
    p = etree.Element(q('p'))
    ppr = modelo.find(q('pPr'))
    if ppr is not None:
        ppr = copy.deepcopy(ppr)
        for s in ppr.findall(q('sectPr')):
            ppr.remove(s)
        p.append(ppr)
    r = etree.SubElement(p, q('r'))
    run_modelo = next((x for x in modelo.findall(q('r')) if x.find(q('t')) is not None), None)
    if run_modelo is not None and run_modelo.find(q('rPr')) is not None:
        r.append(copy.deepcopy(run_modelo.find(q('rPr'))))
    t = etree.SubElement(r, q('t'))
    t.text = txt
    t.set(XML_SPACE, 'preserve')
    return p


def firma_conyuge_despues(p_dni, linea_puntos):
    """Agrega (condicional) la firma del conyuge despues del parrafo 'DNI ...' del comprador."""
    nuevos = [parrafo_simple(p_dni, '{#hay_conyuge}'), parrafo_simple(p_dni, linea_puntos),
              parrafo_simple(p_dni, '{conyuge_nombre}'), parrafo_simple(p_dni, 'DNI {conyuge_dni}{/hay_conyuge}')]
    ancla = p_dni
    for n in nuevos:
        ancla.addnext(n)
        ancla = n
    # si el parrafo del DNI cierra la seccion a dos columnas, el cierre pasa a un parrafo vacio
    # despues del conyuge: su firma queda en la columna del comprador y no debajo del vendedor
    # (va aparte para que docxtemplater no se lleve la seccion al quitar el bloque sin conyuge)
    ppr = p_dni.find(q('pPr'))
    sect = ppr.find(q('sectPr')) if ppr is not None else None
    if sect is not None:
        cierre = etree.Element(q('p'))
        cppr = copy.deepcopy(ppr)
        cierre.append(cppr)
        ppr.remove(sect)
        ancla.addnext(cierre)


def firmas_dos_titulares(root, excepto=()):
    """Firmas del comprador fuera de la hoja principal (anexos, cajas de firma): con dos
    titulares muestran a los dos ("A Y B" / "DNI 1 Y 2") en el mismo espacio, sin mover cajas."""
    fuera = lambda p: not en_tabla(p) and all(p is not x for x in excepto)
    reemplazar(root, '{nombre}', '{nombre_firma}', None, donde=lambda p: fuera(p) and 'El suscrito' not in texto(p))
    reemplazar(root, 'DNI {dni}', 'DNI {dni_firma}', None, donde=fuera)
    reemplazar(root, 'DNI No. {dni}', 'DNI No. {dni_firma}', None, donde=fuera)


# ---------------------------------------------------------------- director firmante
def director(root):
    """La directora fija de los Word pasa a ser el director elegido (socios N° 2 a 8)."""
    n = reemplazar(root, f'y su Directora señora {_DIR["nombre_titulo"]}, identificado con DNI Nº {_DIR["dni"]}',
                   'y su {director_cargo} {director_trato} {director_nombre_titulo}, identificado con DNI Nº {director_dni}', None)
    n += reemplazar(root, _DIR['nombre'], '{director_nombre}', None)
    n += reemplazar(root, _DIR['nombre_titulo'], '{director_nombre_titulo}', None)
    n += reemplazar(root, _DIR['dni'], '{director_dni}', None)
    reemplazar(root, 'Directora', '{director_cargo}', None, donde=lambda p: '{director_dni}' in texto(p))
    resto = [x for x in (_DIR['nombre'], _DIR['nombre_titulo'], _DIR['dni']) if x in etree.tostring(root, encoding='unicode')]
    if n == 0 or resto:
        sys.exit(f'Director: reemplazo incompleto ({n}, quedan {resto})')


# ---------------------------------------------------------------- comun
def comprador(root, esperado_intro):
    """Frase de identificacion del comprador (incluye al conyuge si corresponde)."""
    reemplazar(root, f'{EJ_NOMBRE} con DNI No. {EJ_DNI}', '{comprador}', esperado_intro)
    reemplazar(root, f'con domicilio en {EJ_DIR}, en el distrito de COMAS, provincia y departamento de LIMA',
               'con domicilio en {direccion}, en el distrito de {distrito}, provincia y departamento de {ciudad}', esperado_intro)


# ---------------------------------------------------------------- Anexo I (tabla)
ETIQUETAS = {
    'Ingresar Nº de Orden (control):': '{n_orden}', 'Nº de Orden': '{n_orden}',
    # nombre y DNI incluyen al co-comprador si lo hay ("A y B")
    'Nombres y Apellidos': '{nombre_anexo}', 'DNI': '{dni_anexo}', 'Copia de DNI': '{copia_dni}',
    'Fecha de nacimiento': '{fecha_nacimiento}', 'Fecha de caducidad': '{dni_caducidad}',
    'Teléfono': '{telefono}', 'Dirección': '{direccion}', 'Estado civil': '{estado_civil}',
    'Ciudad': '{ciudad}', 'Distrito': '{distrito}', 'Rubro comercial': '{rubro}',
    'Status / pagos (aportación)': '$ {aporte}', 'Tipo de socio / comprador': '{tipo_comprador}',
    'TOTAL PRECIO IGV INCLUIDO ($)': '{precio_total}', 'Descuentos': '$ {descuento}',
    'Precio final': '{precio_final}', 'Pago anticipado ($)': '{pago_anticipado}',
    'Monto pendiente': '{monto_pendiente}', 'Contrato 10%': '{contrato_10}',
    'Máx. 3 meses 10%': '{pago_3_meses}', 'Fecha pago Máx. 3 meses 10%': '{fecha_pago_3_meses}',
    'Monto a financiar': '{monto_financiar}', 'Nº de cuotas': '{n_cuotas}',
    'Inicio de pago de cuotas': '{inicio_cuotas}', 'Monto cuotas mensuales': '{cuota_mensual}',
    'Monto total final': '{total_cuotas}', 'Total a pagar': '{total_pagar}', 'Moneda de pago': '{moneda}',
    'N.º de cuenta de destino dólares': '{cuenta_dolares}', 'CCI DÓLARES': '{cci_dolares}',
    'N.º de cuenta de destino soles': '{cuenta_soles}', 'CCI SOLES': '{cci_soles}',
    'Titular de la cuenta': '{titular_cuenta}', 'Nombre del banco': '{banco}',
}


# Compradores: 20% + 20% (socios 10% + 10%). Al contado no hay cuotas: esas filas se ocultan
# y aparecen "Pago X% a la firma" y "Pago final" (como la "Ficha contado" del Excel).
PORCENTAJE = {'Contrato 10%': 'Contrato {pct}%', 'Máx. 3 meses 10%': 'Máx. 3 meses {pct}%',
              'Fecha pago Máx. 3 meses 10%': 'Fecha pago Máx. 3 meses {pct}%'}
SOLO_CUOTAS = ['Contrato 10%', 'Máx. 3 meses 10%', 'Fecha pago Máx. 3 meses 10%', 'Monto a financiar', 'Nº de cuotas',
               'Inicio de pago de cuotas', 'Monto cuotas mensuales', 'Monto total final']


def fila_condicional(tr, cond):
    """La fila solo aparece si 'cond' es verdadero (docxtemplater repite/oculta la fila entera)."""
    cs = celdas(tr)
    t0 = next(cs[0].iter(q('t')))
    t0.text = '{#' + cond + '}' + (t0.text or '')
    t0.set(XML_SPACE, 'preserve')
    tl = list(cs[-1].iter(q('t')))[-1]
    tl.text = (tl.text or '') + '{/' + cond + '}'
    tl.set(XML_SPACE, 'preserve')


def plantilla_anexo_tabla(tbl):
    usados = set()
    filas = tbl.findall(q('tr'))
    loc_filas = [tr for tr in filas if texto(celdas(tr)[0]).strip().startswith('Numeración, m² y coeficiente / Local')]
    pre_filas = [tr for tr in filas if re.match(r'Precio IGV incluido - Local \d', texto(celdas(tr)[0]).strip())]
    if len(loc_filas) != 5 or len(pre_filas) != 5:
        sys.exit(f'Anexo I: filas de locales/precios inesperadas ({len(loc_filas)}/{len(pre_filas)})')
    # una fila por local (1 a 6), en vez de 5 filas fijas con vacias
    poner_celda(celdas(loc_filas[0])[0], '{#locales}Numeración, m² y coeficiente / Local {orden}')
    poner_celda(celdas(loc_filas[0])[1], '{codigo} | {area} m² | {coeficiente}{/locales}')
    poner_celda(celdas(pre_filas[0])[0], '{#locales}Precio IGV incluido - Local {orden} ($)')
    poner_celda(celdas(pre_filas[0])[1], '{precio}{/locales}')
    for tr in loc_filas[1:] + pre_filas[1:]:
        tbl.remove(tr)
    for tr in tbl.findall(q('tr')):
        cs = celdas(tr)
        if len(cs) == 2:
            et = texto(cs[0]).strip()
            if et in ETIQUETAS:
                poner_celda(cs[1], ETIQUETAS[et])
                usados.add(et)
    faltan = set(ETIQUETAS) - usados
    if faltan:
        sys.exit(f'Anexo I: no se encontraron las filas {sorted(faltan)}')
    por_etiqueta = {texto(celdas(tr)[0]).strip(): tr for tr in tbl.findall(q('tr')) if len(celdas(tr)) == 2}
    # filas del contado (copias de "Monto pendiente"), justo despues de esa fila
    base = por_etiqueta['Monto pendiente']
    ancla = base
    for etiqueta, valor in (('Pago {pct_contado}% a la firma de contrato', '{pago_firma}'),
                            ('Pago final a la firma de contrato', '{pago_final}')):
        nueva = copy.deepcopy(base)
        poner_celda(celdas(nueva)[0], etiqueta)
        poner_celda(celdas(nueva)[1], valor)
        fila_condicional(nueva, 'es_contado')
        ancla.addnext(nueva)
        ancla = nueva
    for et in SOLO_CUOTAS:
        tr = por_etiqueta[et]
        if et in PORCENTAJE:
            poner_celda(celdas(tr)[0], PORCENTAJE[et])
        fila_condicional(tr, 'es_cuotas')
    n = reemplazar(tbl, 'DESGLOSE FINANCIERO Y CUOTAS', '{titulo_desglose}', 1)


CRONO = ['{#cuotas}{n}', '{vencimiento}', '${saldo_inicial}', '${amortizacion}', '${interes}',
         '${desgravamen}', '${portes}', '${cuota}', '${saldo_final}{/cuotas}']
TOTALES = ['TOTALES', '', '', '${t_amortizacion}', '${t_interes}', '${t_desgravamen}', '${t_portes}', '${t_cuota}', '']


def cronograma_solo_cuotas(tbl):
    """Al contado no hay cronograma: titulo, tabla y su salto de seccion van entre {#es_cuotas}."""
    titulo = tbl.getprevious()
    while titulo is not None and 'CRONOGRAMA DE PAGOS DETALLADO' not in texto(titulo):
        titulo = titulo.getprevious()
    fin = tbl.getnext()  # parrafo con el salto de seccion del cronograma
    if titulo is None or fin is None or fin.find('.//' + q('sectPr')) is None:
        sys.exit('Cronograma: no se encontro el titulo o el salto de seccion')
    titulo.addprevious(parrafo_simple(titulo, '{#es_cuotas}'))
    fin.addnext(parrafo_simple(titulo, '{/es_cuotas}'))


def plantilla_cronograma(tbl):
    filas = tbl.findall(q('tr'))
    cab = [texto(c).strip() for c in celdas(filas[0])]
    if cab[:2] != ['N° Cuota', 'Fecha Venc.'] or texto(celdas(filas[-1])[0]).strip() != 'TOTALES':
        sys.exit(f'Cronograma: estructura inesperada {cab}')
    for c, v in zip(celdas(filas[1]), CRONO):
        poner_celda(c, v)
    for tr in filas[2:-1]:
        tbl.remove(tr)
    for c, v in zip(celdas(filas[-1]), TOTALES):
        poner_celda(c, v)


# ---------------------------------------------------------------- documentos
def contrato(root):
    comprador(root, 1)
    reemplazar(root, 'a los 17 días del mes de diciembre del año 2026',
               'a los {dia_firma} días del mes de {mes_firma} del año {anio_firma}', 1)
    tbls = list(root.iter(q('tbl')))
    plantilla_anexo_tabla(tbls[0])
    plantilla_cronograma(tbls[1])
    cronograma_solo_cuotas(tbls[1])
    # firmas del comprador (pagina de firmas y cajas de firma de los anexos)
    n = reemplazar(root, EJ_NOMBRE, '{nombre}', None, donde=lambda p: not en_tabla(p))
    d = reemplazar(root, f'DNI {EJ_DNI}', 'DNI {dni}', None, donde=lambda p: not en_tabla(p))
    if n != 4 or d != 4:
        sys.exit(f'Contrato: firmas inesperadas (nombre {n}, dni {d})')
    principal = next(p for p in parrafos_hoja(root) if not en_tabla(p) and not en_caja(p) and texto(p).strip() == 'DNI {dni}')
    firma_conyuge_despues(principal, '………………………………….')
    firmas_dos_titulares(root, excepto=[principal, principal.getprevious()])
    director(root)
    sin_datos(root)


def anexo_suelto(root):
    """El Anexo I (con cronograma) sin el cuerpo del contrato."""
    body = root.find(q('body'))
    tbl0 = next(root.iter(q('tbl')))
    for el in list(body):
        if el is tbl0:
            break
        body.remove(el)


def constancia(root):
    comprador(root, 1)
    for et, v in {'NUMERACIÓN': '{locales_texto}', 'UBICACIÓN': '{ubicacion_texto}', 'ÁREA': '{area_texto}',
                  'GIRO': '{rubro}', 'PRECIO': '${precio_total_corto}'}.items():
        tr = next((tr for tr in root.iter(q('tr')) if texto(celdas(tr)[0]).strip() == et), None)
        if tr is None:
            sys.exit(f'Constancia: falta la fila {et}')
        poner_celda(celdas(tr)[1], v)
    reemplazar(root, 'US $1500.00 (MIL QUINIENTOS dólares americanos)', 'US ${sep_monto} ({sep_letras} dólares americanos)', 3)
    reemplazar(root, 'locales A-811, A-813 Y A-865', 'locales {locales_texto}', 1)
    reemplazar(root, 'con fecha 01/08/26', 'con fecha {sep_fecha}', 1)
    reemplazar(root, 'Lima, 01 de Agosto de 2026.', 'Lima, {fecha_constancia}.', 1)
    reemplazar(root, EJ_NOMBRE, '{nombre}', 1)
    reemplazar(root, f'DNI No. {EJ_DNI}', 'DNI No. {dni}', 1)
    firmas_dos_titulares(root)
    director(root)
    sin_datos(root)


def reglamento(root):
    # con dos titulares la declaracion va en plural (datos.ts arma cada trozo)
    reemplazar(root, f'El suscrito, {EJ_NOMBRE} identificado con DNI Nº {EJ_DNI}, con domicilio real en {EJ_DIR}',
               '{suscrito}, con domicilio real en {direccion}', 1)
    reemplazar(root, 'declaro que en la fecha recibo', '{declaro_recibo}', 1)
    reemplazar(root, 'he sido debidamente instruido e informado', '{instruido}', 1)
    reemplazar(root, 'el cual acepto y me comprometo', '{acepto}', 1)
    reemplazar(root, 'Lima, 17 de Diciembre de 2026', 'Lima, {fecha_firma_larga}', 1)
    n = reemplazar(root, EJ_NOMBRE, '{nombre}', None)
    d = reemplazar(root, f'DNI {EJ_DNI}', 'DNI {dni}', None)
    if n < 3 or n != d:
        sys.exit(f'Reglamento: firmas inesperadas (nombre {n}, dni {d})')
    firmas_dos_titulares(root)
    director(root)
    sin_datos(root)


def sin_datos(root):
    """Ningun dato del socio de ejemplo puede quedar en la plantilla."""
    resto = [x for x in (EJ_NOMBRE, EJ_DNI, EJ_DIR, EJ_TEL, 'A-811', '134,800') if x in etree.tostring(root, encoding='unicode')]
    if resto:
        sys.exit(f'Quedaron datos del socio de ejemplo: {resto}')


# ---------------------------------------------------------------- empaquetar
def generar(origen, destino, transformar):
    zin = zipfile.ZipFile(origen)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            data = zin.read(info.filename)
            if info.filename == 'word/document.xml':
                root = etree.fromstring(data)
                transformar(root)
                data = etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
            zout.writestr(info, data)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / destino).write_bytes(buf.getvalue())
    print(f'  {destino}: {len(buf.getvalue()) // 1024} KB')


if __name__ == '__main__':
    c = un_archivo('CONTRATO DE COMPRAVENTA DE BIEN FUTURO OFICIAL*.docx')
    generar(c, 'contrato.docx', contrato)
    generar(c, 'anexo-i.docx', lambda r: (contrato(r), anexo_suelto(r)))
    generar(un_archivo('CONSTANCIA_SEPARACION_*.docx'), 'constancia.docx', constancia)
    generar(un_archivo('REGLAMENTO_PROMMASA_FINAL_*.docx'), 'reglamento.docx', reglamento)
    print('Plantillas listas en', OUT)
