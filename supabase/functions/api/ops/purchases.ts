// Compras: crear, editar, borrar y mover de resumen. Las reglas (monto, cuotas, reparto,
// visibilidad) salen de src/domain; acá se valida contra los datos del hogar, se ubica cada cuota
// en su período (y su resumen) y se escribe en una sola transacción. Un reintento con el mismo id
// devuelve lo ya guardado, sin duplicar.
import type { z } from 'zod';
import type { contract } from '@/domain/api/index.ts';
import { currencyExponent } from '@/domain/currencies.ts';
import type { LocalDate } from '@/domain/dateRule.ts';
import { DomainError } from '@/domain/errors.ts';
import { splitByWeights, splitMoney, visibilityFor, type Part, type Scope } from '@/domain/expenseSplit.ts';
import { amountFits, installmentAmounts, installmentNumbers, installmentSeq } from '@/domain/purchase.ts';
import { canEditExpense } from '@/domain/permissions.ts';
import { fromWeight, type SplitBasis } from '@/domain/split.ts';
import type { AnyDateRule } from '@/domain/dateRule.ts';
import type { Ctx } from '../db.ts';
import { rule } from './access.ts';
import { ensureCycleForDate, ensureCycleForSeq } from './cycles.ts';
import { me } from './me.ts';
import { householdMembers, type Row } from './members.ts';
import { ensureStatement, ensureStatementForSeq, householdToday } from './statements.ts';

type Tx = Ctx['tx'];
type In<O extends keyof typeof contract> = z.output<(typeof contract)[O]['input']>;
type Out<O extends keyof typeof contract> = z.output<(typeof contract)[O]['output']>;
type Split = In<'createPurchase'>['split'];

type Method = {
  id: string; payerId: string | null; installments: boolean; closing: AnyDateRule | null; archived: boolean;
};

/** La parte de cada persona de una compra, con la visibilidad que le toca. */
export type Plan = { scope: Scope; basis: SplitBasis; parts: Part[]; visibility: 'open' | 'private' };

/**
 * A quién corresponde el gasto: lo común usa el reparto del hogar; "algunas personas" y "personal",
 * las personas elegidas. Solo cuentan personas activas del hogar, sin repetir (nunca el fondo).
 */
export async function planSplit(tx: Tx, householdId: string, split: Split): Promise<Plan> {
  const all = await householdMembers(tx, householdId);
  const people = new Map(all.filter((m) => m.active && m.kind === 'person').map((m) => [m.id, m]));
  const visibilities = new Map((await tx<{ id: string; visibility: 'open' | 'private' }[]>`
    select id, visibility::text as visibility from public.household_members where household_id = ${householdId}`).map((v) => [v.id, v.visibility]));

  let basis: SplitBasis;
  let parts: Part[];
  if (split.scope === 'common') {
    const [home] = await tx<{ split_basis: SplitBasis }[]>`select split_basis from public.households where id = ${householdId}`;
    basis = home!.split_basis;
    parts = [...people.values()].map((m) => ({ memberId: m.id, value: fromWeight(basis, m.weight) }));
  } else if (split.scope === 'personal') {
    basis = 'equal';
    parts = [{ memberId: split.memberId, value: 1 }];
  } else {
    basis = split.basis;
    parts = split.parts;
  }
  const chosen = split.scope === 'common' ? parts.filter((p) => p.value > 0) : parts;
  if (new Set(chosen.map((p) => p.memberId)).size !== chosen.length || chosen.some((p) => !people.has(p.memberId))) {
    throw rule('split_invalid');
  }
  if (basis === 'equal' && parts.some((p) => p.value > 1)) throw rule('split_invalid');
  const visibility = visibilityFor(split.scope, chosen.filter((p) => p.value > 0).map((p) => ({ visibility: visibilities.get(p.memberId)! })));
  return { scope: split.scope, basis, parts, visibility };
}

export function checkCurrency(code: string | undefined): void {
  if (code !== undefined && currencyExponent(code) === undefined) throw new DomainError('bad_input');
}

export async function methodOf(tx: Tx, householdId: string, id: string): Promise<Method> {
  const [row] = await tx<Method[]>`
    select id, payer_member_id as "payerId", allows_installments as installments, closing_rule as closing, archived_at is not null as archived
      from public.payment_methods where id = ${id} and household_id = ${householdId}`;
  if (!row) throw new DomainError('not_found');
  return row;
}

/** Lo ya guardado de una compra (un reintento): sin escribir nada. */
export async function savedResult(tx: Tx, purchaseId: string): Promise<Out<'createPurchase'> | null> {
  const [saved] = await tx<{ version: number; startsOn: LocalDate; endsOn: LocalDate }[]>`
    select p.version, c.starts_on::text as "startsOn", c.ends_on::text as "endsOn"
      from public.purchases p
      join public.transactions t on t.purchase_id = p.id and t.installment_number = p.first_installment
      join public.billing_cycles c on c.id = t.cycle_id
     where p.id = ${purchaseId}`;
  return saved ? { purchaseId, version: saved.version, countsIn: { startsOn: saved.startsOn, endsOn: saved.endsOn } } : null;
}

/** El período (y el resumen, si el medio los tiene) de cada cuota, por orden. */
export async function placeInstallments(
  ctx: Ctx, householdId: string, method: Pick<Method, 'id' | 'closing'>,
  { purchasedOn, first, numbers, shifted }: { purchasedOn: LocalDate; first: number; numbers: number[]; shifted: boolean },
): Promise<{ number: number; cycleId: string; statementId: string | null }[]> {
  const { tx } = ctx;
  if (method.closing !== null) {
    const start = await ensureStatement(ctx, householdId, method.id, purchasedOn);
    const [startCycle] = await tx<{ seq: number }[]>`select c.seq from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id where s.id = ${start}`;
    const firstSeq = startCycle!.seq + (shifted ? 1 : 0);
    const placed = [];
    for (const number of numbers) {
      const statement = await ensureStatementForSeq(ctx, householdId, method.id, installmentSeq(firstSeq, first, number));
      placed.push({ number, cycleId: statement.cycleId, statementId: statement.id });
    }
    return placed;
  }
  const firstCycle = await ensureCycleForDate(ctx, householdId, purchasedOn);
  const [cycle] = await tx<{ seq: number }[]>`select seq from public.billing_cycles where id = ${firstCycle}`;
  const placed = [];
  for (const number of numbers) {
    placed.push({ number, cycleId: number === numbers[0] ? firstCycle : await ensureCycleForSeq(ctx, householdId, installmentSeq(cycle!.seq, first, number)), statementId: null });
  }
  return placed;
}

export async function createPurchase(ctx: Ctx, input: In<'createPurchase'>): Promise<Out<'createPurchase'>> {
  const { tx } = ctx;
  const caller = await me(tx);
  const { householdId, memberId } = caller;

  // Dos envíos a la vez con el mismo id (el reintento llega antes que la respuesta) esperan uno al otro:
  // el segundo encuentra lo guardado en vez de chocar con la clave primaria.
  await tx`select pg_advisory_xact_lock(hashtextextended(${input.id}, 0))`;
  // Un reintento (se perdió la respuesta): lo que ya se guardó, tal cual.
  const saved = await savedResult(tx, input.id);
  if (saved) return saved;
  checkCurrency(input.currencyCode);

  const today = await householdToday(ctx, householdId);
  if (input.purchasedOn > today) throw rule('future_date');

  // Cargada sin señal: lo archivado mientras tanto se acepta; lo que no existe o es de otro hogar, no.
  const lenient = input.offline === true;
  const method = await methodOf(tx, householdId, input.methodId);
  if (!lenient && method.archived) throw rule('archived');
  const [category] = await tx<{ archived: boolean }[]>`
    select archived_at is not null as archived from public.categories where id = ${input.categoryId} and household_id = ${householdId}`;
  if (!category) throw new DomainError('not_found');
  if (!lenient && category.archived) throw rule('archived');
  if (input.cardId) {
    const [card] = await tx<{ archived: boolean }[]>`
      select archived_at is not null as archived from public.payment_cards where id = ${input.cardId} and payment_method_id = ${method.id}`;
    if (!card) throw new DomainError('not_found');
    if (!lenient && card.archived) throw rule('archived');
  }

  const count = input.installments?.count ?? 1;
  const first = input.installments?.first ?? 1;
  if (count > 1 && !method.installments) throw rule('installments_not_allowed');
  if (!amountFits(input.amount, count)) throw rule('amount_too_small');

  const all = await householdMembers(tx, householdId);
  if (method.payerId !== null && input.paidById !== undefined && input.paidById !== method.payerId) throw rule('payer_invalid');
  const paidById = method.payerId ?? input.paidById ?? memberId;
  if (!all.some((m) => m.id === paidById && m.active)) throw rule('payer_invalid');

  const plan = await planSplit(tx, householdId, input.split);
  const numbers = installmentNumbers(count, first);
  const amounts = installmentAmounts(input.amount, count);
  const placed = await placeInstallments(ctx, householdId, method, {
    purchasedOn: input.purchasedOn, first, numbers, shifted: input.shiftStatement === true,
  });
  // Antes de escribir: que el reparto sume en cada cuota (si no, split_total y no se escribe nada).
  const shares = numbers.map((n) => splitMoney(amounts[n - 1]!, plan.basis, plan.parts));

  await tx`insert into public.purchases (id, household_id, payment_method_id, purchased_on, first_installment, installment_count,
                                          statement_shift, created_by_member_id, currency_code)
           values (${input.id}, ${householdId}, ${method.id}, ${input.purchasedOn}, ${first}, ${count},
                   ${input.shiftStatement ? 1 : 0}, ${memberId}, ${input.currencyCode ?? null})`;
  const concept = input.concept?.length ? input.concept : null;
  await tx`
    insert into public.transactions ${tx(placed.map((p) => ({
      household_id: householdId, purchase_id: input.id, cycle_id: p.cycleId, statement_id: p.statementId,
      category_id: input.categoryId, payment_method_id: method.id, card_id: input.cardId ?? null, paid_by_member_id: paidById,
      concept, purchased_on: input.purchasedOn, amount_minor: amounts[p.number - 1]!, installment_number: p.number,
      installment_count: count, scope: plan.scope, visibility: plan.visibility, created_by_member_id: memberId,
    })))}`;
  // Sin `returning`: la política de lectura de un gasto privado no ve la fila de la misma sentencia.
  const created = await tx<{ id: string; number: number }[]>`
    select id, installment_number as number from public.transactions where purchase_id = ${input.id}`;
  const byNumber = new Map(created.map((c) => [c.number, c.id]));
  await tx`insert into public.transaction_shares ${tx(numbers.flatMap((n, i) => shares[i]!.map((s) => ({
    transaction_id: byNumber.get(n)!, household_id: householdId, member_id: s.memberId, amount_minor: s.amountMinor,
  }))))}`;
  return (await savedResult(tx, input.id))!;
}


/**
 * Un reintegro: una compra de una sola cuota, con monto y partes negativos. Vinculado a otra compra,
 * copia su categoría, alcance y visibilidad, y reparte con el peso de cada persona en toda la compra
 * (las cuotas que siguen vivas). Sin vincular, se arma como una compra. Cuenta en el período de su fecha.
 */
export async function createRefund(ctx: Ctx, input: In<'createRefund'>): Promise<Out<'createRefund'>> {
  const { tx } = ctx;
  const { householdId, memberId } = await me(tx);

  await tx`select pg_advisory_xact_lock(hashtextextended(${input.id}, 0))`;
  const saved = await savedResult(tx, input.id);
  if (saved) return saved;
  checkCurrency(input.currencyCode);

  const today = await householdToday(ctx, householdId);
  if (input.purchasedOn > today) throw rule('future_date');

  const method = await methodOf(tx, householdId, input.methodId);
  if (method.archived) throw rule('archived');
  if (input.cardId) {
    const [card] = await tx<{ archived: boolean }[]>`
      select archived_at is not null as archived from public.payment_cards where id = ${input.cardId} and payment_method_id = ${method.id}`;
    if (!card) throw new DomainError('not_found');
    if (card.archived) throw rule('archived');
  }
  const all = await householdMembers(tx, householdId);
  if (method.payerId !== null && input.paidById !== undefined && input.paidById !== method.payerId) throw rule('payer_invalid');
  const paidById = method.payerId ?? input.paidById ?? memberId;
  if (!all.some((m) => m.id === paidById && m.active)) throw rule('payer_invalid');

  let categoryId: string;
  let scope: Scope;
  let visibility: 'open' | 'private';
  let shares: { memberId: string; amountMinor: number }[];
  // Vinculado, la de su compra; suelto, la elegida (o, sin ella, la del hogar).
  let currency = input.currencyCode ?? null;
  if (input.refundOf !== undefined) {
    // Se bloquea la compra (como hace borrarla) para no vincular un reintegro a una que se está borrando.
    await tx`select 1 from public.purchases where id = ${input.refundOf} for share`;
    // Lo que ve quien llama: una compra que no ve (privada, de otro hogar) es como si no existiera.
    const original = await tx<{ categoryId: string; scope: Scope; visibility: 'open' | 'private'; isRefund: boolean; deleted: boolean; currency: string }[]>`
      select category_id as "categoryId", scope::text as scope, visibility::text as visibility, is_refund as "isRefund",
             currency_code::text as currency,
             deleted_at is not null as deleted
        from public.transactions where purchase_id = ${input.refundOf}`;
    const live = original.filter((o) => !o.deleted);
    if (live.length === 0) throw new DomainError('not_found');
    if (original.some((o) => o.isRefund)) throw rule('refund_invalid');
    const weights = await tx<{ memberId: string; weight: number }[]>`
      select s.member_id as "memberId", sum(abs(s.amount_minor))::float8 as weight
        from public.transaction_shares s join public.transactions t on t.id = s.transaction_id
       where t.purchase_id = ${input.refundOf} and t.deleted_at is null
       group by s.member_id`;
    // El monto se escribió viendo otra moneda (la compra cambió): no se reinterpreta.
    if (currency !== null && currency !== live[0]!.currency) throw new DomainError('stale');
    ({ categoryId, scope, visibility, currency } = live[0]!);
    shares = splitByWeights(-input.amount, weights);
  } else {
    const [category] = await tx<{ archived: boolean }[]>`
      select archived_at is not null as archived from public.categories where id = ${input.categoryId!} and household_id = ${householdId}`;
    if (!category) throw new DomainError('not_found');
    if (category.archived) throw rule('archived');
    const plan = await planSplit(tx, householdId, input.split!);
    categoryId = input.categoryId!;
    ({ scope, visibility } = plan);
    shares = splitMoney(-input.amount, plan.basis, plan.parts);
  }

  const [placed] = await placeInstallments(ctx, householdId, method, { purchasedOn: input.purchasedOn, first: 1, numbers: [1], shifted: false });
  await tx`insert into public.purchases (id, household_id, payment_method_id, purchased_on, first_installment, installment_count,
                                          statement_shift, created_by_member_id, currency_code)
           values (${input.id}, ${householdId}, ${method.id}, ${input.purchasedOn}, 1, 1, 0, ${memberId}, ${currency})`;
  await tx`
    insert into public.transactions (household_id, purchase_id, cycle_id, statement_id, category_id, payment_method_id, card_id,
      paid_by_member_id, concept, purchased_on, amount_minor, is_refund, refund_of_purchase_id, installment_number, installment_count,
      scope, visibility, created_by_member_id)
    values (${householdId}, ${input.id}, ${placed!.cycleId}, ${placed!.statementId}, ${categoryId}, ${method.id}, ${input.cardId ?? null},
      ${paidById}, ${input.concept?.length ? input.concept : null}, ${input.purchasedOn}, ${-input.amount}, true, ${input.refundOf ?? null}, 1, 1,
      ${scope}, ${visibility}, ${memberId})`;
  // Sin `returning`: la política de lectura de un gasto privado no ve la fila de la misma sentencia.
  const [created] = await tx<{ id: string }[]>`select id from public.transactions where purchase_id = ${input.id}`;
  await writeShares(tx, householdId, created!.id, shares);
  return (await savedResult(tx, input.id))!;
}

// ---------------------------------------------------------------------------------------------
// Editar, borrar y mover. Las tres bloquean la compra y comparan la versión que se abrió.
// ---------------------------------------------------------------------------------------------
type Opened = { id: string; methodId: string; purchasedOn: LocalDate; first: number; shift: number; version: number; currency: string };
type Installment = { id: string; n: number; scope: Scope; createdBy: string; amount: number; deleted: boolean; isRefund: boolean; refundOf: string | null };

/** La compra de mi hogar, bloqueada, con todas sus cuotas (también las borradas). Que no la vea es `not_found`. */
async function openPurchase(tx: Tx, purchaseId: string): Promise<{ purchase: Opened; installments: Installment[] }> {
  const [purchase] = await tx<Opened[]>`
    select id, payment_method_id as "methodId", purchased_on::text as "purchasedOn", first_installment as first,
           statement_shift as shift, version, currency_code::text as currency
      from public.purchases where id = ${purchaseId} for update`;
  if (!purchase) throw new DomainError('not_found');
  const installments = await tx<Installment[]>`
    select id, installment_number as n, scope::text as scope, created_by_member_id as "createdBy", amount_minor::float8 as amount,
           deleted_at is not null as deleted, is_refund as "isRefund", refund_of_purchase_id as "refundOf"
      from public.transactions where purchase_id = ${purchaseId} order by installment_number`;
  return { purchase, installments };
}

/** Las cuotas que alcanza `scope`: esa, esa y las siguientes, o todas. */
const reached = (installments: Installment[], scope: 'this' | 'following' | 'all', number: number): Installment[] =>
  installments.filter((i) => (scope === 'this' ? i.n === number : scope === 'following' ? i.n >= number : true));

/** Quien llama puede editar cada cuota (src/domain/permissions.ts). */
function mustEdit(all: Row[], callerId: string, installments: Installment[]): void {
  const caller = all.find((m) => m.id === callerId)!;
  for (const i of installments) {
    const author = all.find((m) => m.id === i.createdBy);
    if (!author || !canEditExpense(caller, author, i.scope)) throw new DomainError('no_permission');
  }
}

const versionOf = async (tx: Tx, purchaseId: string): Promise<number> =>
  (await tx<{ version: number }[]>`select version from public.purchases where id = ${purchaseId}`)[0]!.version;

async function writeShares(tx: Tx, householdId: string, transactionId: string, shares: { memberId: string; amountMinor: number }[]): Promise<void> {
  await tx`delete from public.transaction_shares where transaction_id = ${transactionId}`;
  await tx`insert into public.transaction_shares ${tx(shares.map((s) => ({
    transaction_id: transactionId, household_id: householdId, member_id: s.memberId, amount_minor: s.amountMinor,
  })))}`;
}

export async function updatePurchase(ctx: Ctx, input: In<'updatePurchase'>): Promise<Out<'updatePurchase'>> {
  const { tx, now } = ctx;
  const caller = await me(tx);
  const { purchase, installments } = await openPurchase(tx, input.purchaseId);
  const live = reached(installments, input.scope, input.installmentNumber).filter((i) => !i.deleted);
  if (live.length === 0) throw new DomainError('not_found');
  if (purchase.version !== input.version) throw new DomainError('stale');
  mustEdit(await householdMembers(tx, caller.householdId), caller.memberId, live);

  const { changes } = input;
  // Un reintegro vinculado copia la categoría y el reparto de su compra: no se cambian por separado.
  if (live.some((i) => i.refundOf !== null) && (changes.categoryId !== undefined || changes.split !== undefined)) throw rule('refund_invalid');
  if (changes.categoryId !== undefined) {
    const [category] = await tx<{ archived: boolean }[]>`
      select archived_at is not null as archived from public.categories where id = ${changes.categoryId} and household_id = ${caller.householdId}`;
    if (!category) throw new DomainError('not_found');
    if (category.archived) throw rule('archived');
  }
  const plan = changes.split ? await planSplit(tx, caller.householdId, changes.split) : null;
  if (changes.amount && !amountFits(changes.amount, live.length)) throw rule('amount_too_small');
  // El monto se escribe positivo; un reintegro se guarda negativo.
  const sign = live[0]!.isRefund ? -1 : 1;
  const newAmounts = changes.amount ? installmentAmounts(changes.amount, live.length).map((a) => sign * a) : null;

  if (changes.currencyCode !== undefined && changes.currencyCode !== purchase.currency) {
    checkCurrency(changes.currencyCode);
    if (live.some((i) => i.refundOf !== null)) throw rule('refund_invalid');
    if (live.length !== installments.filter((i) => !i.deleted).length) throw rule('currency_whole_purchase');
    // La compra quedó bloqueada arriba: un reintegro nuevo espera y toma la moneda que quede.
    const [refunded] = await tx<{ any: boolean }[]>`select private.has_live_refunds(${input.purchaseId}) as any`;
    if (refunded!.any) throw rule('currency_has_refunds');
    // Antes que las cuotas: la base las arrastra.
    await tx`update public.purchases set currency_code = ${changes.currencyCode} where id = ${input.purchaseId}`;
  }

  for (const [index, installment] of live.entries()) {
    const amount = newAmounts?.[index] ?? installment.amount;
    let shares: { memberId: string; amountMinor: number }[] | null = null;
    if (plan) shares = splitMoney(amount, plan.basis, plan.parts);
    else if (newAmounts) {
      // Solo cambia el monto: cada uno conserva su peso.
      const own = await tx<{ memberId: string; amount: number }[]>`
        select member_id as "memberId", amount_minor::float8 as amount from public.transaction_shares where transaction_id = ${installment.id}`;
      shares = splitByWeights(amount, own.map((s) => ({ memberId: s.memberId, weight: Math.abs(s.amount) })));
    }
    const columns = {
      ...(changes.concept !== undefined && { concept: changes.concept?.length ? changes.concept : null }),
      ...(changes.categoryId !== undefined && { category_id: changes.categoryId }),
      ...(newAmounts && { amount_minor: amount }),
      ...(plan && { scope: plan.scope, visibility: plan.visibility }),
      updated_by_member_id: caller.memberId,
      updated_at: now,
    };
    await tx`update public.transactions set ${tx(columns)} where id = ${installment.id}`;
    if (shares) await writeShares(tx, caller.householdId, installment.id, shares);
  }
  return { version: await versionOf(tx, input.purchaseId) };
}

/**
 * Borrado lógico con la hora del servidor. Si lo que alcanza ya estaba borrado (un reintento, aunque
 * la versión ya cambió por el primer borrado), no hace nada y no falla.
 */
export async function deletePurchase(ctx: Ctx, input: In<'deletePurchase'>): Promise<null> {
  const { tx, now } = ctx;
  const caller = await me(tx);
  const { purchase, installments } = await openPurchase(tx, input.purchaseId);
  const set = reached(installments, input.scope, input.installmentNumber);
  if (set.length === 0) throw new DomainError('not_found');
  const live = set.filter((i) => !i.deleted);
  if (live.length === 0) return null;
  if (purchase.version !== input.version) throw new DomainError('stale');
  const members = await householdMembers(tx, caller.householdId);
  mustEdit(members, caller.memberId, live);
  await tx`update public.transactions set deleted_by_member_id = ${caller.memberId}, deleted_at = ${now}
            where id = any(${live.map((i) => i.id)}::uuid[])`;

  // La compra se quedó sin cuotas: con `refunds: 'delete'` se van también sus reintegros, los que
  // quien llama ve (la RLS) y puede editar; los demás quedan.
  if (input.refunds === 'delete' && installments.every((i) => i.deleted || live.some((l) => l.id === i.id))) {
    const refunds = await tx<{ id: string; scope: Scope; createdBy: string }[]>`
      select id, scope::text as scope, created_by_member_id as "createdBy" from public.transactions
       where refund_of_purchase_id = ${input.purchaseId} and deleted_at is null`;
    const caller_ = members.find((m) => m.id === caller.memberId)!;
    const mine = refunds.filter((r) => {
      const author = members.find((m) => m.id === r.createdBy);
      return author !== undefined && canEditExpense(caller_, author, r.scope);
    });
    if (mine.length > 0) {
      await tx`update public.transactions set deleted_by_member_id = ${caller.memberId}, deleted_at = ${now}
                where id = any(${mine.map((r) => r.id)}::uuid[])`;
    }
  }
  return null;
}

/** Solo medios con resúmenes: pasa cada cuota al resumen siguiente al que le toca (o la devuelve). */
export async function moveToNextStatement(ctx: Ctx, input: In<'moveToNextStatement'>): Promise<Out<'moveToNextStatement'>> {
  const { tx } = ctx;
  const caller = await me(tx);
  const { purchase, installments } = await openPurchase(tx, input.purchaseId);
  const [method] = await tx<{ closing: AnyDateRule | null }[]>`select closing_rule as closing from public.payment_methods where id = ${purchase.methodId}`;
  if (method!.closing === null) throw rule('method_mismatch');
  if (purchase.version !== input.version) throw new DomainError('stale');
  const live = installments.filter((i) => !i.deleted);
  mustEdit(await householdMembers(tx, caller.householdId), caller.memberId, live);
  if (purchase.shift === (input.shifted ? 1 : 0) || live.length === 0) return { version: purchase.version };

  await tx`update public.purchases set statement_shift = ${input.shifted ? 1 : 0} where id = ${purchase.id}`;
  const placed = await placeInstallments(ctx, caller.householdId, { id: purchase.methodId, closing: method!.closing }, {
    purchasedOn: purchase.purchasedOn, first: purchase.first, numbers: live.map((i) => i.n), shifted: input.shifted,
  });
  for (const p of placed) {
    await tx`update public.transactions set cycle_id = ${p.cycleId}, statement_id = ${p.statementId}
              where purchase_id = ${purchase.id} and installment_number = ${p.number}`;
  }
  return { version: await versionOf(tx, purchase.id) };
}
