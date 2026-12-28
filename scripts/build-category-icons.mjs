// Baja los PNG de Noto Emoji (2D, 128 px; imágenes bajo Apache 2.0) que faltan y escribe src/ui/categoryIconSet.ts.
// Uso: node scripts/build-category-icons.mjs
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'assets', 'category-icons');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
mkdirSync(dir, { recursive: true });

for (const { key, cp } of manifest) {
  const file = join(dir, `${key}.png`);
  if (existsSync(file)) continue;
  const res = await fetch(`https://raw.githubusercontent.com/googlefonts/noto-emoji/main/2D/png/128/emoji_u${cp}.png`);
  if (!res.ok) throw new Error(`${key}: ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

const groups = [...new Set(manifest.map((m) => m.group))];
const rows = manifest.map(({ key, label, group }) =>
  `  { key: '${key}', label: ${JSON.stringify(label)}, group: '${group}', source: require('../../assets/category-icons/${key}.png') as ImageSourcePropType },`);
writeFileSync(join(root, 'src', 'ui', 'categoryIconSet.ts'), `// Generado por scripts/build-category-icons.mjs: no editar a mano.
import type { ImageSourcePropType } from 'react-native';

export const ICON_GROUPS = [${groups.map((g) => `'${g}'`).join(', ')}] as const;
export type IconGroup = (typeof ICON_GROUPS)[number];

export const CATEGORY_ICON_SET = [
${rows.join('\n')}
] as const;

export type IconKey = (typeof CATEGORY_ICON_SET)[number]['key'];

export const iconSource = (key: IconKey): ImageSourcePropType => CATEGORY_ICON_SET.find((i) => i.key === key)!.source;
`);
console.log(`${manifest.length} íconos`);
