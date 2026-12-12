// Varias monedas en los cinco hogares y en cada fila de "Situaciones" del diseño
// (docs/superpowers/specs/2026-12-12-hogarly-monedas-design.md). Cada número está calculado a mano, en
// la unidad mínima de su moneda. Se arma con operaciones de `api` y se lee como cada persona. En todas
// se comprueba que, moneda por moneda, lo que unos deben es lo que a otros les deben (`zeroSum`).
import { todayIn } from '@/domain/dateRule.ts';
import { account, buy, call, create, debit, inviteAndJoin, look, memberOf, NOW, seedUsers, TZ } from './test/households.ts';

beforeEach(seedUsers);

const TODAY = todayIn(TZ, NOW);

/** `my_balances` de la persona `n` (o de alguien a su cargo): moneda → con quién → cuánto debe. */
const balancesBy = async (n: number, memberId: string | null = null) => {
  const rows = await look(n, (tx) => tx`
    select currency_code as currency, other_member_id as other, owed_minor::int as owed from public.my_balances(${memberId})`);
  const by: Record<string, Record<string, number>> = {};
  for (const r of rows) (by[r.currency as string] ??= {})[r.other as string] = r.owed as number;
  return by;
};
/** La suma de lo que debe cada quien (cada persona, o alguien a su cargo) da cero en cada moneda. */
const zeroSum = async (...who: [n: number, memberId?: string][]) => {
  const total: Record<string, number> = {};
  for (const [n, memberId] of who) {
    for (const [currency, owed] of Object.entries(await balancesBy(n, memberId ?? null))) {
      total[currency] = (total[currency] ?? 0) + Object.values(owed).reduce((a, b) => a + b, 0);
    }
  }
  expect(Object.entries(total).filter(([, sum]) => sum !== 0)).toEqual([]);
};
const debts = async (n: number) => [...await look(n, (tx) => tx`
  select currency_code as currency, debtor_id as "from", creditor_id as "to", owed_minor::int as owed
    from public.household_transfers() order by 1, 2`)];
const cash = (n: number) => look(n, async (tx) => (await tx`select id from public.payment_methods where payer_member_id is null`)[0]!.id as string);
const category = (n: number) => look(n, async (tx) => (await tx`select id from public.categories order by name limit 1`)[0]!.id as string);
const total = (minor: number) => ({ amount: { kind: 'total' as const, minor } });
const usd = (minor: number) => ({ ...total(minor), currencyCode: 'USD' });
/** La versión que se abriría ahora. */
const versionOf = (n: number, purchaseId: string) =>
  look(n, async (tx) => (await tx`select version from public.purchases where id = ${purchaseId}`)[0]!.version as number);
const change = async (n: number, purchaseId: string, currencyCode: string | undefined, minor: number, over: Record<string, unknown> = {}) =>
  call(n, 'updatePurchase', {
    purchaseId, version: await versionOf(n, purchaseId), scope: 'all', installmentNumber: 1,
    changes: { ...total(minor), ...(currencyCode && { currencyCode }) }, ...over,
  });
const refund = (n: number, methodId: string, over: Record<string, unknown>) =>
  call<{ purchaseId: string }>(n, 'createRefund', { id: crypto.randomUUID(), purchasedOn: TODAY, methodId, ...over });
const pay = (n: number, fromId: string, toId: string, amount: number, over: Record<string, unknown> = {}) =>
  call<{ paymentId: string; version: number; status: string }>(n, 'registerPayment', { id: crypto.randomUUID(), fromId, toId, amount, paidOn: TODAY, ...over });
const amounts = async (n: number, purchaseId: string) => [...await look(n, (tx) => tx`
  select currency_code::text as currency, amount_minor::int as amount from public.transactions
   where purchase_id = ${purchaseId} and deleted_at is null order by installment_number`)];

/** Dos personas, en partes iguales, con la predeterminada en ARS. */
async function couple() {
  await create(1, 'Uno');
  await inviteAndJoin(1, 2, 'member');
  return { a: await memberOf(1), b: await memberOf(2), efectivo: await cash(1) };
}

describe('los cinco hogares, con una segunda moneda', () => {
  test('1. Pareja: un gasto en USD cruzado contra la deuda en ARS no la compensa', async () => {
    const { a, b, efectivo } = await couple();
    await buy(1, efectivo, total(10000));        // B debe ARS 5000
    await buy(2, efectivo, usd(3000));           // A debe USD 1500

    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 5000 }, USD: { [a]: -1500 } });
    expect(await balancesBy(1)).toEqual({ ARS: { [b]: -5000 }, USD: { [b]: 1500 } });
    expect(await debts(1)).toEqual([{ currency: 'ARS', from: b, to: a, owed: 5000 }, { currency: 'USD', from: a, to: b, owed: 1500 }]);
    await zeroSum([1], [2]);
  });

  test('2. 65/35: USD 33,33 se reparte 2166 y 1167, aparte de lo que hay en ARS', async () => {
    await create(3, 'Dos', { splitBasis: 'percentage', myWeight: 100 });
    await inviteAndJoin(3, 4, 'admin');
    const [m3, m4] = [await memberOf(3), await memberOf(4)];
    const version = await look(4, async (tx) => (await tx`select split_version from public.households`)[0]!.split_version as number);
    await call(4, 'setHouseholdSplit', { basis: 'percentage', values: [{ memberId: m3, value: 6500 }, { memberId: m4, value: 3500 }], version });
    const efectivo = await cash(3);
    await buy(3, efectivo, total(10000));        // 4 debe ARS 3500
    await buy(3, efectivo, usd(3333));           // 4 debe USD 1167

    expect(await balancesBy(4)).toEqual({ ARS: { [m3]: 3500 }, USD: { [m3]: 1167 } });
    await zeroSum([3], [4]);
  });

  test('3. Roommates: un privado en USD no se ve ni se deduce', async () => {
    await create(5, 'Tres');
    await inviteAndJoin(5, 6, 'member');
    await inviteAndJoin(5, 7, 'member');
    await call(7, 'setMyProfile', { displayName: 'Siete', visibility: 'private' });
    const [m5, m6, m7] = [await memberOf(5), await memberOf(6), await memberOf(7)];
    const d5 = ((await debit(5, 'Débito 5', m5)) as { methodId: string }).methodId;
    await buy(5, d5, total(9000));               // ARS 3000 cada uno
    await buy(5, d5, { ...usd(1000), split: { scope: 'partial', basis: 'equal', parts: [{ memberId: m5, value: 1 }, { memberId: m7, value: 1 }] } });

    expect(await balancesBy(7)).toEqual({ ARS: { [m5]: 3000 }, USD: { [m5]: 500 } });
    expect(await balancesBy(6)).toEqual({ ARS: { [m5]: 3000 } });
    const seen = await look(6, (tx) => tx`select distinct currency_code::text as c from public.transactions`);
    expect([...seen]).toEqual([{ c: 'ARS' }]);
    expect((await balancesBy(5)).ARS).toEqual({ [m6]: -3000, [m7]: -3000 });
    for (const n of [5, 6, 7]) expect(await debts(n)).toEqual([]);
    await zeroSum([5], [6], [7]);
  });

  test('4. Familia con fondo: el fondo paga en USD', async () => {
    await create(8, 'Cuatro', { unconnected: [{ displayName: 'Hijo', splitWeight: 0 }] });
    await inviteAndJoin(8, 9, 'admin');
    const [m8, m9] = [await memberOf(8), await memberOf(9)];
    const { memberId: fondo } = await call<{ memberId: string }>(9, 'enableFund', { name: 'Conjunta', guardianId: m9 });
    const efectivo = await cash(8);
    await buy(8, efectivo, { ...usd(10000), paidById: fondo });   // cada uno debe USD 5000 al fondo
    await buy(8, efectivo, total(4000));                          // 9 debe ARS 2000 a 8

    expect(await balancesBy(9)).toEqual({ ARS: { [m8]: 2000 }, USD: { [fondo]: 5000 } });
    expect(await balancesBy(9, fondo)).toEqual({ USD: { [m8]: -5000, [m9]: -5000 } });
    await zeroSum([8], [9], [9, fondo]);
  });

  test('5. Una persona: gasta en USD y no hay saldos', async () => {
    await create(10, 'Cinco', { defaultVisibility: 'private' });
    await call(10, 'updateHousehold', { settlementEnabled: false });
    const compra = await buy(10, await cash(10), usd(2000));

    expect(await amounts(10, compra)).toEqual([{ currency: 'USD', amount: 2000 }]);
    expect(await balancesBy(10)).toEqual({});
    expect(await debts(10)).toEqual([]);
  });
});

describe('situaciones del diseño', () => {
  test('Gasto común en USD: la deuda aparece en USD y la de ARS no se mueve', async () => {
    const { a, efectivo } = await couple();
    await buy(1, efectivo, total(10000));
    await buy(1, efectivo, usd(4000));
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 5000 }, USD: { [a]: 2000 } });
    await zeroSum([1], [2]);
  });

  test('Yo debo ARS y la otra persona me debe USD: dos líneas, sin compensar', async () => {
    const { b, efectivo } = await couple();
    await buy(2, efectivo, total(10000));
    await buy(1, efectivo, usd(3000));
    expect(await balancesBy(1)).toEqual({ ARS: { [b]: 5000 }, USD: { [b]: -1500 } });
    await zeroSum([1], [2]);
  });

  test('Pago en USD: baja solo la deuda en USD', async () => {
    const { a, b, efectivo } = await couple();
    await buy(1, efectivo, total(10000));
    await buy(1, efectivo, usd(4000));
    const pago = await pay(2, b, a, 2000, { currencyCode: 'USD' });
    expect(pago.status).toBe('pending');
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 5000 }, USD: { [a]: 2000 } });
    await call(1, 'confirmPayment', { paymentId: pago.paymentId, version: pago.version });
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 5000 } });
    await zeroSum([1], [2]);
  });

  test('Saldé una deuda en USD transfiriendo pesos: se registra el pago en USD con los pesos en la nota', async () => {
    const { a, b, efectivo } = await couple();
    await buy(1, efectivo, usd(4000));
    await pay(1, b, a, 2000, { currencyCode: 'USD', note: 'Transferí ARS 30.000' });
    expect(await balancesBy(2)).toEqual({});
    const [row] = await look(2, (tx) => tx`select currency_code::text as currency, note from public.settlement_payments`);
    expect(row).toEqual({ currency: 'USD', note: 'Transferí ARS 30.000' });
    await zeroSum([1], [2]);
  });

  test('Cargué USD y la tarjeta cobró en pesos: la deuda pasa de USD a ARS', async () => {
    const { a, efectivo } = await couple();
    const compra = await buy(1, efectivo, usd(2000));
    await change(1, compra, 'ARS', 3_000_000);
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 1_500_000 } });
    await zeroSum([1], [2]);
  });

  test('La tarjeta cobró en pesos, con impuestos: se corrige el total, el impuesto puede ir aparte y recuperarse', async () => {
    const { a, efectivo } = await couple();
    const compra = await buy(1, efectivo, usd(2000));
    await change(1, compra, 'ARS', 100_000);
    const impuesto = await buy(1, efectivo, total(30_000));
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 65_000 } });
    await refund(1, efectivo, { amount: 30_000, refundOf: impuesto });
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 50_000 } });
    await zeroSum([1], [2]);
  });

  test('Lo mismo, cuando ya se había pagado en USD: saldo a favor en USD y deuda en ARS', async () => {
    const { a, b, efectivo } = await couple();
    const compra = await buy(1, efectivo, usd(4000));
    await pay(1, b, a, 2000, { currencyCode: 'USD' });
    await change(1, compra, 'ARS', 100_000);
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 50_000 }, USD: { [a]: -2000 } });
    await zeroSum([1], [2]);
  });

  test('Compra en cuotas: la moneda cambia en todas; después se ajusta el monto de cada una', async () => {
    const { a } = await couple();
    const cuenta = await account(1, 'Cuenta', a);
    const compra = await buy(1, cuenta, { ...usd(30_000), installments: { count: 3, first: 1 } });
    await expect(change(1, compra, 'ARS', 100_000, { scope: 'this' })).rejects.toMatchObject({ data: { reason: 'currency_whole_purchase' } });
    await change(1, compra, 'ARS', 300_000);
    await change(1, compra, undefined, 90_000, { scope: 'this', installmentNumber: 2 });
    expect(await amounts(1, compra)).toEqual([
      { currency: 'ARS', amount: 100_000 }, { currency: 'ARS', amount: 90_000 }, { currency: 'ARS', amount: 100_000 },
    ]);
    expect(Object.keys(await balancesBy(2)).filter((c) => c !== 'ARS')).toEqual([]);
    await zeroSum([1], [2]);
  });

  test('Reintegro de una compra: usa la moneda de la compra', async () => {
    const { a, efectivo } = await couple();
    const compra = await buy(1, efectivo, usd(4000));
    const { purchaseId } = await refund(1, efectivo, { amount: 1000, refundOf: compra });
    expect(await amounts(1, purchaseId)).toEqual([{ currency: 'USD', amount: -1000 }]);
    expect(await balancesBy(2)).toEqual({ USD: { [a]: 1500 } });
    await zeroSum([1], [2]);
  });

  test('Compra que tiene reintegros: no se le cambia la moneda hasta borrarlos', async () => {
    const { a, efectivo } = await couple();
    const compra = await buy(1, efectivo, usd(4000));
    const reintegro = await refund(1, efectivo, { amount: 1000, refundOf: compra });
    await expect(change(1, compra, 'ARS', 100_000)).rejects.toMatchObject({ data: { reason: 'currency_has_refunds' } });
    await call(1, 'deletePurchase', { purchaseId: reintegro.purchaseId, version: await versionOf(1, reintegro.purchaseId), scope: 'all', installmentNumber: 1 });
    await change(1, compra, 'ARS', 100_000);
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 50_000 } });
    await zeroSum([1], [2]);
  });

  test('Reintegro suelto: elige moneda como un gasto', async () => {
    const { a, efectivo } = await couple();
    await refund(1, efectivo, { amount: 1000, currencyCode: 'USD', categoryId: await category(1), split: { scope: 'common' } });
    expect(await balancesBy(2)).toEqual({ USD: { [a]: -500 } });
    await zeroSum([1], [2]);
  });

  test('Fijo en USD que este mes cobraron en pesos: cambia solo esa vez', async () => {
    const { a, efectivo } = await couple();
    const { recurringId } = await call<{ recurringId: string }>(1, 'saveRecurring', {
      id: crypto.randomUUID(), concept: 'Streaming', methodId: efectivo, categoryId: await category(1), estimated: 1000, currencyCode: 'USD',
      autoConfirm: false, split: { scope: 'common' }, dateRule: { kind: 'day_of_month', day: Number(TODAY.slice(8)) }, startsOn: TODAY,
    });
    const [pendiente] = await look(1, (tx) => tx`select id from public.recurring_occurrences where recurring_id = ${recurringId} and status = 'pending'`);
    await call(1, 'confirmOccurrence', { occurrenceId: pendiente!.id, amount: 150_000, currencyCode: 'ARS' });
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 75_000 } });
    const [fijo] = await look(1, (tx) => tx`
      select currency_code::text as currency, estimated_minor::int as estimated from public.recurring_expenses where id = ${recurringId}`);
    expect(fijo).toEqual({ currency: 'USD', estimated: 1000 });
    await zeroSum([1], [2]);
  });

  test('Cambio la predeterminada: gastos, fijos y tope conservan la suya', async () => {
    const { a, efectivo } = await couple();
    const vieja = await buy(1, efectivo);
    await call(1, 'saveRecurring', {
      id: crypto.randomUUID(), concept: 'Internet', methodId: efectivo, categoryId: await category(1), estimated: 1000,
      autoConfirm: false, split: { scope: 'common' }, dateRule: { kind: 'day_of_month', day: 1 }, startsOn: TODAY,
    });
    await call(1, 'setBudget', { amountMinor: 500_000, thresholds: [80] });
    await call(1, 'updateHousehold', { currencyCode: 'USD' });
    const nueva = await buy(1, efectivo);

    expect(await amounts(1, vieja)).toEqual([{ currency: 'ARS', amount: 10000 }]);
    expect(await amounts(1, nueva)).toEqual([{ currency: 'USD', amount: 10000 }]);
    const [kept] = await look(1, (tx) => tx`
      select (select currency_code::text from public.recurring_expenses) as fijo, (select currency_code::text from public.budget_configs) as tope`);
    expect(kept).toEqual({ fijo: 'ARS', tope: 'ARS' });
    expect(await balancesBy(2)).toEqual({ ARS: { [a]: 5000 }, USD: { [a]: 5000 } });
    await zeroSum([1], [2]);
  });

  test('Gasto en cola de una app sin actualizar: toma la predeterminada', async () => {
    const { a, efectivo } = await couple();
    await call(1, 'updateHousehold', { currencyCode: 'USD' });
    const compra = await buy(1, efectivo, { offline: true });
    expect(await amounts(1, compra)).toEqual([{ currency: 'USD', amount: 10000 }]);
    expect(await balancesBy(2)).toEqual({ USD: { [a]: 5000 } });
    await zeroSum([1], [2]);
  });
});
