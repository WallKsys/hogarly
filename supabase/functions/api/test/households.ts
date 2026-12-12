// Ayudas de las pruebas de los cinco hogares: cada persona llama a `api` como lo haría la app y lo que
// escribe queda hasta el final de la prueba.
import { addDays, todayIn } from '@/domain/dateRule.ts';
import type postgres from 'postgres';
import { parseCall, runCall } from '../ops/index.ts';
import { asMember, googleUser } from './harness.ts';

export const TZ = 'America/Argentina/Buenos_Aires';
export const NOW = new Date();
export const FIRST_CLOSING = addDays(todayIn(TZ, NOW), 3);

export const user = (n: number) => `f1e00000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
export const email = (n: number) => `cinco${n}@example.test`;

/** Las diez personas de los cinco hogares, con su cuenta de Google. Cada archivo lo llama en su `beforeEach`. */
export async function seedUsers() {
  for (let n = 1; n <= 10; n++) await googleUser(user(n), email(n));
}

/** Una llamada a `api` como la persona `n`. Lo que escribe queda. */
export const call = <T = unknown>(n: number, op: string, input: unknown) =>
  asMember(user(n), (ctx) => runCall(ctx, parseCall({ op, input })), { now: NOW, keep: true }) as Promise<T>;
/** Lo que ve la persona `n` de su hogar. */
export const look = <T>(n: number, work: (tx: postgres.TransactionSql) => Promise<T>) => asMember(user(n), ({ tx }) => work(tx), { now: NOW });
export const memberOf = (n: number) => look(n, async (tx) => (await tx`select private.my_member_id() as id`)[0]!.id as string);

export const create = (n: number, name: string, over: Record<string, unknown> = {}) => call(n, 'createHousehold', {
  id: crypto.randomUUID(), name, currencyCode: 'ARS', currencyExponent: 2, timeZone: TZ,
  periodRule: { kind: 'day_of_month', day: 25 }, defaultVisibility: 'open', splitBasis: 'equal', displayName: name,
  myWeight: 1, unconnected: [], categories: ['Comida', 'Otros'], cashName: 'Efectivo', ...over,
});
/** Quien administra (`admin`) invita a `n` y `n` entra con esa invitación, todavía sin hogar. */
export async function inviteAndJoin(admin: number, n: number, role: 'admin' | 'member') {
  const { invitationId } = await call<{ invitationId: string }>(admin, 'createInvitation', { email: email(n), role, memberId: null });
  await call(n, 'acceptInvitation', { invitationId });
}
/** Una cuenta con cierre: su primer resumen cierra en FIRST_CLOSING y cae en ese período corrido `offset`. */
export const account = (n: number, name: string, payerId: string, over: Record<string, unknown> = {}) =>
  call<{ methodId: string }>(n, 'savePaymentMethod', {
    name, payerId, splitMode: 'household_rule', assignedId: null, installments: true,
    closing: { kind: 'week_of_month', week: '3', weekday: 4 }, due: { kind: 'week_of_month', week: '1', weekday: 3 },
    firstClosesOn: FIRST_CLOSING, firstCycleOffset: 0, ...over,
  }).then((r) => r.methodId);
export const debit = (n: number, name: string, payerId: string) => call(n, 'savePaymentMethod', {
  name, payerId, splitMode: 'household_rule', assignedId: null, installments: false,
  closing: null, due: null, firstClosesOn: null, firstCycleOffset: null,
});
/** Una compra cargada por la persona `n`, hoy, por 100,00 y común salvo que se diga otra cosa. */
export const buy = async (n: number, methodId: string, over: Record<string, unknown> = {}) => {
  const categoryId = await look(n, async (tx) => (await tx`select id from public.categories order by name limit 1`)[0]!.id as string);
  const { purchaseId } = await call<{ purchaseId: string }>(n, 'createPurchase', {
    id: crypto.randomUUID(), purchasedOn: todayIn(TZ, NOW), methodId, categoryId,
    amount: { kind: 'total', minor: 10000 }, split: { scope: 'common' }, ...over,
  });
  return purchaseId;
};
/** Quién pagó y la plata de cada uno, cuota por cuota, como la ve la persona `n`. */
export const seenBy = (n: number, purchaseId: string) => look(n, async (tx) => (await tx`
  select t.paid_by_member_id as payer, t.visibility::text as visibility,
         (select coalesce(json_object_agg(s.member_id, s.amount_minor::int), '{}'::json) from public.transaction_shares s where s.transaction_id = t.id) as shares
    from public.transactions t where t.purchase_id = ${purchaseId} order by t.installment_number`));

/** Los resúmenes de un medio: en qué período (relativo al del primer cierre) y quién paga. */
export const statementsOf = (n: number, methodId: string) => look(n, (tx) => tx`
  select c.seq - (select seq from public.billing_cycles where ${FIRST_CLOSING}::date between starts_on and ends_on) as "offset",
         p.payer_member_id as payer
    from public.card_statements s
    join public.billing_cycles c on c.id = s.cycle_id
    join public.payment_methods p on p.id = s.payment_method_id
   where s.payment_method_id = ${methodId} order by c.seq`);
