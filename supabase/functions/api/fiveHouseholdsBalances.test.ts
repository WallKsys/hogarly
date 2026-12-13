// Los cinco hogares y su saldo: cada número esperado está calculado a mano. Se arman con operaciones
// de `api` (test/households.ts) y se leen como cada persona, con `my_balances`, `balance_breakdown` y
// `household_transfers`. Positivo: esa persona debe. Si alguno no coincide, se mira contra 5.3 y 5.8
// del diseño antes de tocar el número.
import { minimalTransfers } from '@/domain/transfers.ts';
import { asOwner } from './test/harness.ts';
import { account, buy, call, create, debit, inviteAndJoin, look, memberOf, seedUsers } from './test/households.ts';

beforeEach(seedUsers);

/** `my_balances` de la persona `n` (o de alguien a su cargo): quién → cuánto debe. */
const balances = async (n: number, memberId: string | null = null) => Object.fromEntries(
  (await look(n, (tx) => tx`select other_member_id as other, owed_minor::int as owed from public.my_balances(${memberId})`)).map((r) => [r.other, r.owed]));
/** Renglones de `balance_breakdown`, con el monto y su estado. */
type Line = { kind: string; amount: number; status: string; concept: string | null };
const lines = async (n: number, member: string, other: string) => [...await look(n, (tx) => tx`
  select kind, amount_minor::int as amount, status, concept from public.balance_breakdown(${member}, ${other})`)] as unknown as Line[];
const counted = (rows: Line[]) => rows.filter((r) => r.status === 'counted').reduce((sum, r) => sum + r.amount, 0);
const debts = (n: number) => look(n, (tx) => tx`
  select debtor_id as "debtorId", creditor_id as "creditorId", owed_minor::int as "owedMinor" from public.household_transfers()`);
const cash = (n: number) => look(n, async (tx) => (await tx`select id from public.payment_methods where payer_member_id is null`)[0]!.id as string);
const total = (minor: number) => ({ amount: { kind: 'total' as const, minor } });
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
/** Inicio suma en el celular lo común que cada quien puede leer: tiene que dar lo mismo para todos. */
const sameCommon = async (...people: number[]) => {
  const seen: unknown[][] = [];
  // De a una: la prueba tiene una sola conexión.
  for (const n of people) {
    seen.push([...await look(n, (tx) => tx`
      select cycle_id, currency_code, sum(amount_minor)::int as spent from public.transactions
       where scope = 'common' and deleted_at is null group by 1, 2 order by 1, 2`)]);
  }
  expect(seen[0]!.length).toBeGreaterThan(0);
  for (const mine of seen) expect(mine).toEqual(seen[0]);
};

test('1. Pareja con tarjetas: lo de un período que no empezó no cuenta', async () => {
  await create(1, 'Uno');
  await inviteAndJoin(1, 2, 'member');
  const [m1, m2] = [await memberOf(1), await memberOf(2)];
  const efectivo = await cash(1);
  const futura = await account(1, 'Cuenta futura', m1, { firstCycleOffset: 1 });

  await buy(1, efectivo, total(10000));          // paga 1: 2 debe 5000
  await buy(2, efectivo, total(3000));           // paga 2: 1 debe 1500
  await buy(2, futura, total(10000));            // su resumen cae en un período que no empezó

  expect(await balances(2)).toEqual({ [m1]: 3500 });
  expect(await balances(1)).toEqual({ [m2]: -3500 });
  const rows = await lines(2, m2, m1);
  expect(rows).toHaveLength(2);
  expect(sorted(rows.map((r) => r.amount))).toEqual([-1500, 5000]);
  expect(counted(rows)).toBe(3500);
  expect(await debts(1)).toEqual([{ debtorId: m2, creditorId: m1, owedMinor: 3500 }]);
  expect(minimalTransfers(await debts(1) as never)).toEqual([{ fromId: m2, toId: m1, amountMinor: 3500 }]);
  await sameCommon(1, 2);
});

test('2. Pareja según ingresos 65/35: el centavo del reparto va a quien le toca', async () => {
  await create(3, 'Dos', { splitBasis: 'percentage', myWeight: 100 });
  await inviteAndJoin(3, 4, 'admin');
  const [m3, m4] = [await memberOf(3), await memberOf(4)];
  const version = await look(4, async (tx) => (await tx`select split_version from public.households`)[0]!.split_version as number);
  await call(4, 'setHouseholdSplit', { basis: 'percentage', values: [{ memberId: m3, value: 6500 }, { memberId: m4, value: 3500 }], version });
  const efectivo = await cash(3);

  await buy(3, efectivo, total(10000));          // 4 debe 3500
  await buy(4, efectivo, total(2000));           // 3 debe 1300
  await buy(3, efectivo, total(3333));           // 33,33 al 65/35: 2166 y 1167 (el centavo es de quien tiene más resto)

  expect(await balances(4)).toEqual({ [m3]: 3500 - 1300 + 1167 });
  expect(await balances(3)).toEqual({ [m4]: -(3500 - 1300 + 1167) });
  const rows = await lines(4, m4, m3);
  expect(counted(rows)).toBe(3367);
  await sameCommon(3, 4);
});

test('3. Roommates: el privado no se ve ni se deduce, y un pago pendiente no descuenta hasta confirmarlo', async () => {
  await create(5, 'Tres');
  await inviteAndJoin(5, 6, 'member');
  await inviteAndJoin(5, 7, 'member');
  await call(7, 'setMyProfile', { displayName: 'Siete', visibility: 'private' });
  const [m5, m6, m7] = [await memberOf(5), await memberOf(6), await memberOf(7)];
  const debito = async (name: string, owner: string) => ((await debit(5, name, owner)) as { methodId: string }).methodId;
  const [d5, d6] = [await debito('Débito 5', m5), await debito('Débito 6', m6)];

  await buy(5, d5, total(9000));                 // 3000 cada uno
  await buy(6, d6, total(6000));                 // 2000 cada uno
  await buy(5, d5, { ...total(1000), split: { scope: 'partial', basis: 'equal', parts: [{ memberId: m5, value: 1 }, { memberId: m7, value: 1 }] } }); // privado entre 5 y 7

  expect(await balances(5)).toEqual({ [m6]: -1000, [m7]: -3500 });
  expect(await balances(6)).toEqual({ [m5]: 1000, [m7]: -2000 });
  expect(await balances(7)).toEqual({ [m5]: 3500, [m6]: 2000 });
  expect(counted(await lines(6, m6, m7))).toBe(-2000);
  expect(await lines(6, m6, m7)).toHaveLength(1);       // el privado de 5 con 7 no aparece en el detalle de 6
  for (const n of [5, 6, 7]) expect(await debts(n)).toEqual([]);   // hay un miembro privado y un gasto privado

  const hh = await look(5, async (tx) => (await tx`select id from public.households`)[0]!.id as string);
  const [{ id: paymentId }] = await asOwner((tx) => tx`
    insert into public.settlement_payments (household_id, from_member_id, to_member_id, amount_minor, paid_on, created_by_member_id)
    values (${hh}, ${m6}, ${m5}, 1000, private.household_today(${hh}), ${m6}) returning id`) as unknown as [{ id: string }];
  expect(await balances(6)).toEqual({ [m5]: 1000, [m7]: -2000 });  // pendiente: no descuenta
  expect((await lines(6, m6, m5)).filter((r) => r.status === 'pending')).toEqual([{ kind: 'payment', amount: -1000, status: 'pending', concept: null }]);

  await asOwner((tx) => tx`update public.settlement_payments set status = 'confirmed', resolved_by_member_id = ${m5}, resolved_at = now() where id = ${paymentId}`);
  expect(await balances(6)).toEqual({ [m7]: -2000 });
  expect(counted(await lines(6, m6, m5))).toBe(0);
  expect((await lines(6, m6, m5)).filter((r) => r.status === 'pending')).toEqual([]);
  await sameCommon(5, 6, 7);
});

test('4. Familia con fondo: el responsable ve los saldos del fondo, y solo él', async () => {
  await create(8, 'Cuatro', { unconnected: [{ displayName: 'Hijo', splitWeight: 0 }] });
  await inviteAndJoin(8, 9, 'admin');
  const [m8, m9] = [await memberOf(8), await memberOf(9)];
  const { memberId: fondo } = await call<{ memberId: string }>(9, 'enableFund', { name: 'Conjunta', guardianId: m9 });
  const hijo = await look(8, async (tx) => (await tx`select id from public.household_members where display_name = 'Hijo'`)[0]!.id as string);

  await buy(8, await cash(8), { ...total(10000), paidById: fondo });   // paga el fondo; el hijo no tiene parte

  expect(await balances(8)).toEqual({ [fondo]: 5000 });
  expect(await balances(9)).toEqual({ [fondo]: 5000 });
  expect(await balances(9, fondo)).toEqual({ [m8]: -5000, [m9]: -5000 });
  expect(await balances(8, hijo)).toEqual({});
  await expect(balances(8, fondo)).rejects.toThrow();                   // el fondo no está a cargo de 8
  const open = await debts(8);
  expect(open).toHaveLength(2);
  expect(open).toEqual(expect.arrayContaining([{ debtorId: m8, creditorId: fondo, owedMinor: 5000 }, { debtorId: m9, creditorId: fondo, owedMinor: 5000 }]));
  expect(minimalTransfers(open as never)).toHaveLength(2);
  await sameCommon(8, 9);
});

test('5. Una persona: no hay saldos ni deudas', async () => {
  await create(10, 'Cinco', { defaultVisibility: 'private' });
  await call(10, 'updateHousehold', { settlementEnabled: false });
  expect(await balances(10)).toEqual({});
  expect(await debts(10)).toEqual([]);
  expect(await look(10, async (tx) => (await tx`select settlement_enabled from public.households`)[0]!.settlement_enabled)).toBe(false);
});
