// Las reglas de fecha están solo en TypeScript: los casos de shared-cases los prueban
// src/domain/dateRule.test.ts y statement.test.ts. Este script ya no genera nada; comprueba que
// los casos estén bien formados (con o sin --check, que se acepta por compatibilidad).
import { readFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(`../shared-cases/${name}`, import.meta.url), 'utf8'));
const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isRule = (rule, manual) =>
  (rule?.kind === 'day_of_month' && Number.isInteger(rule.day) && rule.day >= 1 && rule.day <= 31)
  || (rule?.kind === 'week_of_month' && ['1', '2', '3', '4', 'last'].includes(rule.week) && [1, 2, 3, 4, 5, 6, 7].includes(rule.weekday))
  || (manual && rule?.kind === 'manual');

const problems = [];
const check = (ok, what) => ok || problems.push(what);
for (const [i, c] of read('date-rules.json').entries()) {
  check(['resolveDateRule', 'nextOccurrence', 'lastOccurrence'].includes(c.fn), `date-rules ${i}: función desconocida ${c.fn}`);
  check(isRule(c.rule, false) && isDate(c.date) && isDate(c.expected), `date-rules ${i}: regla o fechas inválidas`);
}
for (const [i, c] of read('statements.json').entries()) {
  check(typeof c.name === 'string' && c.name !== '', `statements ${i}: sin nombre`);
  check(isRule(c.closing, true) && isRule(c.due, true), `statements ${i}: reglas inválidas`);
  check([c.lastClosesOn, c.lastDueOn, c.closesOn, c.dueOn].every(isDate), `statements ${i}: fechas inválidas`);
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
