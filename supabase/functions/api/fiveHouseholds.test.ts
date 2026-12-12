// Los cinco hogares del diseño (sección 6), armados solo con operaciones de `api`: cada persona
// llama como lo haría la app y lo que escribe queda hasta el final de la prueba. Lo que se mira, se
// lee como esa persona, por las políticas. Son casos de prueba, no la fuente de las reglas: si
// alguno necesitara una operación propia, el diseño habría fallado.
import { addDays, todayIn } from '@/domain/dateRule.ts';
import type postgres from 'postgres';
import { parseCall, runCall } from './ops/index.ts';
import { asMember, googleUser } from './test/harness.ts';

const TZ = 'America/Argentina/Buenos_Aires';
const NOW = new Date();
const FIRST_CLOSING = addDays(todayIn(TZ, NOW), 3);

const user = (n: number) => `f1e00000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
const email = (n: number) => `cinco${n}@example.test`;

beforeEach(async () => {
  for (let n = 1; n <= 10; n++) await googleUser(user(n), email(n));
});

/** Una llamada a `api` como la persona `n`. Lo que escribe queda. */
const call = <T = unknown>(n: number, op: string, input: unknown) =>
  asMember(user(n), (ctx) => runCall(ctx, parseCall({ op, input })), { now: NOW, keep: true }) as Promise<T>;
/** Lo que ve la persona `n` de su hogar. */
const look = <T>(n: number, work: (tx: postgres.TransactionSql) => Promise<T>) => asMember(user(n), ({ tx }) => work(tx), { now: NOW });
const memberOf = (n: number) => look(n, async (tx) => (await tx`select private.my_member_id() as id`)[0]!.id as string);

const create = (n: number, name: string, over: Record<string, unknown> = {}) => call(n, 'createHousehold', {
  id: crypto.randomUUID(), name, currencyCode: 'ARS', currencyExponent: 2, timeZone: TZ,
  periodRule: { kind: 'day_of_month', day: 25 }, defaultVisibility: 'open', splitBasis: 'equal', displayName: name,
  myWeight: 1, unconnected: [], categories: ['Comida', 'Otros'], cashName: 'Efectivo', ...over,
});
/** Quien administra (`admin`) invita a `n` y `n` entra con esa invitación, todavía sin hogar. */
async function inviteAndJoin(admin: number, n: number, role: 'admin' | 'member') {
  const { invitationId } = await call<{ invitationId: string }>(admin, 'createInvitation', { email: email(n), role, memberId: null });
  await call(n, 'acceptInvitation', { invitationId });
}
/** Una cuenta con cierre: su primer resumen cierra en FIRST_CLOSING y cae en ese período corrido `offset`. */
const account = (n: number, name: string, payerId: string, over: Record<string, unknown> = {}) =>
  call<{ methodId: string }>(n, 'savePaymentMethod', {
    name, payerId, splitMode: 'household_rule', assignedId: null, installments: true,
    closing: { kind: 'week_of_month', week: '3', weekday: 4 }, due: { kind: 'week_of_month', week: '1', weekday: 3 },
    firstClosesOn: FIRST_CLOSING, firstCycleOffset: 0, ...over,
  }).then((r) => r.methodId);
const debit = (n: number, name: string, payerId: string) => call(n, 'savePaymentMethod', {
  name, payerId, splitMode: 'household_rule', assignedId: null, installments: false,
  closing: null, due: null, firstClosesOn: null, firstCycleOffset: null,
});
/** Una compra cargada por la persona `n`, hoy, por 100,00 y común salvo que se diga otra cosa. */
const buy = async (n: number, methodId: string, over: Record<string, unknown> = {}) => {
  const categoryId = await look(n, async (tx) => (await tx`select id from public.categories order by name limit 1`)[0]!.id as string);
  const { purchaseId } = await call<{ purchaseId: string }>(n, 'createPurchase', {
    id: crypto.randomUUID(), purchasedOn: todayIn(TZ, NOW), methodId, categoryId,
    amount: { kind: 'total', minor: 10000 }, split: { scope: 'common' }, ...over,
  });
  return purchaseId;
};
/** Quién pagó y la plata de cada uno, cuota por cuota, como la ve la persona `n`. */
const seenBy = (n: number, purchaseId: string) => look(n, async (tx) => (await tx`
  select t.paid_by_member_id as payer, t.visibility::text as visibility,
         (select coalesce(json_object_agg(s.member_id, s.amount_minor::int), '{}'::json) from public.transaction_shares s where s.transaction_id = t.id) as shares
    from public.transactions t where t.purchase_id = ${purchaseId} order by t.installment_number`));

/** Los resúmenes de un medio: en qué período (relativo al del primer cierre) y quién paga. */
const statementsOf = (n: number, methodId: string) => look(n, (tx) => tx`
  select c.seq - (select seq from public.billing_cycles where ${FIRST_CLOSING}::date between starts_on and ends_on) as "offset",
         p.payer_member_id as payer
    from public.card_statements s
    join public.billing_cycles c on c.id = s.cycle_id
    join public.payment_methods p on p.id = s.payment_method_id
   where s.payment_method_id = ${methodId} order by c.seq`);

test('1. Pareja con tarjetas y adicionales: el titular paga los consumos de la otra persona', async () => {
  await create(1, 'Uno');
  await inviteAndJoin(1, 2, 'member');
  const [m1, m2] = [await memberOf(1), await memberOf(2)];
  const cuenta = await account(1, 'Cuenta', m1);
  const usa = await account(1, 'De quien la usa', m1, { splitMode: 'assigned_to_member', firstCycleOffset: 1 });
  const card = (holderId: string, label: string) =>
    call(1, 'saveCard', { methodId: cuenta, holderId, label, splitMode: null, assignedId: null });
  await card(m1, 'Titular');
  await card(m2, 'Adicional');

  expect(await look(1, (tx) => tx`select split_weight::float as w from public.household_members`)).toEqual([{ w: 1 }, { w: 1 }]);
  expect(await look(1, (tx) => tx`select payment_method_id as method, holder_member_id as holder, label from public.payment_cards order by label desc`))
    .toEqual([{ method: cuenta, holder: m1, label: 'Titular' }, { method: cuenta, holder: m2, label: 'Adicional' }]);
  // El primer resumen de cada cuenta, en el período elegido: uno en el del cierre y otro en el siguiente.
  expect(await statementsOf(1, cuenta)).toEqual([{ offset: 0, payer: m1 }]);
  expect(await statementsOf(1, usa)).toEqual([{ offset: 1, payer: m1 }]);
  expect(await look(1, (tx) => tx`select default_split_mode::text as mode, assigned_member_id as assigned from public.payment_methods where id = ${usa}`))
    .toEqual([{ mode: 'assigned_to_member', assigned: null }]);

  // Un consumo del adicional en la cuenta de la titular: paga ella, la plata es de él, y en cuotas.
  const adicional = (await look(1, (tx) => tx`select id from public.payment_cards where label = 'Adicional'`))[0]!.id as string;
  const compra = await buy(2, cuenta, { cardId: adicional, split: { scope: 'personal', memberId: m2 }, installments: { count: 2, first: 1 } });
  expect(await seenBy(1, compra)).toEqual([
    { payer: m1, visibility: 'open', shares: { [m2]: 5000 } }, { payer: m1, visibility: 'open', shares: { [m2]: 5000 } },
  ]);
});

test('2. Pareja según ingresos: entra con 0 % y reparten 65/35', async () => {
  await create(3, 'Dos', { splitBasis: 'percentage', myWeight: 100 });
  await inviteAndJoin(3, 4, 'admin');
  const [m3, m4] = [await memberOf(3), await memberOf(4)];
  const weights = () => look(4, async (tx) => Object.fromEntries(
    (await tx`select id, split_weight::float as w from public.household_members`).map((r) => [r.id, r.w])));
  expect(await weights()).toEqual({ [m3]: 100, [m4]: 0 });

  const version = await look(4, async (tx) => (await tx`select split_version from public.households`)[0]!.split_version as number);
  await call(4, 'setHouseholdSplit', { basis: 'percentage', values: [{ memberId: m3, value: 6500 }, { memberId: m4, value: 3500 }], version });
  expect(await weights()).toEqual({ [m3]: 65, [m4]: 35 });

  // Un gasto común de 100,00 se guarda en montos con el 65/35, y cambiar el reparto después no lo toca.
  const efectivo = (await look(4, (tx) => tx`select id from public.payment_methods where payer_member_id is null`))[0]!.id as string;
  const compra = await buy(4, efectivo);
  expect(await seenBy(4, compra)).toEqual([{ payer: m4, visibility: 'open', shares: { [m3]: 6500, [m4]: 3500 } }]);

  // Un reintegro vinculado de 20,00 copia el reparto 65/35, con partes negativas.
  const { purchaseId: reintegro } = await call<{ purchaseId: string }>(4, 'createRefund', {
    id: crypto.randomUUID(), purchasedOn: todayIn(TZ, NOW), methodId: efectivo, amount: 2000, refundOf: compra,
  });
  expect(await seenBy(4, reintegro)).toEqual([{ payer: m4, visibility: 'open', shares: { [m3]: -1300, [m4]: -700 } }]);

  // Un fijo de 100,00 que se confirma solo el día de hoy sigue el reparto 65/35 vigente del hogar.
  const today = todayIn(TZ, NOW);
  const { recurringId } = await call<{ recurringId: string }>(4, 'saveRecurring', {
    id: crypto.randomUUID(), concept: 'Internet', methodId: efectivo, estimated: 10000, autoConfirm: true, split: { scope: 'common' },
    categoryId: await look(4, async (tx) => (await tx`select id from public.categories order by name limit 1`)[0]!.id as string),
    dateRule: { kind: 'day_of_month', day: Number(today.slice(8)) }, startsOn: today,
  });
  const [fijo] = await look(4, (tx) => tx`select id from public.recurring_occurrences where recurring_id = ${recurringId} and status = 'confirmed'`);
  expect(await seenBy(4, fijo!.id as string)).toEqual([{ payer: m4, visibility: 'open', shares: { [m3]: 6500, [m4]: 3500 } }]);
});

test('3. Tres roommates: una privada y cada una paga con su medio', async () => {
  await create(5, 'Tres');
  await inviteAndJoin(5, 6, 'member');
  await inviteAndJoin(5, 7, 'member');
  await call(7, 'setMyProfile', { displayName: 'Siete', visibility: 'private' });
  for (const n of [5, 6, 7]) await debit(5, `Débito ${n}`, await memberOf(n));

  const [payers] = await look(5, (tx) => tx`select count(distinct payer_member_id)::int as n from public.payment_methods`);
  expect(payers!.n).toBe(3);
  expect(await look(5, (tx) => tx`select display_name as name from public.household_members where visibility = 'private'`))
    .toEqual([{ name: 'Siete' }]);

  // Una compra entre 5 y 7 es privada: 6 no la ve. Una común, la ven los tres.
  const [m5, m7] = [await memberOf(5), await memberOf(7)];
  const debito = (await look(5, (tx) => tx`select id from public.payment_methods where name = 'Débito 5'`))[0]!.id as string;
  const entreDos = await buy(5, debito, { split: { scope: 'partial', basis: 'equal', parts: [{ memberId: m5, value: 1 }, { memberId: m7, value: 1 }] } });
  const comun = await buy(5, debito);
  expect(await seenBy(5, entreDos)).toEqual([{ payer: m5, visibility: 'private', shares: { [m5]: 5000, [m7]: 5000 } }]);
  expect(await seenBy(6, entreDos)).toEqual([]);
  // 100,00 entre tres: el centavo va a quien tenga el menor id, y los ids de esta prueba son al azar.
  expect(Object.values((await seenBy(6, comun))[0]!.shares as Record<string, number>).sort()).toEqual([3333, 3333, 3334]);
});

test('4. Familia con cuenta conjunta: el fondo paga la tarjeta y el hijo sin conexión tiene responsable', async () => {
  await create(8, 'Cuatro', { unconnected: [{ displayName: 'Hijo', splitWeight: 0 }] });
  await inviteAndJoin(8, 9, 'admin');
  const [m8, m9] = [await memberOf(8), await memberOf(9)];
  const { memberId: fondo } = await call<{ memberId: string }>(9, 'enableFund', { name: 'Conjunta', guardianId: m9 });
  const tarjeta = await account(9, 'Tarjeta', fondo);

  expect(await look(9, (tx) => tx`select display_name as name, kind::text, guardian_member_id as guardian
                                    from public.household_members where guardian_member_id is not null order by name`))
    .toEqual([{ name: 'Conjunta', kind: 'fund', guardian: m9 }, { name: 'Hijo', kind: 'person', guardian: m8 }]);
  expect(await statementsOf(9, tarjeta)).toEqual([{ offset: 0, payer: fondo }]);

  // Una compra con la tarjeta del fondo: paga el fondo, que no tiene parte; el hijo sin parte (peso 0) tampoco.
  const compra = await buy(8, tarjeta);
  expect(await seenBy(8, compra)).toEqual([{ payer: fondo, visibility: 'open', shares: { [m8]: 5000, [m9]: 5000 } }]);
});

test('5. Una persona: nada exige dividir y apaga los saldos', async () => {
  await create(10, 'Cinco', { defaultVisibility: 'private' });
  await call(10, 'updateHousehold', { settlementEnabled: false });

  expect(await look(10, (tx) => tx`select count(*)::int as members, (select settlement_enabled from public.households) as settlement
                                     from public.household_members`)).toEqual([{ members: 1, settlement: false }]);

  // Una sola persona carga gastos sin repartir con nadie.
  const efectivo = (await look(10, (tx) => tx`select id from public.payment_methods`))[0]!.id as string;
  const yo = await memberOf(10);
  expect(await seenBy(10, await buy(10, efectivo))).toEqual([{ payer: yo, visibility: 'open', shares: { [yo]: 10000 } }]);
});
