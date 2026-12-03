// Categorías: las administra quien administra el hogar. Lo de 130_period_and_categories que hacía la
// app directo contra la base, ahora como operaciones; archivar pone la hora del servidor.
import type { Ctx } from '../db.ts';
import { toFailure } from '../errors.ts';
import { ANA, asMember, BETO, NOBODY, seedHome } from '../test/harness.ts';
import { parseCall, runCall } from './index.ts';

beforeEach(() => seedHome());

const NOW = new Date('2026-12-03T15:04:05.000Z');
const run = (ctx: Ctx, op: string, input: unknown) => runCall(ctx, parseCall({ op, input }));
const call = (userId: string, op: string, input: unknown) => asMember(userId, (ctx) => run(ctx, op, input), { now: NOW });
const as = <T>(userId: string, work: (ctx: Ctx) => Promise<T>) => asMember(userId, work, { now: NOW });
const failure = (promise: Promise<unknown>) => promise.then(
  () => { throw new Error('se esperaba un error'); },
  (e: unknown) => toFailure(e).error,
);
const fails = (ctx: Ctx, op: string, input: unknown) => failure(run(ctx, op, input));

const COMIDA = 'ca000000-0000-0000-0000-000000000000';
const AJENA = 'cb000000-0000-0000-0000-000000000000'; // del otro hogar
const create = async (ctx: Ctx, name: string, icon?: string) =>
  ((await run(ctx, 'saveCategory', { name, ...(icon && { icon }) })) as { categoryId: string }).categoryId;
const category = async ({ tx }: Ctx, id: string) =>
  (await tx`select name, icon, archived_at from public.categories where id = ${id}`)[0];

describe('saveCategory', () => {
  test('crea una en mi hogar, sin espacios de más', async () => {
    const row = await as(ANA, async (ctx) => {
      const id = await create(ctx, '  Viajes ', '✈️');
      return ctx.tx`select household_id, name, icon from public.categories where id = ${id}`;
    });
    expect(row).toEqual([{ household_id: '10000000-0000-0000-0000-000000000000', name: 'Viajes', icon: '✈️' }]);
  });

  test('repetida sin distinguir mayúsculas es already_exists', async () => {
    await as(ANA, async (ctx) => {
      expect(await fails(ctx, 'saveCategory', { name: ' comida ' })).toEqual({ key: 'already_exists' });
      const viajes = await create(ctx, 'Viajes');
      expect(await fails(ctx, 'saveCategory', { id: viajes, name: 'COMIDA' })).toEqual({ key: 'already_exists' });
    });
  });

  test('renombrarla con otras mayúsculas no choca consigo misma', async () => {
    const row = await as(ANA, async (ctx) => {
      await expect(run(ctx, 'saveCategory', { id: COMIDA, name: 'comida' })).resolves.toEqual({ categoryId: COMIDA });
      return category(ctx, COMIDA);
    });
    expect(row).toMatchObject({ name: 'comida' });
  });

  test('el ícono cambia solo si llega; null lo saca', async () => {
    const icons = await as(ANA, async (ctx) => {
      await run(ctx, 'saveCategory', { id: COMIDA, name: 'Comida', icon: '🍕' });
      const set = (await category(ctx, COMIDA))!.icon;
      await run(ctx, 'saveCategory', { id: COMIDA, name: 'Almuerzo' });
      const kept = (await category(ctx, COMIDA))!.icon;
      await run(ctx, 'saveCategory', { id: COMIDA, name: 'Almuerzo', icon: null });
      return [set, kept, (await category(ctx, COMIDA))!.icon];
    });
    expect(icons).toEqual(['🍕', '🍕', null]);
  });

  test('una de otro hogar o que no existe es not_found', async () => {
    expect(await failure(call(ANA, 'saveCategory', { id: AJENA, name: 'Mía' }))).toEqual({ key: 'not_found' });
    expect(await failure(call(ANA, 'saveCategory', { id: 'cf000000-0000-0000-0000-000000000000', name: 'Mía' })))
      .toEqual({ key: 'not_found' });
  });

  test('una archivada no se edita', async () => {
    await as(ANA, async (ctx) => {
      await run(ctx, 'archiveCategory', { id: COMIDA });
      expect(await fails(ctx, 'saveCategory', { id: COMIDA, name: 'Otra' })).toEqual({ key: 'rule', reason: 'archived' });
    });
  });

  test.each([
    ['sin nombre', { name: '   ' }],
    ['un nombre de más de 40', { name: 'x'.repeat(41) }],
    ['un id que no es un id', { id: 'comida', name: 'Comida' }],
    ['un campo de más', { name: 'Viajes', householdId: '20000000-0000-0000-0000-000000000000' }],
  ])('%s es bad_input', async (_what, input) => {
    expect(await failure(call(ANA, 'saveCategory', input))).toEqual({ key: 'bad_input' });
  });
});

describe('archiveCategory', () => {
  test('archivar libera el nombre y pone la hora del servidor', async () => {
    const { archived, again } = await as(ANA, async (ctx) => {
      await expect(run(ctx, 'archiveCategory', { id: COMIDA })).resolves.toBeNull();
      const again = await create(ctx, 'COMIDA');
      return { archived: await category(ctx, COMIDA), again: await category(ctx, again) };
    });
    expect(archived!.archived_at).toEqual(NOW);
    expect(again).toMatchObject({ name: 'COMIDA', archived_at: null });
  });

  test('archivarla otra vez (una respuesta perdida) no cambia la hora', async () => {
    const later = new Date(NOW.getTime() + 60_000);
    const archivedAt = await as(ANA, async (ctx) => {
      await run(ctx, 'archiveCategory', { id: COMIDA });
      await expect(runCall({ ...ctx, now: later }, parseCall({ op: 'archiveCategory', input: { id: COMIDA } }))).resolves.toBeNull();
      return (await category(ctx, COMIDA))!.archived_at;
    });
    expect(archivedAt).toEqual(NOW);
  });

  test('una de otro hogar es not_found', async () => {
    expect(await failure(call(ANA, 'archiveCategory', { id: AJENA }))).toEqual({ key: 'not_found' });
  });
});

describe('permisos', () => {
  test('un miembro común no crea, no edita ni archiva: no_permission', async () => {
    expect(await failure(call(BETO, 'saveCategory', { name: 'Viajes' }))).toEqual({ key: 'no_permission' });
    expect(await failure(call(BETO, 'saveCategory', { id: COMIDA, name: 'Mía' }))).toEqual({ key: 'no_permission' });
    expect(await failure(call(BETO, 'archiveCategory', { id: COMIDA }))).toEqual({ key: 'no_permission' });
    expect(await as(BETO, (ctx) => category(ctx, COMIDA))).toMatchObject({ name: 'Comida', archived_at: null });
  });

  test('sin hogar es no_household', async () => {
    expect(await failure(call(NOBODY, 'saveCategory', { name: 'Viajes' }))).toEqual({ key: 'no_household' });
    expect(await failure(call(NOBODY, 'archiveCategory', { id: COMIDA }))).toEqual({ key: 'no_household' });
  });
});
