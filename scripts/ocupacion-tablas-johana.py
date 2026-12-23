"""Historial de ocupabilidad desde la carpeta "trabajo JOHANA mejorado" (tablas de mercado 1028).

Cada archivo .md de la carpeta (y de sus subcarpetas por mes) es la tabla de mercado de una fecha. Este script:
  1. lee el estado de cada puesto en cada tabla (columna STATUS);
  2. cuenta vendidos / disponibles / separados / bloqueados / eliminados por fecha;
  3. compara cada tabla con la anterior y anota los cambios (vendido, liberado, bloqueado,
     desbloqueado, eliminado, restaurado, cambio de titular);
  4. escribe supabase/imports/ocupacion_tablas_johana.sql para pegar en el SQL Editor (conteos y
     cambios de todas las tablas + estado puesto por puesto de la ultima, para conciliar con el plano).

El SQL NO lleva nombres: el cambio de titular se detecta aqui y solo se guarda el puesto.
Se puede volver a correr cada vez que Johana agregue una tabla nueva: reemplaza todo el historial
de tablas (es idempotente).

Reglas (iguales al informe "Evolucion_ocupabilidad_diciembre_2026.pdf"):
  - VENDIDO = ocupado; BLOQUEADO; SEPARADO; DISPONIBLE o vacio = disponible.
  - ELIMINADO no cuenta en el total (1028 filas - 19 eliminados = 1009 puestos).
  - Puesto que falta en una tabla: se cuenta disponible y se avisa.
  - El puesto se identifica por su NUMERO (A-291 y V-291 son el mismo: hubo cambios de prefijo).
  - Correccion de nombre (nombre completado o mal escrito) NO es cambio de titular.

Uso:  python scripts/ocupacion-tablas-johana.py
"""
import difflib
import re
import sys
import unicodedata
from pathlib import Path

CARPETA = Path('trabajo JOHANA mejorado')
SALIDA = Path('supabase/imports/ocupacion_tablas_johana.sql')
ANIO = 2026

ESTADOS = {'VENDIDO': 'vendido', 'BLOQUEADO': 'bloqueado', 'SEPARADO': 'separado', 'DISPONIBLE': 'disponible',
           '': 'disponible', 'ELIMINADO': 'eliminado'}


def fecha_de(nombre: str) -> str | None:
    """'..._actualizado_22-12.md' -> '2026-12-22'; 'ACT19-11' -> '2026-11-19'; '30_11_1' -> '2026-11-30'."""
    m = re.search(r'(?<!\d)(\d{1,2})[-_](1[0-2]|0?[1-9])(?!\d)', nombre)
    if not m:
        return None
    return f'{ANIO}-{int(m.group(2)):02d}-{int(m.group(1)):02d}'


def sin_tildes(s: str) -> str:
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')


def norm(s: str) -> str:
    return re.sub(r'\s+', ' ', sin_tildes(s or '').upper().replace('´', '').strip())


def leer_tabla(ruta: Path):
    """{numero: {codigo, estado, nombres, apellidos}} y lista de avisos."""
    filas, avisos, cols = {}, [], None
    for linea in ruta.read_text(encoding='utf8').splitlines():
        if not linea.startswith('|'):
            continue
        celdas = [c.strip() for c in linea.strip().strip('|').split('|')]
        cab = [norm(c) for c in celdas]
        if 'STATUS' in cab and any(c.startswith('PUESTO') for c in cab):
            cols = {k: cab.index(k) for k in ('STATUS', 'NOMBRES', 'APELLIDOS', 'COMPRADOR') if k in cab}
            cols['PUESTO'] = next(i for i, c in enumerate(cab) if c.startswith('PUESTO'))
            if 'NOMBRES' not in cols and 'COMPRADOR' in cols:  # tabla del 26-11: nombre completo en una columna
                cols['NOMBRES'] = cols['COMPRADOR']
            continue
        if not cols or len(celdas) <= cols['STATUS']:
            continue
        m = re.match(r'^([A-Za-z]+)[\s\-]+(\d+)$', celdas[cols['PUESTO']])
        if not m:
            continue
        num = int(m.group(2))
        status = norm(celdas[cols['STATUS']])
        if status not in ESTADOS:
            avisos.append(f'estado desconocido "{status}" en {m.group(1).upper()}-{num}: se cuenta disponible')
        if num in filas:
            avisos.append(f'puesto {num} repetido: se usa la primera fila')
            continue
        filas[num] = {
            'codigo': f'{m.group(1).upper()}-{num}', 'estado': ESTADOS.get(status, 'disponible'),
            'nombres': norm(celdas[cols['NOMBRES']]) if 'NOMBRES' in cols and len(celdas) > cols['NOMBRES'] else '',
            'apellidos': norm(celdas[cols['APELLIDOS']]) if 'APELLIDOS' in cols and len(celdas) > cols['APELLIDOS'] else '',
        }
    return filas, avisos


def es_correccion(a: dict, b: dict) -> bool:
    """Mismo titular con el nombre corregido/completado (no es cambio de titular)."""
    na, nb = f"{a['nombres']} {a['apellidos']}".strip(), f"{b['nombres']} {b['apellidos']}".strip()
    if na == nb or not na or not nb:
        return True
    if na in nb or nb in na:
        return True
    ta, tb = set(a['nombres'].split()), set(b['nombres'].split())
    if ta & tb:  # comparten un nombre de pila: se corrigio el apellido u otro dato
        return True
    # mismos apellidos y nombre de pila parecido (EDWAR -> EDUAR NELSON). YURI -> ELVIS si es cambio.
    if a['apellidos'] and a['apellidos'] == b['apellidos'] and a['nombres'] and b['nombres']             and difflib.SequenceMatcher(None, a['nombres'].split()[0], b['nombres'].split()[0]).ratio() >= 0.7:
        return True
    return difflib.SequenceMatcher(None, na, nb).ratio() >= 0.9


def tipo_cambio(antes: str, despues: str) -> str | None:
    if antes == despues:
        return None
    if despues == 'eliminado':
        return 'eliminado'
    if antes == 'eliminado':
        return 'restaurado'
    if despues == 'bloqueado':
        return 'bloqueado'
    if antes == 'bloqueado':
        return 'desbloqueado'
    if despues == 'vendido':
        return 'vendido'
    if antes == 'vendido':
        return 'liberado'
    return 'separado' if despues == 'separado' else 'liberado'


def sql_txt(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def main():
    archivos = sorted(CARPETA.rglob('*.md'))  # la carpeta esta organizada por mes (NOVIEMBRE/, DICIEMBRE/...)
    tablas = {}
    for ruta in archivos:
        f = fecha_de(ruta.name)
        if not f:
            print(f'! sin fecha en el nombre, se omite: {ruta.name}')
            continue
        filas, avisos = leer_tabla(ruta)
        if len(filas) < 900:
            print(f'! {ruta.name}: solo {len(filas)} puestos leidos, se omite')
            continue
        if f in tablas:  # dos archivos del mismo dia: queda el modificado mas tarde
            if ruta.stat().st_mtime < tablas[f]['ruta'].stat().st_mtime:
                continue
        tablas[f] = {'ruta': ruta, 'filas': filas, 'avisos': avisos}

    todos = sorted({n for t in tablas.values() for n in t['filas']})
    resumen, cambios, puestos = [], [], []
    anterior = None
    for f in sorted(tablas):
        t = tablas[f]
        faltan = [n for n in todos if n not in t['filas']]
        if faltan:
            t['avisos'].append(f'{len(faltan)} puestos no estan en la tabla (se cuentan disponibles): {faltan[:10]}')
        estado = {n: (t['filas'][n]['estado'] if n in t['filas'] else 'disponible') for n in todos}
        codigo = {n: (t['filas'][n]['codigo'] if n in t['filas'] else (anterior['codigo'][n] if anterior else f'?-{n}')) for n in todos}
        c = {k: sum(1 for n in todos if estado[n] == k) for k in ('vendido', 'disponible', 'separado', 'bloqueado', 'eliminado')}
        c['total'] = len(todos) - c['eliminado']
        resumen.append((f, t['ruta'].name, len(t['filas']), c))
        puestos += [(f, codigo[n], estado[n]) for n in todos]
        if anterior:
            for n in todos:
                tc = tipo_cambio(anterior['estado'][n], estado[n])
                if tc:
                    cambios.append((f, codigo[n], tc))
                elif estado[n] == 'vendido' and n in t['filas'] and n in anterior['filas'] \
                        and not es_correccion(anterior['filas'][n], t['filas'][n]):
                    cambios.append((f, codigo[n], 'cambio_titular'))
        anterior = {'estado': estado, 'codigo': codigo, 'filas': t['filas']}

    # ------------------------------------------------------------ informe en consola
    print(f'{"fecha":<11} {"vend":>5} {"disp":>5} {"sep":>4} {"bloq":>5} {"elim":>5} {"total":>6} {"% ocup":>7}  archivo')
    for f, nombre, n, c in resumen:
        print(f"{f:<11} {c['vendido']:>5} {c['disponible']:>5} {c['separado']:>4} {c['bloqueado']:>5} {c['eliminado']:>5} "
              f"{c['total']:>6} {100 * c['vendido'] / c['total']:>6.1f}%  {nombre}")
        for a in tablas[f]['avisos']:
            print(f'      ! {a}')
    por_tipo = {}
    for f, cod, tc in cambios:
        por_tipo.setdefault(tc, []).append(f'{f[8:]}/{f[5:7]} {cod}')
    print('\nCambios entre tablas:')
    for tc, l in sorted(por_tipo.items()):
        print(f'  {tc}: {len(l)}' + (f'  ->  {", ".join(l)}' if tc == 'cambio_titular' else ''))

    # ------------------------------------------------------------ SQL
    out = ['-- GENERADO por scripts/ocupacion-tablas-johana.py desde la carpeta "trabajo JOHANA mejorado".',
           '-- No editar a mano: volver a correr el script cuando llegue una tabla nueva y pegar este archivo',
           '-- completo en el SQL Editor (reemplaza todo el historial de tablas). Sin nombres de personas.',
           'begin;',
           'delete from public.ocupacion_tabla_cambios;',
           'delete from public.ocupacion_tabla_puestos;',
           'delete from public.ocupacion_tablas;',
           'insert into public.ocupacion_tablas (fecha, archivo, total, vendidos, disponibles, separados, bloqueados, eliminados) values']
    out.append(',\n'.join(f"  ('{f}', {sql_txt(nombre)}, {c['total']}, {c['vendido']}, {c['disponible']}, {c['separado']}, {c['bloqueado']}, {c['eliminado']})"
                          for f, nombre, n, c in resumen) + ';')
    ultima = max(tablas)
    puestos = [x for x in puestos if x[0] == ultima]  # solo la ultima tabla: es la que se concilia con el plano
    for i in range(0, len(puestos), 1000):
        out.append('insert into public.ocupacion_tabla_puestos (fecha, codigo, estado) values')
        out.append(',\n'.join(f"  ('{f}', '{cod}', '{e}')" for f, cod, e in puestos[i:i + 1000]) + ';')
    if cambios:
        out.append('insert into public.ocupacion_tabla_cambios (fecha, codigo, tipo) values')
        out.append(',\n'.join(f"  ('{f}', '{cod}', '{tc}')" for f, cod, tc in cambios) + ';')
    out += ['commit;', '',
            '-- Comprobar: una fila por tabla de Johana',
            'select fecha, archivo, vendidos, disponibles, bloqueados, total from public.ocupacion_tablas order by fecha;']
    SALIDA.write_text('\n'.join(out) + '\n', encoding='utf8')
    print(f'\nEscrito {SALIDA} ({len(resumen)} tablas, {len(puestos)} filas de puestos, {len(cambios)} cambios)')


if __name__ == '__main__':
    sys.exit(main())
