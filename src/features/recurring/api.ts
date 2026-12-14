import type { Input } from '@/contract';
import type { DateRule, LocalDate } from '@/domain/dateRule';
import { callApi } from '@/lib/api';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

type Scope = Database['public']['Enums']['split_scope'];
type Visibility = Database['public']['Enums']['visibility'];

/** Un fijo, con su reparto propio (vacío si sigue la regla del hogar) y la versión para editarlo. */
export type Recurring = {
  id: string;
  concept: string;
  categoryId: string;
  categoryName: string;
  methodId: string;
  methodName: string;
  cardId: string | null;
  paidById: string;
  createdById: string;
  estimatedMinor: number;
  currencyCode: string;
  dateRule: DateRule;
  autoConfirm: boolean;
  /** `null`: sigue la regla vigente del hogar (sin partes propias). */
  splitBasis: 'equal' | 'percentage' | null;
  scope: Scope;
  visibility: Visibility;
  startsOn: LocalDate;
  endsOn: LocalDate | null;
  version: number;
  shares: { memberId: string; weight: number }[];
};

/** Lo que toca a un fijo en un período: pendiente hasta confirmarlo (se vuelve un gasto) o saltearlo. */
export type Occurrence = {
  /** Lo confirmado: el importe del gasto que se cargó, que puede no ser el estimado. */
  paid?: { amountMinor: number; currencyCode: string };
  id: string;
  recurringId: string;
  cycleId: string;
  expectedOn: LocalDate;
  estimatedMinor: number;
  /** La suya: lo confirmado o salteado no cambia de moneda con el fijo. */
  currencyCode: string;
  status: 'pending' | 'confirmed' | 'skipped';
  transactionId: string | null;
};

export const recurringKey = (userId: string | null) => ['recurring', userId] as const;
export const occurrenceKey = (userId: string | null, id: string | null) => ['occurrences', userId, 'one', id] as const;
export const occurrencesKey = (userId: string | null, cycleId: string | null) => ['occurrences', userId, cycleId] as const;

const COLUMNS = 'id, concept, category_id, payment_method_id, card_id, paid_by_member_id, created_by_member_id, estimated_minor, currency_code, date_rule, '
  + 'auto_confirm, split_basis, scope, visibility, starts_on, ends_on, version, recurring_shares(member_id, weight)';

/** Los fijos que ve quien llama (la RLS decide), con nombres, del más nuevo al más viejo. */
export async function fetchRecurring(): Promise<Recurring[]> {
  const [found, categories, methods] = await Promise.all([
    supabase.from('recurring_expenses').select(COLUMNS).is('deleted_at', null).order('created_at', { ascending: false }),
    supabase.from('categories').select('id, name'),
    supabase.from('payment_methods').select('id, name'),
  ]);
  for (const r of [found, categories, methods]) if (r.error) throw r.error;
  const category = new Map(categories.data!.map((c) => [c.id, c.name]));
  const method = new Map(methods.data!.map((m) => [m.id, m.name]));
  return (found.data as unknown as RecurringRow[]).map((r) => ({
    id: r.id,
    concept: r.concept,
    categoryId: r.category_id,
    categoryName: category.get(r.category_id) ?? '',
    methodId: r.payment_method_id,
    methodName: method.get(r.payment_method_id) ?? '',
    cardId: r.card_id,
    paidById: r.paid_by_member_id,
    createdById: r.created_by_member_id,
    estimatedMinor: r.estimated_minor,
    currencyCode: r.currency_code,
    dateRule: r.date_rule,
    autoConfirm: r.auto_confirm,
    splitBasis: r.split_basis,
    scope: r.scope,
    visibility: r.visibility,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    version: r.version,
    shares: r.recurring_shares.map((s) => ({ memberId: s.member_id, weight: s.weight })),
  }));
}

type RecurringRow = {
  id: string; concept: string; category_id: string; payment_method_id: string; card_id: string | null; paid_by_member_id: string; created_by_member_id: string;
  estimated_minor: number; currency_code: string; date_rule: DateRule; auto_confirm: boolean; split_basis: 'equal' | 'percentage' | null; scope: Scope; visibility: Visibility; starts_on: string;
  ends_on: string | null; version: number; recurring_shares: { member_id: string; weight: number }[];
};

const OCCURRENCE_COLUMNS = 'id, recurring_id, cycle_id, expected_on, estimated_minor, currency_code, status, transaction_id, '
  + 'transactions!recurring_occurrences_household_id_transaction_id_fkey(amount_minor, currency_code, deleted_at)';
type OccurrenceRow = {
  id: string; recurring_id: string; cycle_id: string; expected_on: string; estimated_minor: number; currency_code: string;
  status: Occurrence['status']; transaction_id: string | null;
  transactions?: { amount_minor: number; currency_code: string; deleted_at: string | null } | null;
};
const occurrenceOf = (o: OccurrenceRow): Occurrence => ({
  id: o.id, recurringId: o.recurring_id, cycleId: o.cycle_id, expectedOn: o.expected_on, estimatedMinor: o.estimated_minor,
  currencyCode: o.currency_code, status: o.status, transactionId: o.transaction_id,
  // Lo pagado de verdad, si ese gasto sigue vivo.
  ...(o.transactions && !o.transactions.deleted_at && { paid: { amountMinor: o.transactions.amount_minor, currencyCode: o.transactions.currency_code } }),
});

/** Las ocurrencias de un período, de la más nueva a la más vieja. */
export async function fetchOccurrences(cycleId: string): Promise<Occurrence[]> {
  const { data, error } = await supabase.from('recurring_occurrences').select(OCCURRENCE_COLUMNS)
    .eq('cycle_id', cycleId).order('expected_on', { ascending: false });
  if (error) throw error;
  return (data as unknown as OccurrenceRow[]).map(occurrenceOf);
}

/** Las pendientes de todos los períodos, de la más nueva a la más vieja. */
export async function fetchPendingOccurrences(): Promise<Occurrence[]> {
  const { data, error } = await supabase.from('recurring_occurrences').select(OCCURRENCE_COLUMNS)
    .eq('status', 'pending').order('expected_on', { ascending: false });
  if (error) throw error;
  return (data as unknown as OccurrenceRow[]).map(occurrenceOf);
}

/** Una ocurrencia, o `null` si no existe o quien llama no la ve. */
export async function fetchOccurrence(id: string): Promise<Occurrence | null> {
  const { data, error } = await supabase.from('recurring_occurrences').select(OCCURRENCE_COLUMNS).eq('id', id);
  if (error) throw error;
  return data[0] ? occurrenceOf(data[0] as unknown as OccurrenceRow) : null;
}

export const saveRecurring = (input: Input<'saveRecurring'>) => callApi('saveRecurring', input);
export const confirmOccurrence = (input: Input<'confirmOccurrence'>) => callApi('confirmOccurrence', input);
export const deleteRecurring = (input: Input<'deleteRecurring'>) => callApi('deleteRecurring', input);
export const skipOccurrence = (input: Input<'skipOccurrence'>) => callApi('skipOccurrence', input);
export const syncRecurring = () => callApi('syncRecurring', {});
