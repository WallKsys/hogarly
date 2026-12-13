// Realtime solo relee las consultas que `TABLE_QUERIES` nombra: una clave nueva que no esté ahí queda vieja
// en pantalla sin que nada avise. Se juntan las claves del código, por el primer elemento.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TABLE_QUERIES } from '@/lib/realtime';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

/** Claves que a propósito no se releen ante un cambio, con su motivo. */
const SIN_AVISO: Record<string, string> = {};

const ROOT = join(__dirname, '../..');
const KEY = /(?:\bconst\s+\w*Key\s*=\s*\([^)]*\)\s*=>\s*|\bqueryKey:\s*)\[\s*'([a-z-]+)'/g;

function sources(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) ? [readFileSync(join(ROOT, path), 'utf8')] : [];
  });
}

const used = [...new Set(['app', 'src'].flatMap(sources).flatMap((code) => [...code.matchAll(KEY)].map((m) => m[1]!)))].sort();
const listened = [...new Set(Object.values(TABLE_QUERIES).flat())].sort();

test('toda consulta se relee cuando cambia lo que lee', () => {
  expect(used.length).toBeGreaterThan(20);
  expect(used.filter((key) => !listened.includes(key) && !(key in SIN_AVISO))).toEqual([]);
});

test('el mapa de Realtime no nombra consultas que ya no existen', () => {
  expect(listened.filter((key) => !used.includes(key))).toEqual([]);
});
