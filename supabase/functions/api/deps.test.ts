import pkg from '../../../package.json';
import deno from './deno.json';

// El contrato corre en la app (Node/Metro) y en la función (Deno): la misma versión en los dos.
test('zod es la misma versión en package.json y en deno.json', () => {
  expect(deno.imports.zod).toBe(`npm:zod@${pkg.dependencies.zod}`);
});

test('postgres, también: las pruebas usan el mismo cliente que la función', () => {
  expect(deno.imports.postgres).toBe(`npm:postgres@${pkg.devDependencies.postgres}`);
});
