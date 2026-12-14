// Pagos entre miembros. Quién puede cada paso y qué marcas quedan lo decide src/domain/payments.ts; acá se lee como
// quien llama (un pago que no ve, no existe), se mira la versión abierta y se guarda.
import type { z } from 'zod';
import type { contract } from '@/contract/index.ts';
import { DomainError } from '@/domain/errors.ts';
import { marks, nextStatus, paymentActions, registration, type PaymentAction, type PaymentStatus } from '@/domain/payments.ts';
import type { Ctx } from '../db.ts';
import { rule } from './access.ts';
import { me } from './me.ts';
import { checkCurrency, householdMembers, householdToday } from './shared.ts';

type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;
type Payment = { fromId: string; toId: string; status: PaymentStatus; version: number };

const find = (tx: Ctx['tx'], id: string) => tx<Payment[]>`
  select from_member_id as "fromId", to_member_id as "toId", status::text as status, version
    from public.settlement_payments where id = ${id}`;

async function notFuture(ctx: Ctx, householdId: string, paidOn: string) {
  if (paidOn > await householdToday(ctx, householdId)) throw rule('future_date');
}

export async function registerPayment(ctx: Ctx, input: In<'registerPayment'>): Promise<Out<'registerPayment'>> {
  const { tx } = ctx;
  const { householdId, memberId } = await me(tx);

  // Dos envíos a la vez con el mismo id esperan uno al otro: el segundo encuentra lo guardado.
  await tx`select pg_advisory_xact_lock(hashtextextended(${input.id}, 0))`;
  const [existing] = await find(tx, input.id);
  if (existing) return resend(ctx, householdId, memberId, existing, input);
  checkCurrency(input.currencyCode);

  const [home] = await tx<{ on: boolean }[]>`select settlement_enabled as on from public.households where id = ${householdId}`;
  if (!home!.on) throw rule('settlement_off');
  const people = await householdMembers(tx, householdId);
  if (![input.fromId, input.toId].every((id) => people.some((p) => p.id === id))) throw new DomainError('not_found');
  await notFuture(ctx, householdId, input.paidOn);
  const status = registration(memberId, input.fromId, input.toId, people);
  if (status === null) throw new DomainError('no_permission');

  const resolved = status === 'confirmed' ? marks(memberId, input.fromId, input.toId, people) : null;
  await tx`
    insert into public.settlement_payments (id, household_id, from_member_id, to_member_id, amount_minor, paid_on, note, status,
      created_by_member_id, resolved_by_member_id, resolved_at, resolved_on_behalf, resolved_by_payer, currency_code)
    values (${input.id}, ${householdId}, ${input.fromId}, ${input.toId}, ${input.amount}, ${input.paidOn}, ${input.note || null}, ${status},
      ${memberId}, ${resolved && memberId}, ${resolved && ctx.now}, ${resolved?.onBehalf ?? false}, ${resolved?.byPayer ?? false},
      ${input.currencyCode ?? null})`;
  return { paymentId: input.id, version: 1, status };
}

/**
 * El mismo registro otra vez: se perdió la respuesta. Si vuelve con otros datos, se corrige lo que entró,
 * mientras quien lo manda todavía pueda; si no, no se le dice que quedó guardado.
 */
async function resend(ctx: Ctx, householdId: string, memberId: string, payment: Payment, input: In<'registerPayment'>): Promise<Out<'registerPayment'>> {
  const { tx } = ctx;
  if (payment.status === 'rejected' || payment.status === 'cancelled') throw rule('payment_state');
  const [saved] = await tx<{ same: boolean; mine: boolean }[]>`
    select amount_minor = ${input.amount} and paid_on = ${input.paidOn}::date and coalesce(note, '') = ${input.note ?? ''} as same,
           created_by_member_id = ${memberId} as mine
      from public.settlement_payments where id = ${input.id}`;
  if (saved!.same) return { paymentId: input.id, version: payment.version, status: payment.status };
  // Confirmado solo lo cambia quien lo confirmó al cargarlo.
  const people = await householdMembers(tx, householdId);
  if (!saved!.mine || (payment.status === 'confirmed' && registration(memberId, payment.fromId, payment.toId, people) !== 'confirmed')) throw rule('payment_state');
  await notFuture(ctx, householdId, input.paidOn);
  await tx`
    update public.settlement_payments set amount_minor = ${input.amount}, paid_on = ${input.paidOn}, note = ${input.note || null}
     where id = ${input.id}`;
  return { paymentId: input.id, status: payment.status, ...await versionOf(tx, input.id) };
}

/** El pago a cambiar, bloqueado, si sigue como se abrió, el paso existe desde su estado y quien llama puede darlo. */
async function open({ tx }: Ctx, action: PaymentAction, paymentId: string, version: number) {
  const { householdId, memberId } = await me(tx);
  await tx`select pg_advisory_xact_lock(hashtextextended(${paymentId}, 0))`;
  const [payment] = await find(tx, paymentId);
  if (!payment) throw new DomainError('not_found');
  if (payment.version !== version) throw new DomainError('stale');
  const status = nextStatus(action, payment.status);
  if (status === null) throw rule('payment_state');
  const people = await householdMembers(tx, householdId);
  if (!paymentActions(memberId, payment, people).includes(action)) throw new DomainError('no_permission');
  return { householdId, memberId, payment, people, status };
}

const versionOf = async (tx: Ctx['tx'], id: string) => ({ version: (await find(tx, id))[0]!.version });

export async function updatePayment(ctx: Ctx, input: In<'updatePayment'>): Promise<Out<'updatePayment'>> {
  const { householdId } = await open(ctx, 'edit', input.paymentId, input.version);
  await notFuture(ctx, householdId, input.paidOn);
  await ctx.tx`
    update public.settlement_payments set amount_minor = ${input.amount}, paid_on = ${input.paidOn}, note = ${input.note || null}
     where id = ${input.paymentId}`;
  return versionOf(ctx.tx, input.paymentId);
}

export async function cancelPayment(ctx: Ctx, input: In<'cancelPayment'>): Promise<Out<'cancelPayment'>> {
  const { status } = await open(ctx, 'cancel', input.paymentId, input.version);
  await ctx.tx`update public.settlement_payments set status = ${status} where id = ${input.paymentId}`;
  return versionOf(ctx.tx, input.paymentId);
}

async function resolve(ctx: Ctx, action: 'confirm' | 'reject', paymentId: string, version: number, note: string | null) {
  const { memberId, payment, people, status } = await open(ctx, action, paymentId, version);
  const { onBehalf, byPayer } = marks(memberId, payment.fromId, payment.toId, people);
  await ctx.tx`
    update public.settlement_payments set status = ${status}, rejection_note = ${note}, resolved_by_member_id = ${memberId},
           resolved_at = ${ctx.now}, resolved_on_behalf = ${onBehalf}, resolved_by_payer = ${byPayer}
     where id = ${paymentId}`;
  return versionOf(ctx.tx, paymentId);
}

export const confirmPayment = (ctx: Ctx, input: In<'confirmPayment'>): Promise<Out<'confirmPayment'>> =>
  resolve(ctx, 'confirm', input.paymentId, input.version, null);

export const rejectPayment = (ctx: Ctx, input: In<'rejectPayment'>): Promise<Out<'rejectPayment'>> =>
  resolve(ctx, 'reject', input.paymentId, input.version, input.note);

export async function undoConfirmation(ctx: Ctx, input: In<'undoConfirmation'>): Promise<Out<'undoConfirmation'>> {
  const { status } = await open(ctx, 'undo', input.paymentId, input.version);
  await ctx.tx`
    update public.settlement_payments set status = ${status}, resolved_by_member_id = null, resolved_at = null,
           resolved_on_behalf = false, resolved_by_payer = false
     where id = ${input.paymentId}`;
  return versionOf(ctx.tx, input.paymentId);
}
