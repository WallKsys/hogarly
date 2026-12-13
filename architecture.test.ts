// Cada capa importa solo de las de abajo (docs/superpowers/specs/2026-12-13-hogarly-fronteras-design.md).
// Mira el código de producción, con los `import type` incluidos; las pruebas y sus ayudantes quedan fuera.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = __dirname;

type Layer = 'app' | 'features' | 'shared' | 'contract' | 'domain' | 'server';

const FOLDERS: [string, Layer][] = [
  ['app/', 'app'],
  ['src/features/', 'features'],
  ['src/ui/', 'shared'],
  ['src/lib/', 'shared'],
  ['src/offline/', 'shared'],
  ['src/i18n/', 'shared'],
  ['src/contract/', 'contract'],
  ['src/domain/', 'domain'],
  ['supabase/functions/', 'server'],
];

/** De qué capas puede importar cada una. */
const ALLOWED: Record<Layer, Layer[]> = {
  app: ['app', 'features', 'shared', 'contract', 'domain'],
  features: ['features', 'shared', 'contract', 'domain'],
  shared: ['shared', 'contract', 'domain'],
  contract: ['contract', 'domain'],
  domain: ['domain'],
  server: ['server', 'contract', 'domain'],
};

/** Paquetes externos permitidos; las capas que no figuran no tienen límite. */
const PACKAGES: Partial<Record<Layer, string[]>> = { domain: [], contract: ['zod'] };

const layerOf = (path: string): Layer | undefined => FOLDERS.find(([folder]) => `${path}/`.startsWith(folder))?.[1];

/** La ruta desde la raíz de lo importado, o `null` si es un paquete. */
function target(file: string, from: string): string | null {
  if (from.startsWith('@/')) return `src/${from.slice(2)}`;
  return from.startsWith('.') ? join(dirname(file), from) : null;
}

const IMPORTS = /(?:^\s*(?:import|export)\b[^'";]*?from\s*|^\s*import\s*|\b(?:import|require)\(\s*)['"]([^'"]+)['"]/gm;

function violations(file: string, source: string): string[] {
  const layer = layerOf(file);
  if (!layer) return [`${file}: su carpeta no tiene capa`];

  const found: string[] = [];
  const report = (from: string, why: string) => found.push(`${file} importa '${from}': ${why}`);
  for (const [, from = ''] of source.matchAll(IMPORTS)) {
    const path = target(file, from);
    if (path === null) {
      const packages = PACKAGES[layer];
      if (packages && !packages.includes(from)) report(from, `${layer} no usa ese paquete`);
      continue;
    }
    const other = layerOf(path);
    if (!other) report(from, 'eso no está en ninguna capa');
    else if (!ALLOWED[layer].includes(other)) report(from, `${layer} no importa de ${other}`);
    else if (layer === 'app' && path === 'src/lib/supabase') report(from, 'las pantallas pasan por un módulo');
  }
  // Las pantallas pueden usar `errorText` y `ApiError`, pero no llamar a la función `api`.
  if (layer === 'app' && /import\s*\{[^}]*\bcallApi\b[^}]*\}\s*from\s*['"]@\/lib\/api['"]/.test(source)) {
    report('callApi', 'las pantallas pasan por un módulo');
  }
  return found;
}

const isProduction = (path: string) =>
  /\.tsx?$/.test(path) && !/\.test\.tsx?$|\.d\.ts$/.test(path)
  && !path.startsWith('src/test/') && !path.startsWith('supabase/functions/api/test/');

function productionFiles(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return productionFiles(path);
    return isProduction(path) ? [path] : [];
  });
}

test.each([
  ['lo compartido no conoce los módulos', 'src/ui/x.ts', "import a from '@/features/y';"],
  ['el dominio no usa paquetes', 'src/domain/x.ts', "import { z } from 'zod';"],
  ['una ruta relativa cuenta igual', 'src/features/a/x.ts', "import b from '../../../app/y';"],
  ['las pantallas no llaman a api', 'app/x.tsx', "import { callApi } from '@/lib/api';"],
  ['las pantallas no consultan la base', 'app/x.tsx', "import { supabase } from '@/lib/supabase';"],
  ['el servidor no usa código de la app', 'supabase/functions/x/y.ts', "import type { A } from '@/features/y';"],
  ['un import de varias líneas cuenta', 'src/ui/x.ts', "import {\n  a,\n  b,\n} from '@/features/y';"],
  ['una carpeta nueva necesita capa', 'src/nueva/x.ts', ''],
  ['con comillas dobles cuenta igual', 'src/ui/x.ts', 'import a from "@/features/y";'],
  ['las pantallas no llaman a api, con comillas dobles', 'app/x.tsx', 'import { callApi } from "@/lib/api";'],
])('marca la infracción: %s', (_case, file, source) => {
  expect(violations(file, source)).toHaveLength(1);
});

test('las pantallas pueden mostrar el texto de un error', () => {
  expect(violations('app/x.tsx', "import { ApiError, errorText } from '@/lib/api';")).toEqual([]);
});

test('el código respeta las capas', () => {
  const files = ['app', 'src', 'supabase/functions'].flatMap(productionFiles);
  expect(files.length).toBeGreaterThan(100);
  expect(files.flatMap((file) => violations(file, readFileSync(join(ROOT, file), 'utf8')))).toEqual([]);
});
