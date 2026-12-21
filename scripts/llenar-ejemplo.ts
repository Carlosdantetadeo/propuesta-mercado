// Llena las plantillas con el socio de ejemplo de los Word oficiales (datos privados, fuera
// de git) para que Word las pagine. Lo usa scripts/saltos-word.py.
// Uso: npx tsx scripts/llenar-ejemplo.ts <carpeta-salida>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import { datosPlantilla, type Director } from '../src/lib/documentos/datos';

const salida = process.argv[2];
if (!salida) throw new Error('Falta la carpeta de salida');
mkdirSync(salida, { recursive: true });

const PRIV = JSON.parse(readFileSync('supabase/privado/datos_privados.json', 'utf8'));
const E = PRIV.ejemplo_plantillas, D = PRIV.directora_plantilla;
const P: any = { tea: 0.17, desgravamen_mensual: 0.0005, portes_mensual: 10, moneda: 'DÓLARES AMERICANOS', banco: 'CAJA PIURA',
  titular_cuenta: 'TITULAR', cuenta_dolares: '1', cci_dolares: '2', cuenta_soles: '3', cci_soles: '4' };
const loc = (codigo: string, precio: number, ubicacion: string) => ({ orden: 0, codigo, area: 9, coeficiente: 0.00098, rubro: null, ubicacion, precio });
const S: any = { n_orden: 135, nombre: E.nombre, dni: E.dni, copia_dni: true, fecha_nacimiento: '1978-07-16', dni_caducidad: '2030-11-06',
  dni_no_caduca: false, telefono: E.telefono, direccion: E.direccion, estado_civil: 'CASADO', ciudad: 'LIMA', distrito: 'COMAS',
  rubro: 'FRUTAS Y VERDURAS', aporte: 1500, tipo_comprador: 'COMERCIANTE', conyuge_nombre: 'CONYUGE DE PRUEBA EJEMPLO', conyuge_dni: '12345678', conyuge_cotitular: false, cocomprador_nombre: null, cocomprador_dni: null, forma_pago: 'CUOTAS', tipo_socio: 'C',
  locales: [loc('A-811', 66000, 'ESQUINA'), loc('A-813', 55000, 'CENTRO'), loc('A-865', 55000, 'CENTRO')], descuento: 7500,
  pago_anticipado: 1500, contrato_10: 15350, pago_3_meses: 16850, n_cuotas: 60, inicio_cuotas: '2028-01-30',
  separacion_monto: 1500, separacion_fecha: '2026-08-01' };
const DIRECTOR: Director = { id: 'ejemplo', nombre: D.nombre, dni: D.dni, cargo: 'Directora' };

for (const a of ['contrato', 'anexo-i', 'constancia', 'reglamento']) {
  const d = new Docxtemplater(new PizZip(readFileSync(`supabase/privado/plantillas/${a}.docx`)), { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });
  d.render(datosPlantilla(S, P, '2026-12-17', DIRECTOR));
  writeFileSync(`${salida}/${a}.docx`, d.getZip().generate({ type: 'nodebuffer' }));
}
console.log('ejemplos llenos en', salida);
