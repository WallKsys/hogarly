// Ninguna pantalla sin ayuda: cada ruta dice cuál es la suya, y cada ayuda se usa en algún lado.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { screenHelp, type ScreenId } from '@/i18n/screenHelp';

const ROOT = join(__dirname, '../../..');

/** La ayuda de cada ruta de `app/`. `null`: no tiene nada que explicar. */
const ROUTE_HELP: Record<string, ScreenId[] | null> = {
  '_layout.tsx': null,
  '+not-found.tsx': null,
  '(auth)/ingresar.tsx': null,
  '(onboarding)/_layout.tsx': null,
  '(onboarding)/hogar.tsx': ['crear-hogar'],
  '(onboarding)/periodo.tsx': ['crear-periodo'],
  '(onboarding)/miembros.tsx': ['crear-miembros'],
  '(tabs)/_layout.tsx': null,
  '(tabs)/index.tsx': ['inicio'],
  '(tabs)/gastos.tsx': ['gastos'],
  '(tabs)/nuevo.tsx': null,
  '(tabs)/saldos.tsx': ['saldos'],
  '(tabs)/analisis.tsx': ['analisis'],
  'buscar.tsx': ['buscar'],
  'no-enviados.tsx': ['sin-enviar'],
  'carga/index.tsx': ['cargar-gasto', 'cargar-reintegro', 'cargar-fijo'],
  'gasto/[id].tsx': ['gasto'],
  'fijo/[id].tsx': ['fijo'],
  'fijo/confirmar/[id].tsx': ['confirmar-fijo'],
  'saldos/[otherId].tsx': ['saldo-detalle'],
  'configuracion/_layout.tsx': null,
  'configuracion/index.tsx': ['configuracion'],
  'configuracion/acerca.tsx': null,
  'configuracion/ayuda/index.tsx': null,
  'configuracion/ayuda/[tema].tsx': null,
  'configuracion/perfil.tsx': ['perfil'],
  'configuracion/miembros.tsx': ['miembros'],
  'configuracion/miembro/[id].tsx': ['miembro'],
  'configuracion/reparto.tsx': ['reparto'],
  'configuracion/invitaciones.tsx': ['invitaciones'],
  'configuracion/periodo.tsx': ['periodo'],
  'configuracion/tope.tsx': ['tope'],
  'configuracion/medios.tsx': ['medios'],
  'configuracion/medio/nuevo.tsx': ['medio-nuevo'],
  'configuracion/medio/[id]/index.tsx': ['medio'],
  'configuracion/medio/[id]/datos.tsx': ['medio-datos'],
  'configuracion/medio/[id]/tarjeta/[cardId].tsx': ['tarjeta'],
  'configuracion/medio/[id]/resumen/[statementId].tsx': ['resumen'],
  'configuracion/categorias.tsx': ['categorias'],
  'configuracion/salir.tsx': ['salir'],
};
// La pantalla de invitaciones recibidas no es una ruta: la dibuja la raíz.
const NOT_ROUTES: ScreenId[] = ['invitacion'];

const files = (folder: string): string[] => readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
  const path = `${folder}/${entry.name}`;
  return entry.isDirectory() ? files(path) : /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
});

test('cada ruta de la app dice qué ayuda muestra', () => {
  expect(files('app').map((f) => f.slice('app/'.length)).sort()).toEqual(Object.keys(ROUTE_HELP).sort());
});

test('cada ayuda está en la lista y alguna pantalla la muestra', () => {
  const listed = [...Object.values(ROUTE_HELP).flatMap((ids) => ids ?? []), ...NOT_ROUTES];
  expect([...listed].sort()).toEqual(Object.keys(screenHelp).sort());
  const code = [...files('app'), ...files('src/features')].map((f) => readFileSync(join(ROOT, f), 'utf8')).filter((s) => s.includes('ScreenHelp') || s.includes('<MethodPage help=')).join('\n');
  expect((Object.keys(screenHelp) as ScreenId[]).filter((id) => !code.includes(`'${id}'`) && !code.includes(`id="${id}"`) && !code.includes(`help="${id}"`))).toEqual([]);
});
