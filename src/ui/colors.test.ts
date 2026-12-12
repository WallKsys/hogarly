/// <reference types="node" />
// Reglas del rediseño que se revisan leyendo el código: lo que no pasa por el tema no cambia en oscuro.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(__dirname, '..', '..');
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);
const files = [...walk(join(root, 'app')), ...walk(join(root, 'src'))]
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({ path: relative(root, file), code: readFileSync(file, 'utf8') }));
const offenders = (matches: (f: (typeof files)[number]) => boolean) => files.filter(matches).map((f) => f.path);

test('los colores salen del tema', () => {
  expect(offenders((f) => f.path !== 'src/ui/theme.ts' && /#[0-9a-fA-F]{3,8}\b|rgba?\(|'(white|black)'/.test(f.code))).toEqual([]);
});

test('todo texto nativo pasa por src/ui', () => {
  expect(offenders((f) => !f.path.startsWith('src/ui/') && /import \{[^}]*\b(Text|TextInput)\b[^}]*\} from 'react-native'/.test(f.code))).toEqual([]);
});

test('las pantallas interiores tienen flecha para volver', () => {
  // Sin flecha: las pestañas, el ingreso, el primer paso del alta y lo que se ve sin navegación.
  const without = (path: string) => path.startsWith('app/(tabs)/') || path === 'app/_layout.tsx' || path.startsWith('app/(auth)/') || path === 'app/(onboarding)/hogar.tsx';
  expect(offenders((f) => f.path.startsWith('app/') && !without(f.path) && /<Screen(?! back\b)[\s>]/.test(f.code))).toEqual([]);
  expect(offenders((f) => f.path === 'src/features/payment-methods/MethodPage.tsx' && /<Screen(?! back\b)[\s>]/.test(f.code))).toEqual([]);
});
