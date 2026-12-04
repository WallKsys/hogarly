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
});

test('5. Una persona: nada exige dividir y apaga los saldos', async () => {
  await create(10, 'Cinco', { defaultVisibility: 'private' });
  await call(10, 'updateHousehold', { settlementEnabled: false });

  expect(await look(10, (tx) => tx`select count(*)::int as members, (select settlement_enabled from public.households) as settlement
                                     from public.household_members`)).toEqual([{ members: 1, settlement: false }]);
});
