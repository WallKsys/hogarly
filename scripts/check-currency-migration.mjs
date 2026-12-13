// La migración de monedas no mueve ningún saldo: arma la base local como estaba antes, carga un hogar, saca una
// foto de saldos y versiones, migra y compara. Deja la base como la deja `db:reset`.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';

const BEFORE = '20261215000024';
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const cli = (...args) => execFileSync('npx', ['supabase', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
const member = (prefix) => `${prefix}000000-0000-0000-0000-000000000000`;
const user = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
/** Quién mira y el saldo de quién: `null` es el propio; Ana además responde por la abuela y el fondo. */
const VIEWS = [['a1', null], ['a1', '1d'], ['a1', '1e'], ['b1', null], ['c1', null]];

async function connected(work) {
  const sql = postgres(DB, { max: 1, prepare: false, onnotice: () => {} });
  try {
    return await work(sql);
  } finally {
    await sql.end();
  }
}

/** Las ayudas de pgTAP, sin la prueba que traen al final (correría dentro de una transacción que se deshace). */
async function seed(sql) {
  const helpers = readFileSync(new URL('../supabase/tests/00_helpers.test.sql', import.meta.url), 'utf8');
  await sql.unsafe(helpers.split(/^begin;$/m)[0]);
  await sql.unsafe(`
    select tests.seed_home();
    select tests.seed_balances();
    select tests.tx('1a', -2000000, 'common', 'open', '{"1a":-1000000,"1b":-1000000}');
    select tests.confirm_payments();
    delete from public.transaction_shares where transaction_id in (select id from public.transactions where visibility = 'private');
    delete from public.transactions where visibility = 'private';
    update public.household_members set visibility = 'open' where household_id = '10000000-0000-0000-0000-000000000000';
    insert into public.settlement_payments (household_id, from_member_id, to_member_id, amount_minor, paid_on, created_by_member_id)
    values ('10000000-0000-0000-0000-000000000000', '${member('1b')}', '${member('1a')}', 100, private.household_today('10000000-0000-0000-0000-000000000000'), '${member('1b')}');
    insert into public.recurring_expenses (id, household_id, concept, category_id, payment_method_id, paid_by_member_id, estimated_minor,
      date_rule, scope, visibility, starts_on, created_by_member_id)
    values (gen_random_uuid(), '10000000-0000-0000-0000-000000000000', 'Alquiler', 'ca000000-0000-0000-0000-000000000000',
      'da000000-0000-0000-0000-000000000000', '${member('1a')}', 500, '{"kind":"day_of_month","day":5}', 'common', 'open', private.household_today('10000000-0000-0000-0000-000000000000'), '${member('1a')}');
    insert into public.budget_configs (household_id, amount_minor) values ('10000000-0000-0000-0000-000000000000', 100000);
  `);
}

async function photo(sql) {
  const balances = [];
  for (const [viewer, subject] of VIEWS) {
    await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user(viewer), role: 'authenticated' })}, true)`;
      await tx`set local role authenticated`;
      const pairs = await tx`select * from public.my_balances(${subject && member(subject)}) order by other_member_id`;
      const mine = subject ? member(subject) : (await tx`select private.my_member_id() as id`)[0].id;
      const details = [];
      for (const pair of pairs) {
        details.push(await tx`select * from public.balance_breakdown(${mine}, ${pair.other_member_id})
                               order by occurred_on, amount_minor, kind, status`);
      }
      const transfers = await tx`select * from public.household_transfers() order by debtor_id, creditor_id`;
      balances.push({ viewer, subject, pairs: [...pairs], details: details.map((d) => [...d]), transfers: [...transfers] });
    });
  }
  const versions = await sql`
    select 'compra' as kind, id, version from public.purchases
    union all select 'fijo', id, version from public.recurring_expenses
    union all select 'pago', id, version from public.settlement_payments
    order by 1, 2`;
  return { balances, versions: [...versions] };
}

const failures = [];
try {
  cli('db', 'reset', '--version', BEFORE);
  const before = await connected(async (sql) => { await seed(sql); return photo(sql); });
  cli('migration', 'up', '--local');
  const after = await connected(photo);

  if (before.balances.flatMap((b) => b.pairs).length === 0 || before.balances.flatMap((b) => b.transfers).length === 0) {
    failures.push('La foto de antes no tiene saldos o transferencias: la comprobación no probaría nada.');
  }
  const currencies = new Set();
  const stripped = JSON.parse(JSON.stringify(after), (key, value) => {
    if (key !== 'currency_code') return value;
    currencies.add(value);
    return undefined;
  });
  if ([...currencies].join() !== 'ARS') failures.push(`Monedas después de migrar: ${[...currencies].join()} (se esperaba solo ARS).`);
  const [was, is] = [JSON.stringify(before, null, 1).split('\n'), JSON.stringify(stripped, null, 1).split('\n')];
  const at = was.findIndex((line, i) => line !== is[i]);
  if (at !== -1 || was.length !== is.length) {
    const from = Math.max((at === -1 ? Math.min(was.length, is.length) : at) - 6, 0);
    failures.push(`Cambió algo.\nAntes:\n${was.slice(from, from + 10).join('\n')}\nDespués:\n${is.slice(from, from + 10).join('\n')}`);
  }
  const [{ count }] = await connected((sql) => sql`
    select count(*)::int as count from (
      select household_id, currency_code from public.purchases
      union all select household_id, currency_code from public.transactions
      union all select household_id, currency_code from public.recurring_expenses
      union all select household_id, currency_code from public.settlement_payments
      union all select household_id, currency_code from public.budget_configs) x
    join public.households h on h.id = x.household_id where x.currency_code <> h.currency_code`);
  if (count !== 0) failures.push(`${count} filas quedaron en una moneda que no es la del hogar.`);
} finally {
  cli('db', 'reset');
}

if (failures.length > 0) {
  console.error(failures.join('\n\n'));
  process.exit(1);
}
console.log('Saldos idénticos antes y después de migrar.');
