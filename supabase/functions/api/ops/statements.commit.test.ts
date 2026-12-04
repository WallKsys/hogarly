// Lo que solo se ve con transacciones de verdad (lo de 210_lock_only_to_create): leer los
// resúmenes no bloquea el hogar; solo se bloquea para crear el que falta, y dos a la vez no lo
// crean dos veces. Cada prueba arma un hogar propio y lo borra.
import type { Ctx } from '../db.ts';
import { as, newHome, owner, run, waiting, whileLocked } from '../test/commit.ts';

/** Un hogar con una tarjeta a mano de Ana, con sus tres resúmenes por vencer en tres períodos. */
async function homeWithCard() {
  const home = await newHome({ withCycle: true });
  const [ana] = await owner`select id from public.household_members where user_id = ${home.ana}`;
  await owner`insert into public.billing_cycles (household_id, seq, starts_on, ends_on) values
              (${home.id}, 1, current_date + 31, current_date + 60), (${home.id}, 2, current_date + 61, current_date + 90)`;
  const [method] = await owner`insert into public.payment_methods (household_id, name, payer_member_id, closing_rule, due_rule)
                               values (${home.id}, 'Tarjeta', ${ana!.id}, '{"kind":"manual"}', '{"kind":"manual"}') returning id`;
  await owner`insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
              select ${home.id}, ${method!.id}, c.id, current_date + 3 + 30 * c.seq, current_date + 8 + 30 * c.seq
                from public.billing_cycles c where c.household_id = ${home.id}`;
  return { ...home, methodId: method!.id as string };
}

const count = async (methodId: string) =>
  (await owner`select count(*)::int as n from public.card_statements where payment_method_id = ${methodId}`)[0]!.n as number;

test('con tres por vencer, prepareStatements no bloquea el hogar; si falta uno, sí, y lo crea', async () => {
  const home = await homeWithCard();
  const noWait = <T>(work: (ctx: Ctx) => Promise<T>) => as(home.ana, async (ctx) => {
    await ctx.tx`set local lock_timeout = '1s'`;
    return work(ctx);
  });
  await whileLocked(home.id, async () => {
    await expect(noWait((ctx) => run(ctx, 'prepareStatements', { methodId: home.methodId }))).resolves.toBeNull();
  });
  await owner`delete from public.card_statements where payment_method_id = ${home.methodId}
              and cycle_id = (select id from public.billing_cycles where household_id = ${home.id} and seq = 2)`;
  await whileLocked(home.id, async () => {
    await expect(noWait((ctx) => run(ctx, 'prepareStatements', { methodId: home.methodId }))).rejects.toMatchObject({ code: '55P03' });
  });
  await expect(as(home.ana, (ctx) => run(ctx, 'prepareStatements', { methodId: home.methodId }))).resolves.toBeNull();
  expect(await count(home.methodId)).toBe(3);
});

test('dos prepareStatements a la vez con uno faltante lo crean una sola vez', async () => {
  const home = await homeWithCard();
  await owner`delete from public.card_statements where payment_method_id = ${home.methodId}
              and cycle_id = (select id from public.billing_cycles where household_id = ${home.id} and seq = 2)`;
  let both: Promise<unknown[]> = Promise.resolve([]);
  await whileLocked(home.id, async () => {
    both = Promise.all([
      as(home.ana, (ctx) => run(ctx, 'prepareStatements', { methodId: home.methodId })),
      as(home.ana, (ctx) => run(ctx, 'prepareStatements', { methodId: home.methodId })),
    ]);
    await waiting(2);
  });
  expect(await both).toEqual([null, null]);
  expect(await count(home.methodId)).toBe(3);
});
