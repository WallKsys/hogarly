// El tope del hogar y sus umbrales: los cambia quien administra el hogar. Gana el último que guarda.
import type { Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, BETO, NOBODY, seedHome, ZOE } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

beforeEach(() => seedHome());

const run = (ctx: Ctx, input: unknown) => runCall(ctx, parseCall({ op: 'setBudget', input }));
const call = (userId: string, input: unknown) => asMember(userId, (ctx) => run(ctx, input));
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);
const budgets = ({ tx }: Ctx) => tx`select household_id, amount_minor::int as amount, thresholds from public.budget_configs order by household_id`;
const CASA = '10000000-0000-0000-0000-000000000000';
const OTRA = '20000000-0000-0000-0000-000000000000';

test('pone el tope de mi hogar y, la segunda vez, lo cambia; los umbrales quedan en orden', async () => {
  const rows = await asMember(ANA, async (ctx) => {
    await expect(run(ctx, { amountMinor: 50_000_000, thresholds: [75, 90, 100] })).resolves.toBeNull();
    await expect(run(ctx, { amountMinor: 60_000_000, thresholds: [100, 50] })).resolves.toBeNull();
    return budgets(ctx);
  });
  expect(rows).toEqual([{ household_id: CASA, amount: 60_000_000, thresholds: [50, 100] }]);
});

test('cada hogar el suyo', async () => {
  await asMember(ANA, (ctx) => run(ctx, { amountMinor: 1_000, thresholds: [100] }));
  const rows = await asMember(ZOE, async (ctx) => {
    await run(ctx, { amountMinor: 2_000, thresholds: [80] });
    return budgets(ctx);
  });
  expect(rows).toEqual([{ household_id: OTRA, amount: 2_000, thresholds: [80] }]);
});

test('un miembro común no lo cambia: no_permission', async () => {
  expect(await failure(call(BETO, { amountMinor: 1_000, thresholds: [100] }))).toEqual({ key: 'no_permission' });
});

test('sin hogar es no_household', async () => {
  expect(await failure(call(NOBODY, { amountMinor: 1_000, thresholds: [100] }))).toEqual({ key: 'no_household' });
});

test.each([
  ['un tope en cero', { amountMinor: 0, thresholds: [100] }],
  ['un tope con decimales', { amountMinor: 10.5, thresholds: [100] }],
  ['sin umbrales', { amountMinor: 1_000, thresholds: [] }],
  ['más de cinco umbrales', { amountMinor: 1_000, thresholds: [10, 20, 30, 40, 50, 60] }],
  ['un umbral fuera de 1 a 200', { amountMinor: 1_000, thresholds: [0, 100] }],
  ['un umbral repetido', { amountMinor: 1_000, thresholds: [90, 90] }],
  ['el hogar como dato', { amountMinor: 1_000, thresholds: [100], householdId: OTRA }],
])('%s es bad_input', async (_what, input) => {
  expect(await failure(call(ANA, input))).toEqual({ key: 'bad_input' });
});

const currency = async ({ tx }: Ctx) => (await tx`select currency_code::text as c from public.budget_configs`)[0]!.c as string;

test('el tope nace en la moneda del hogar; guardarlo sin moneda conserva la suya y con moneda la cambia', async () => {
  const got = await asMember(ANA, async (ctx) => {
    await run(ctx, { amountMinor: 1_000, thresholds: [100] });
    const born = await currency(ctx);
    await run(ctx, { amountMinor: 1_000, thresholds: [100], currencyCode: 'USD' });
    const changed = await currency(ctx);
    await run(ctx, { amountMinor: 2_000, thresholds: [100] });
    return [born, changed, await currency(ctx)];
  });
  expect(got).toEqual(['ARS', 'USD', 'USD']);
});

test('un tope en una moneda que no existe es bad_input', async () => {
  expect(await failure(call(ANA, { amountMinor: 1_000, thresholds: [100], currencyCode: 'XYZ' }))).toEqual({ key: 'bad_input' });
});
