import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORY_ICON_SET, ICON_GROUPS } from '@/ui/categoryIconSet';

test('son 120, sin repetir, con nombre y repartidos en los 11 grupos', () => {
  expect(CATEGORY_ICON_SET).toHaveLength(120);
  expect(new Set(CATEGORY_ICON_SET.map((i) => i.key)).size).toBe(120);
  expect(ICON_GROUPS).toHaveLength(11);
  for (const { key, label } of CATEGORY_ICON_SET) expect({ key, label: label.length > 0 }).toEqual({ key, label: true });
  for (const group of ICON_GROUPS) {
    expect({ group, enough: CATEGORY_ICON_SET.filter((i) => i.group === group).length >= 10 }).toEqual({ group, enough: true });
  }
});

test('cada PNG de assets/category-icons está en el set y viceversa', () => {
  const files = readdirSync(join(__dirname, '..', '..', 'assets', 'category-icons')).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort();
  expect(files).toEqual(CATEGORY_ICON_SET.map((i) => i.key).sort());
});
