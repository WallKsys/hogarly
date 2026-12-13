// Los cinco hogares saldando todo: cada deuda que aparece se tiene que poder pagar y confirmar con las operaciones de
// `api`, con las personas que usan la app, y al final nadie le debe nada a nadie.
import { todayIn } from '@/domain/dateRule.ts';
import { account, buy, call, create, inviteAndJoin, look, memberOf, NOW, seedUsers, TZ } from './test/households.ts';

beforeEach(seedUsers);

type Debt = { from: string; to: string; minor: number };
const cash = (n: number) => look(n, async (tx) => (await tx`select id from public.payment_methods where payer_member_id is null`)[0]!.id as string);
const unconnected = (n: number, name: string) => look(n, async (tx) => (await tx`select id from public.household_members where display_name = ${name}`)[0]!.id as string);
const total = (minor: number) => ({ amount: { kind: 'total' as const, minor } });
const between = (a: string, b: string) => ({ split: { scope: 'partial', basis: 'equal', parts: [{ memberId: a, value: 1 }, { memberId: b, value: 1 }] } });

/** Lo que se debe, mirado por quienes usan la app: lo propio y lo de quienes tienen a cargo. */
async function debts(people: number[]): Promise<Debt[]> {
  const found = new Map<string, Debt>();
  for (const n of people) {
    const mine = await memberOf(n);
    const views = await look(n, async (tx) => (await tx`
      select id from public.household_members where id = ${mine} or guardian_member_id = ${mine}`).map((r) => r.id as string));
    for (const view of views) {
      const rows = await look(n, (tx) => tx`select other_member_id as other, owed_minor::int as owed from public.my_balances(${view})`);
      for (const r of rows) {
        if (r.owed === 0) continue;
        const debt = r.owed > 0 ? { from: view, to: r.other as string, minor: r.owed as number } : { from: r.other as string, to: view, minor: -(r.owed as number) };
        found.set(`${debt.from}>${debt.to}`, debt);
      }
    }
  }
  return [...found.values()];
}

/** El primero que puede: las operaciones contestan no_permission (o no_encontrado) a los demás. */
async function first<T>(people: number[], act: (n: number) => Promise<T>): Promise<{ n: number; result: T } | null> {
  for (const n of people) {
    try {
      return { n, result: await act(n) };
    } catch (e) {
      const key = (e as { key?: string }).key;
      if (key !== 'no_permission' && key !== 'not_found') throw e;
    }
  }
  return null;
}

async function settle(people: number[], debt: Debt) {
  const id = crypto.randomUUID();
  const registered = await first(people, (n) => call<{ status: string }>(n, 'registerPayment', {
    id, fromId: debt.from, toId: debt.to, amount: debt.minor, paidOn: todayIn(TZ, NOW),
  }));
  expect([debt, registered !== null]).toEqual([debt, true]);
  if (registered!.result.status === 'pending') {
    expect([debt, await first(people, (n) => call(n, 'confirmPayment', { paymentId: id, version: 1 })) !== null]).toEqual([debt, true]);
  }
}

async function settleAll(people: number[]) {
  const before = await debts(people);
  expect(before.length).toBeGreaterThan(0);
  // Quien cobra y usa la app carga "me pagaron" y queda en un solo paso.
  const users = new Map<string, number>();
  for (const n of people) users.set(await memberOf(n), n);
  for (const debt of before) {
    const creditor = users.get(debt.to);
    if (creditor === undefined) {
      await settle(people, debt);
      continue;
    }
    const result = await call<{ status: string }>(creditor, 'registerPayment', {
      id: crypto.randomUUID(), fromId: debt.from, toId: debt.to, amount: debt.minor, paidOn: todayIn(TZ, NOW),
    });
    expect([debt, result.status]).toEqual([debt, 'confirmed']);
  }
  expect(await debts(people)).toEqual([]);
}

test('1. Pareja: cada uno pagó algo', async () => {
  await create(1, 'Uno');
  await inviteAndJoin(1, 2, 'member');
  const efectivo = await cash(1);
  await buy(1, efectivo, total(10000));
  await buy(2, efectivo, total(3000));
  await settleAll([1, 2]);
});

test('2. Pareja según ingresos, con una persona sin app que debe y a la que le deben', async () => {
  await create(3, 'Dos', { unconnected: [{ displayName: 'Peque', splitWeight: 1 }] });
  await inviteAndJoin(3, 4, 'admin');
  const [m3, m4, peque] = [await memberOf(3), await memberOf(4), await unconnected(3, 'Peque')];
  const efectivo = await cash(3);
  await buy(3, efectivo, { ...total(10000), ...between(m3, peque) });           // el peque le debe a su responsable
  await buy(4, efectivo, { ...total(4000), ...between(m4, peque) });            // y a la otra persona
  await buy(3, efectivo, { ...total(6000), paidById: peque, ...between(m3, peque) }); // su responsable le debe
  await buy(4, efectivo, { ...total(8000), paidById: peque, ...between(m4, peque) }); // la otra le debe
  await settleAll([3, 4]);
});

test('3. Roommates con un privado, y uno que se va debiendo', async () => {
  await create(5, 'Tres');
  await inviteAndJoin(5, 6, 'member');
  await inviteAndJoin(5, 7, 'member');
  await call(7, 'setMyProfile', { displayName: 'Siete', visibility: 'private' });
  const m6 = await memberOf(6);
  const efectivo = await cash(5);
  await buy(5, efectivo, total(9000));
  await buy(7, efectivo, total(3000));
  await call(5, 'deactivateMember', { id: m6, guardianId: await memberOf(5), archive: true, allowBalance: true });
  await settleAll([5, 7]);
});

test('4. Familia con fondo y un hijo sin app', async () => {
  await create(8, 'Cuatro', { unconnected: [{ displayName: 'Hijo', splitWeight: 0 }] });
  await inviteAndJoin(8, 9, 'admin');
  const [m8, m9, hijo] = [await memberOf(8), await memberOf(9), await unconnected(8, 'Hijo')];
  const { memberId: fondo } = await call<{ memberId: string }>(9, 'enableFund', { name: 'Conjunta', guardianId: m9 });
  const efectivo = await cash(8);
  await buy(8, efectivo, { ...total(10000), paidById: fondo });                 // los adultos le deben al fondo
  await buy(8, efectivo, { ...total(2000), ...between(m8, hijo) });             // el hijo le debe a su responsable
  await buy(9, efectivo, { ...total(3000), paidById: hijo, ...between(m9, hijo) });
  await buy(9, efectivo, { ...total(5000), paidById: fondo, ...between(m9, hijo) }); // entre dos sin app de distinto responsable
  await settleAll([8, 9]);
});

test('5. Una persona con gente sin app; sin saldos prendidos no hay pagos', async () => {
  await create(10, 'Cinco', { unconnected: [{ displayName: 'Abue', splitWeight: 1 }] });
  const [me, abue] = [await memberOf(10), await unconnected(10, 'Abue')];
  const efectivo = await cash(10);
  await buy(10, efectivo, total(10000));                                        // la abue le debe
  await buy(10, efectivo, { ...total(30000), paidById: abue });                 // y él a la abue
  await settleAll([10]);

  await call(10, 'updateHousehold', { settlementEnabled: false });
  await expect(call(10, 'registerPayment', { id: crypto.randomUUID(), fromId: me, toId: abue, amount: 1, paidOn: todayIn(TZ, NOW) }))
    .rejects.toMatchObject({ key: 'rule', data: { reason: 'settlement_off' } });
});
