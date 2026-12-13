// Cada función se publica con su propia lista de dependencias (`deno.json`). Jest corre en Node y no
// se entera si falta una: la función recién falla al arrancar, ya publicada.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const FUNCTIONS = __dirname;
const SRC = resolve(FUNCTIONS, '../../src');

/** Los paquetes que alcanza `entry`, siguiendo también los `import type`: Deno los resuelve igual. */
function packages(entry: string): string[] {
  const seen = new Set<string>();
  const found = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, from] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\b[^;]*?from\s+'([^']+)'/gms)) {
      if (from!.startsWith('.')) walk(join(dirname(file), from!));
      else if (from!.startsWith('@/')) walk(join(SRC, from!.slice(2)));
      else found.add(from!);
    }
  };
  walk(entry);
  return [...found].sort();
}

test.each(['api', 'delete-account', 'send-notifications'])('la función %s declara todo lo que importa', (name) => {
  const config = join(FUNCTIONS, name, 'deno.json');
  expect(existsSync(config)).toBe(true);
  const declared = Object.keys(JSON.parse(readFileSync(config, 'utf8')).imports);
  expect(packages(join(FUNCTIONS, name, 'index.ts')).filter((p) => !declared.includes(p) && !/^(node|npm|jsr):/.test(p))).toEqual([]);
});
