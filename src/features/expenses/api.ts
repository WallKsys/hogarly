import type { Input } from '@/domain/api';
import type { LocalDate } from '@/domain/dateRule';
import { callApi } from '@/lib/api';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type Scope = Database['public']['Enums']['split_scope'];
export type Visibility = Database['public']['Enums']['visibility'];

/** Una cuota (una compra de un pago es una sola). `version` es la de su compra, para mandarla al editar. */
export type Expense = {
  id: string;
  purchaseId: string;
  concept: string | null;
  categoryId: string;
  categoryName: string;
  methodId: string;
  methodName: string;
  amountMinor: number;
  /** La de su compra: todas las cuotas y sus reintegros van en la misma. */
  currencyCode: string;
  purchasedOn: string;
  installmentNumber: number;
  installmentCount: number;
  scope: Scope;
  visibility: Visibility;
  paidById: string;
  createdById: string;
  cycleId: string;
  shares: { memberId: string; amountMinor: number }[];
  version: number;
  /** La compra se movió al resumen siguiente (solo medios con resúmenes). */
  shifted: boolean;
  /** Un reintegro: su monto y sus partes son negativos. */
  isRefund: boolean;
  /** De qué compra es el reintegro (puede no verse si la compra es privada de otros). */
  refundOfId: string | null;
};

export const expensesKey = (userId: string | null, cycleId: string | null) => ['expenses', userId, cycleId] as const;
export const expenseKey = (userId: string | null, purchaseId: string | null) => ['expense', userId, purchaseId] as const;
export const refundsKey = (userId: string | null, purchaseId: string | null) => ['refunds', userId, purchaseId] as const;
export const linkableKey = (userId: string | null, query: string) => ['linkable', userId, query] as const;

export type SearchFilters = {
  text: string;
  categoryId: string | null;
  methodId: string | null;
  from: LocalDate | null;
  to: LocalDate | null;
};

export const SEARCH_LIMIT = 50;

export const searchExpensesKey = (userId: string | null, filters: SearchFilters) =>
  ['search-expenses', userId, filters.text.trim(), filters.categoryId, filters.methodId, filters.from, filters.to] as const;

export const hasSearchFilter = (filters: SearchFilters): boolean =>
  filters.text.trim() !== '' || filters.categoryId !== null || filters.methodId !== null || filters.from !== null || filters.to !== null;

const COLUMNS = 'id, purchase_id, concept, category_id, payment_method_id, amount_minor, currency_code, purchased_on, installment_number, '
  + 'installment_count, scope, visibility, paid_by_member_id, created_by_member_id, cycle_id, is_refund, refund_of_purchase_id, transaction_shares(member_id, amount_minor)';

/** Lo que ve quien llama (RLS decide qué gastos), con nombres y la versión de la compra. */
async function load(filter: (rows: ReturnType<ReturnType<typeof base>['select']>) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<Expense[]> {
  const found = await filter(base().select(COLUMNS));
  if (found.error) throw found.error;
  const rows = (found.data ?? []) as ExpenseRow[];
  if (rows.length === 0) return [];
  const purchaseIds = [...new Set(rows.map((r) => r.purchase_id))];
  const [purchases, categories, methods] = await Promise.all([
    supabase.from('purchases').select('id, version, statement_shift').in('id', purchaseIds),
    supabase.from('categories').select('id, name'),
    supabase.from('payment_methods').select('id, name'),
  ]);
  for (const r of [purchases, categories, methods]) if (r.error) throw r.error;
  const purchase = new Map(purchases.data!.map((p) => [p.id, p]));
  const category = new Map(categories.data!.map((c) => [c.id, c.name]));
  const method = new Map(methods.data!.map((m) => [m.id, m.name]));
  return rows.map((r) => ({
    id: r.id,
    purchaseId: r.purchase_id,
    concept: r.concept,
    categoryId: r.category_id,
    categoryName: category.get(r.category_id) ?? '',
    methodId: r.payment_method_id,
    methodName: method.get(r.payment_method_id) ?? '',
    amountMinor: r.amount_minor,
    currencyCode: r.currency_code,
    purchasedOn: r.purchased_on,
    installmentNumber: r.installment_number,
    installmentCount: r.installment_count,
    scope: r.scope,
    visibility: r.visibility,
    paidById: r.paid_by_member_id,
    createdById: r.created_by_member_id,
    cycleId: r.cycle_id,
    shares: r.transaction_shares.map((s) => ({ memberId: s.member_id, amountMinor: s.amount_minor })),
    version: purchase.get(r.purchase_id)?.version ?? 1,
    shifted: (purchase.get(r.purchase_id)?.statement_shift ?? 0) === 1,
    isRefund: r.is_refund,
    refundOfId: r.refund_of_purchase_id,
  }));
}

type ExpenseRow = {
  id: string; purchase_id: string; concept: string | null; category_id: string; payment_method_id: string; amount_minor: number; currency_code: string;
  purchased_on: string; installment_number: number; installment_count: number; scope: Scope; visibility: Visibility;
  paid_by_member_id: string; created_by_member_id: string; cycle_id: string; is_refund: boolean; refund_of_purchase_id: string | null;
  transaction_shares: { member_id: string; amount_minor: number }[];
};

const base = () => supabase.from('transactions');

/** Los gastos de un período, lo más nuevo primero. */
export const fetchExpenses = (cycleId: string): Promise<Expense[]> =>
  load((q) => q.eq('cycle_id', cycleId).is('deleted_at', null)
    .order('purchased_on', { ascending: false }).order('created_at', { ascending: false }));

/** Todas las cuotas de una compra, en orden. */
export const fetchPurchase = (purchaseId: string): Promise<Expense[]> =>
  load((q) => q.eq('purchase_id', purchaseId).is('deleted_at', null).order('installment_number'));

/** Los reintegros vivos de una compra (los que quien llama ve). */
export const fetchRefundsOf = (purchaseId: string): Promise<Expense[]> =>
  load((q) => q.eq('refund_of_purchase_id', purchaseId).is('deleted_at', null).order('purchased_on', { ascending: false }));

const LINKABLE = 20;
const LIKE_ESCAPE = /[\\%_]/g;
const QUOTE_ESCAPE = /[\\"]/g;
/** `%texto%` para `ilike`, con los comodines del texto escapados. */
const likePattern = (text: string) => `%${text.replace(LIKE_ESCAPE, '\\$&')}%`;
/** Un valor dentro de un filtro `or` de PostgREST: entre comillas, para que comas y paréntesis no lo corten. */
const quoted = (value: string) => `"${value.replace(QUOTE_ESCAPE, '\\$&')}"`;

/**
 * Compras para vincular un reintegro: sin reintegros ni borradas, una fila por compra, las 20 más
 * recientes que quien llama ve. Con texto, las que lo tienen en el concepto o en el nombre de la
 * categoría, de cualquier fecha.
 */
export async function fetchLinkable(text: string): Promise<Expense[]> {
  const query = text.trim();
  let filter = '';
  if (query !== '') {
    const categories = await supabase.from('categories').select('id').ilike('name', likePattern(query));
    if (categories.error) throw categories.error;
    const ids = (categories.data ?? []).map((c) => c.id);
    filter = [`concept.ilike.${quoted(likePattern(query))}`, ...(ids.length > 0 ? [`category_id.in.(${ids.join(',')})`] : [])].join(',');
  }
  // Una compra en cuotas son varias filas: se piden de más y se queda con la primera de cada una.
  const rows = await load((q) => (filter === '' ? q : q.or(filter)).eq('is_refund', false).is('deleted_at', null)
    .order('purchased_on', { ascending: false }).order('created_at', { ascending: false }).limit(LINKABLE * 10));
  const seen = new Set<string>();
  return rows.filter((e) => !seen.has(e.purchaseId) && seen.add(e.purchaseId)).slice(0, LINKABLE);
}

/**
 * Busca gastos vivos (cuotas y reintegros que quien llama ve), lo más nuevo primero. El texto busca
 * en el concepto y, si no se eligió una categoría puntual, también en el nombre de la categoría.
 */
export async function searchExpenses(filters: SearchFilters): Promise<Expense[]> {
  if (!hasSearchFilter(filters)) return [];
  const query = filters.text.trim();
  let textFilter = '';
  if (query !== '') {
    const pattern = likePattern(query);
    if (filters.categoryId !== null) {
      textFilter = `concept.ilike.${quoted(pattern)}`;
    } else {
      const categories = await supabase.from('categories').select('id').ilike('name', pattern);
      if (categories.error) throw categories.error;
      const ids = (categories.data ?? []).map((c) => c.id);
      textFilter = [`concept.ilike.${quoted(pattern)}`, ...(ids.length > 0 ? [`category_id.in.(${ids.join(',')})`] : [])].join(',');
    }
  }
  type Query = ReturnType<ReturnType<typeof base>['select']>;
  const matching = (q: Query) => {
    let next = q.is('deleted_at', null);
    if (textFilter !== '') next = next.or(textFilter);
    if (filters.categoryId !== null) next = next.eq('category_id', filters.categoryId);
    if (filters.methodId !== null) next = next.eq('payment_method_id', filters.methodId);
    if (filters.from !== null) next = next.gte('purchased_on', filters.from);
    if (filters.to !== null) next = next.lte('purchased_on', filters.to);
    return next.order('purchased_on', { ascending: false }).order('created_at', { ascending: false })
      .order('purchase_id').order('installment_number');
  };
  const ids = await firstOfEachPurchase((from, to) => matching(base().select('id, purchase_id') as unknown as Query).range(from, to));
  if (ids.length === 0) return [];
  return load((q) => matching(q.in('id', ids)));
}

/**
 * De cada compra que coincide, su primera cuota (llegan ordenadas), hasta `SEARCH_LIMIT` compras: una en
 * doce cuotas es un resultado y no doce. Se lee de a partes porque el límite es de compras, no de filas.
 */
async function firstOfEachPurchase(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<string[]> {
  const chosen = new Map<string, string>();
  for (let from = 0; ;) {
    const found = await page(from, from + 499);
    if (found.error) throw found.error;
    const rows = (found.data ?? []) as { id: string; purchase_id: string }[];
    for (const row of rows) {
      if (!chosen.has(row.purchase_id) && chosen.size < SEARCH_LIMIT) chosen.set(row.purchase_id, row.id);
    }
    if (rows.length < 500 || chosen.size >= SEARCH_LIMIT) return [...chosen.values()];
    from += rows.length;
  }
}

export const createRefund = (input: Input<'createRefund'>) => callApi('createRefund', input);
export const createPurchase = (input: Input<'createPurchase'>) => callApi('createPurchase', input);
export const updatePurchase = (input: Input<'updatePurchase'>) => callApi('updatePurchase', input);
export const deletePurchase = (input: Input<'deletePurchase'>) => callApi('deletePurchase', input);
export const moveToNextStatement = (input: Input<'moveToNextStatement'>) => callApi('moveToNextStatement', input);

/** La moneda del hogar y el período en curso, con el "hoy" del servidor. */
export type HouseholdInfo = {
  /** El nombre del hogar; falta en lo guardado por una versión anterior. */
  name?: string;
  currencyCode: string;
  exponent: number;
  today: LocalDate;
  period: { startsOn: LocalDate; endsOn: LocalDate };
  /** La zona del hogar: sin señal, "hoy" sale del reloj del celular en esta zona. */
  timeZone?: string;
};

export const householdInfoKey = (userId: string | null) => ['household-info', userId] as const;

export async function fetchHouseholdInfo(): Promise<HouseholdInfo> {
  const [household, period] = await Promise.all([
    supabase.from('households').select('name, currency_code, currency_exponent, time_zone').single(),
    callApi('currentPeriod', {}),
  ]);
  if (household.error) throw household.error;
  return {
    name: household.data.name,
    currencyCode: household.data.currency_code,
    exponent: household.data.currency_exponent,
    timeZone: household.data.time_zone,
    today: period.today,
    period: { startsOn: period.startsOn, endsOn: period.endsOn },
  };
}

export type Cycle = { id: string; seq: number; startsOn: LocalDate; endsOn: LocalDate };

export const cyclesKey = (userId: string | null) => ['cycles', userId] as const;

/** Los períodos que existen, del más viejo al más nuevo. */
export async function fetchCycles(): Promise<Cycle[]> {
  const { data, error } = await supabase.from('billing_cycles').select('id, seq, starts_on, ends_on').order('seq');
  if (error) throw error;
  return data.map((c) => ({ id: c.id, seq: c.seq, startsOn: c.starts_on, endsOn: c.ends_on }));
}
