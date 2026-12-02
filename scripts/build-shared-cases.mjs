// Genera la prueba SQL a partir de los mismos casos que usa TypeScript.
// Con --check no escribe: falla si el archivo generado quedó desactualizado.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../shared-cases/date-rules.json', import.meta.url);
const statementSource = new URL('../shared-cases/statements.json', import.meta.url);
const target = new URL('../supabase/tests/15_shared_date_rules.test.sql', import.meta.url);
const sqlNames = {
  resolveDateRule: 'private.resolve_date_rule',
  nextOccurrence: 'private.next_occurrence',
  lastOccurrence: 'private.last_occurrence',
};

const cases = JSON.parse(readFileSync(source, 'utf8'));
const text = (value) => `'${String(value).replaceAll("'", "''")}'`;
const lines = cases.map(({ fn, rule, date, expected }) => {
  if (!sqlNames[fn]) throw new Error(`Función desconocida: ${fn}`);
  return `select is(${sqlNames[fn]}(${text(JSON.stringify(rule))}, ${text(date)}), ${text(expected)}::date, ${text(`${fn} ${date}`)});`;
});
const statements = JSON.parse(readFileSync(statementSource, 'utf8'));
for (const s of statements) {
  lines.push(`select is((select closes_on || '/' || due_on from private.next_statement(${[
    text(JSON.stringify(s.closing)), text(JSON.stringify(s.due)), text(s.lastClosesOn), text(s.lastDueOn),
  ].join(', ')})), ${text(`${s.closesOn}/${s.dueOn}`)}, ${text(s.name)});`);
}
const sql = [
  '-- Generado por scripts/build-shared-cases.mjs. No editar a mano.',
  'begin;',
  `select plan(${lines.length});`,
  '',
  ...lines,
  '',
  'select * from finish();',
  'rollback;',
  '',
].join('\n');

if (process.argv.includes('--check')) {
  if (!existsSync(target) || readFileSync(target, 'utf8') !== sql) {
    console.error('La prueba SQL no coincide con shared-cases. Correr: npm run cases:build');
    process.exit(1);
  }
} else {
  writeFileSync(target, sql);
}
