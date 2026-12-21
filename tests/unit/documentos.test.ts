import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import { datosPlantilla, enLetras, faltantes, fechaLimite20, sumarMeses, type Director } from '../../src/lib/documentos/datos';
import { firmasVacias, segundoTitular, type Parametros, type Socio } from '../../src/lib/matriz/calculo';
import { documentoConstancias } from '../../src/lib/documentos/constancias';

const P = { tea: 0.17, desgravamen_mensual: 0.0005, portes_mensual: 10, moneda: 'DÓLARES AMERICANOS', banco: 'BANCO',
  titular_cuenta: 'TITULAR', cuenta_dolares: '1', cci_dolares: '2', cuenta_soles: '3', cci_soles: '4' } as Parametros;
const local = (codigo: string, precio: number, ubicacion: string, area = 9) =>
  ({ orden: 1, codigo, area, coeficiente: area === 9 ? 0.00098 : 0.001, rubro: null, ubicacion, precio });
const socio = (extra: Partial<Socio> = {}): Socio => ({
  id: 'x', n_orden: 7, tipo_socio: 'A', item: null, nombre: 'PERSONA DE PRUEBA', dni: '12345678', copia_dni: true,
  fecha_nacimiento: '1980-01-02', dni_caducidad: '2030-05-06', dni_no_caduca: false, telefono: '999888777',
  direccion: 'CALLE FALSA 123', estado_civil: 'SOLTERO', conyuge_nombre: null, conyuge_dni: null, conyuge_cotitular: false, cocomprador_nombre: null, cocomprador_dni: null, forma_pago: 'CUOTAS', ciudad: 'LIMA', distrito: 'COMAS',
  rubro: 'FRUTAS', mercado_actual: null, tipo_comprador: 'COMERCIANTE', fecha_registro: null, aporte: 1500, descuento: 7500,
  pago_anticipado: 1500, contrato_10: 15350, pago_3_meses: 16850, fecha_pago_3_meses: '2027-02-28', n_cuotas: 60,
  inicio_cuotas: '2028-01-30', separacion_monto: 1500, separacion_fecha: '2026-08-01', observaciones: null, version: 1,
  locales: [local('A-1', 66000, 'ESQUINA'), local('A-2', 55000, 'CENTRO'), local('C-9', 55000, 'CENTRO', 10)],
  firmas: firmasVacias(), ...extra,
});

test('montos en letras', () => {
  assert.equal(enLetras(1500), 'MIL QUINIENTOS');
  assert.equal(enLetras(100), 'CIEN');
  assert.equal(enLetras(121), 'CIENTO VEINTIUNO');
  assert.equal(enLetras(21000), 'VEINTIÚN MIL');
  assert.equal(enLetras(31500), 'TREINTA Y UN MIL QUINIENTOS');
  assert.equal(enLetras(176000), 'CIENTO SETENTA Y SEIS MIL');
  assert.equal(enLetras(2500.5), 'DOS MIL QUINIENTOS CON 50/100');
  assert.equal(enLetras(1000000), 'UN MILLÓN');
});

test('datos del documento: comprador, conyuge, constancia y totales coherentes', () => {
  const d = datosPlantilla(socio(), P, '2026-12-17');
  assert.equal(d.comprador, 'PERSONA DE PRUEBA con DNI No. 12345678');
  assert.equal(d.hay_conyuge, false);
  assert.deepEqual([d.dia_firma, d.mes_firma, d.anio_firma, d.fecha_firma_larga], ['17', 'diciembre', '2026', '17 de Diciembre de 2026']);
  assert.deepEqual(d.locales.map(l => [l.codigo, l.coeficiente]), [['A-1', '0.098%'], ['A-2', '0.098%'], ['C-9', '0.100%']]);
  assert.equal(d.locales_texto, 'A-1, A-2 Y C-9');
  assert.equal(d.ubicacion_texto, '1 ESQUINA Y 2 CENTROS');
  assert.equal(d.area_texto, '9M2 Y 10M2');
  assert.deepEqual([d.sep_monto, d.sep_letras, d.fecha_constancia], ['1,500.00', 'MIL QUINIENTOS', '01 de Agosto de 2026']);
  assert.deepEqual([d.monto_financiar, d.cuota_mensual, d.total_cuotas, d.t_cuota, d.t_amortizacion], ['134,800.00', '3,341.42', '200,485.15', '200,485.15', '134,800.00']);
  assert.equal(d.cuotas.length, 60);
  const c = datosPlantilla(socio({ estado_civil: 'CASADO', conyuge_nombre: 'CONYUGE DE PRUEBA', conyuge_dni: '87654321' }), P, '2026-12-17');
  assert.equal(c.comprador, 'PERSONA DE PRUEBA con DNI No. 12345678 y su cónyuge CONYUGE DE PRUEBA con DNI No. 87654321');
  assert.equal(c.hay_conyuge, true);
});

const comprador = (extra: Partial<Socio>) => socio({ tipo_socio: 'COMPRADOR', n_orden: 12, nombre: 'COMPRADORA DE PRUEBA', dni: '46000002',
  estado_civil: 'SOLTERA', descuento: 0, pago_anticipado: 1000, contrato_10: 13200, pago_3_meses: 14200, locales: [local('A-800', 71000, 'CENTRO')], ...extra });
const COMPRADOR_CUOTAS = comprador({ cocomprador_nombre: 'COCOMPRADOR DE PRUEBA', cocomprador_dni: '46000003' });
const COMPRADOR_CONTADO = comprador({ n_orden: 1, descuento: 10650, forma_pago: 'CONTADO', n_cuotas: null, inicio_cuotas: null });

test('compradores: 12-C, 20% + 20%, co-comprador firma y contado sin cuotas', () => {
  const c = datosPlantilla(COMPRADOR_CUOTAS, P, '2026-12-17');
  assert.deepEqual([c.n_orden, c.pct, c.es_cuotas, c.monto_financiar, c.cuota_mensual], ['12-C', 20, true, '42,600.00', '1,062.81']);
  assert.deepEqual([c.hay_conyuge, c.conyuge_nombre, c.conyuge_dni], [true, 'COCOMPRADOR DE PRUEBA', '46000003']);
  assert.equal(c.fecha_pago_3_meses, '17/03/2027'); // 3 meses tambien para compradores
  const k = datosPlantilla(COMPRADOR_CONTADO, P, '2026-12-17');
  assert.deepEqual([k.n_orden, k.es_contado, k.pct_contado, k.pago_firma, k.pago_final, k.total_pagar, k.cuotas.length, k.fecha_pago_3_meses],
    ['1-C', true, 40, '27,400.00', '31,950.00', '31,950.00', 0, '']);
  assert.deepEqual(faltantes('contrato', COMPRADOR_CONTADO, P), []); // al contado no pide cuotas
  assert.ok(faltantes('contrato', comprador({ cocomprador_nombre: 'X Y Z', cocomprador_dni: null }), P).some(f => f.includes('segundo titular')));
});

test('dos titulares: segundo titular o conyuge que tambien es titular, en Anexo I y constancia', () => {
  // socio A con dos personas que no son esposos (Excel: "[DNI RETIRADO] - [DNI RETIRADO]")
  const dos = socio({ estado_civil: 'SOLTERO', cocomprador_nombre: 'SEGUNDA PERSONA', cocomprador_dni: '[DNI RETIRADO]' });
  const a = datosPlantilla(dos, P, '2026-12-17');
  assert.deepEqual([a.nombre_anexo, a.dni_anexo], ['PERSONA DE PRUEBA y SEGUNDA PERSONA', '12345678 y [DNI RETIRADO]']);
  assert.ok(a.comprador.includes('y SEGUNDA PERSONA con DNI No. [DNI RETIRADO]'));
  // esposos que son los dos titulares: firma como conyuge y sale en el Anexo
  const esposos = socio({ estado_civil: 'CASADA', conyuge_nombre: 'ESPOSO DE PRUEBA', conyuge_dni: '[DNI RETIRADO]', conyuge_cotitular: true });
  const e = datosPlantilla(esposos, P, '2026-12-17');
  assert.deepEqual([e.nombre_anexo, e.dni_anexo], ['PERSONA DE PRUEBA y ESPOSO DE PRUEBA', '12345678 y [DNI RETIRADO]']);
  assert.ok(e.comprador.includes('y su cónyuge ESPOSO DE PRUEBA con DNI No. [DNI RETIRADO]'));
  // conyuge que solo firma (no titular): no sale en el Anexo
  const soloFirma = datosPlantilla({ ...esposos, conyuge_cotitular: false }, P, '2026-12-17');
  assert.deepEqual([soloFirma.nombre_anexo, soloFirma.dni_anexo], ['PERSONA DE PRUEBA', '12345678']);
  assert.equal(segundoTitular({ ...esposos, conyuge_cotitular: false }), null);
  // constancia de accionista con los dos
  const html = documentoConstancias([{ id: 'x', n_orden: 50, tipo_socio: 'A', item: null, nombre: 'TITULAR UNO', dni: '[DNI RETIRADO]',
    estado_civil: 'CASADA', nombre2: 'TITULAR DOS', dni2: '[DNI RETIRADO]', segundo_conyuge: true }], '2026-12-22', false, '/logo.png');
  assert.ok(html.includes('a la señora <b>TITULAR UNO</b> identificada con <b>DNI N° [DNI RETIRADO]</b> y al señor <b>TITULAR DOS</b> identificado con <b>DNI N° [DNI RETIRADO]</b>, como accionistas'));
  assert.ok(html.includes('TITULAR DOS<br>DNI: [DNI RETIRADO]'));
  const una = documentoConstancias([{ id: 'y', n_orden: 3, tipo_socio: 'A', item: null, nombre: 'SOLA', dni: '11111111',
    estado_civil: 'SOLTERA', nombre2: null, dni2: null, segundo_conyuge: false }], '2026-12-22', false, '/logo.png');
  assert.ok(una.includes('a la señora <b>SOLA</b>') && una.includes('como accionista de') && !una.includes('firmas tres'));
});

const DIRECTOR: Director = { id: 'd1', nombre: 'APELLIDO PRUEBA NOMBRE', dni: '11112222', cargo: 'Directora' };

test('fecha limite del 20%: firma + 3 meses (fin de mes si no existe el dia)', () => {
  assert.equal(fechaLimite20('2026-12-17'), '2027-03-17');
  assert.equal(sumarMeses('2026-11-30', 3), '2027-02-28');
  assert.equal(sumarMeses('2027-11-30', 3), '2028-02-29');
  assert.equal(datosPlantilla(socio(), P, '2026-12-17').fecha_pago_3_meses, '17/03/2027');
});

test('director elegido: nombre, DNI, cargo y trato', () => {
  const d = datosPlantilla(socio(), P, '2026-12-17', DIRECTOR);
  assert.deepEqual([d.director_nombre, d.director_nombre_titulo, d.director_dni, d.director_cargo, d.director_trato],
    ['APELLIDO PRUEBA NOMBRE', 'Apellido Prueba Nombre', '11112222', 'Directora', 'señora']);
  assert.equal(datosPlantilla(socio(), P, '2026-12-17', { ...DIRECTOR, cargo: 'Director' }).director_trato, 'señor');
});

test('faltantes bloquean documentos incompletos', () => {
  assert.deepEqual(faltantes('contrato', socio(), P), []);
  assert.ok(faltantes('contrato', socio({ estado_civil: 'CASADA' }), P).some(f => f.includes('cónyuge')));
  assert.ok(faltantes('contrato', socio({ dni: null }), P).includes('DNI válido del socio'));
  assert.ok(faltantes('contrato', socio({ locales: [] }), P).includes('al menos un local'));
  assert.deepEqual(faltantes('reglamento', socio({ locales: [], distrito: null }), P), []);
  assert.ok(faltantes('constancia', socio({ separacion_fecha: null }), P).includes('fecha de separación'));
});

// Las plantillas son privadas (supabase/privado/, fuera de git). Si estan, se valida que
// se llenen sin errores y sin dejar ningun {campo} sin reemplazar.
const DIR = 'supabase/privado/plantillas/';
for (const archivo of ['contrato.docx', 'anexo-i.docx', 'constancia.docx', 'reglamento.docx']) {
  test(`plantilla ${archivo} se llena completa`, { skip: !existsSync(DIR + archivo) && 'plantillas no disponibles' }, () => {
    for (const s of [socio(), socio({ estado_civil: 'CASADO', conyuge_nombre: 'CONYUGE DE PRUEBA', conyuge_dni: '87654321' }),
      COMPRADOR_CUOTAS, COMPRADOR_CONTADO]) {
      const doc = new Docxtemplater(new PizZip(readFileSync(DIR + archivo)), { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });
      doc.render(datosPlantilla(s, P, '2026-12-17', DIRECTOR));
      const xml = doc.getZip().file('word/document.xml')!.asText();
      const txt = xml.replace(/<[^>]+>/g, '');
      assert.ok(!/[{}]/.test(txt), 'quedó un {campo} sin llenar');
      assert.ok(txt.includes(s.nombre));
      assert.ok(txt.includes('APELLIDO PRUEBA NOMBRE') || txt.includes('Apellido Prueba Nombre'), 'falta el director elegido');
      assert.ok(txt.includes('11112222'), 'falta el DNI del director');
      const anexo = archivo === 'contrato.docx' || archivo === 'anexo-i.docx';
      if (anexo && s.tipo_socio !== 'COMPRADOR') {
        assert.equal(txt.includes('CONYUGE DE PRUEBA'), archivo === 'contrato.docx' && !!s.conyuge_nombre);
        assert.ok(txt.includes('0.098%') && !txt.includes('0.98%'));
        assert.ok(txt.includes('$200,485.15'));
        assert.ok(txt.includes('Contrato 10%') && txt.includes('CRONOGRAMA DE PAGOS'));
      }
      if (anexo && s === COMPRADOR_CUOTAS) {
        assert.ok(txt.includes('12-C') && txt.includes('Contrato 20%') && txt.includes('Máx. 3 meses 20%'));
        assert.ok(txt.includes('COMPRADORA DE PRUEBA y COCOMPRADOR DE PRUEBA'), 'el Anexo nombra a los dos compradores');
        assert.ok(txt.includes('CRONOGRAMA DE PAGOS') && !txt.includes('Pago final a la firma de contrato'));
      }
      if (anexo && s === COMPRADOR_CONTADO) {
        assert.ok(txt.includes('1-C') && txt.includes('PAGO AL CONTADO'));
        assert.ok(txt.includes('Pago 40% a la firma de contrato') && txt.includes('27,400.00') && txt.includes('31,950.00'));
        assert.ok(!txt.includes('CRONOGRAMA DE PAGOS') && !txt.includes('Nº de cuotas') && !txt.includes('Contrato 20%'), 'al contado no hay cuotas');
      }
      if (archivo === 'contrato.docx' && s === COMPRADOR_CUOTAS)
        assert.ok(txt.includes('COMPRADORA DE PRUEBA con DNI No. 46000002 y COCOMPRADOR DE PRUEBA con DNI No. 46000003'));
      // dos titulares: las firmas de anexos, constancia y reglamento llevan a los dos
      if (s === COMPRADOR_CUOTAS) {
        assert.ok(txt.includes('COMPRADORA DE PRUEBA Y COCOMPRADOR DE PRUEBA'), 'la firma nombra a los dos titulares');
        assert.ok(txt.includes('46000002 Y 46000003'), 'la firma lleva los dos DNI');
        if (archivo === 'reglamento.docx')
          assert.ok(txt.includes('Los suscritos, COMPRADORA DE PRUEBA y COCOMPRADOR DE PRUEBA, identificados con DNI Nº 46000002 y 46000003 respectivamente') && txt.includes('declaramos que en la fecha recibimos'));
      } else if (s.tipo_socio !== 'COMPRADOR' || s === COMPRADOR_CONTADO) {
        assert.ok(!/ Y CONYUGE DE PRUEBA/.test(txt), 'un conyuge que solo firma no es titular');
        if (archivo === 'reglamento.docx') assert.ok(txt.includes(`El suscrito, ${s.nombre} identificado con DNI Nº ${s.dni}`) && txt.includes('declaro que en la fecha recibo'));
      }
    }
  });
}
