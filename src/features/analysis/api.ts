import type { AnalysisExpense } from '@/domain/analysis';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

type Scope = Database['public']['Enums']['split_scope'];

type Row = {
  cycle_id: string;
  category_id: string;
  amount_minor: number;
  currency_code: string;
  scope: Scope;
  paid_by_member_id: string;
  transaction_shares: { member_id: string; amount_minor: number }[];
};

/** Empieza con `'expenses'` para que Realtime la invalide automáticamente al cambiar cualquier gasto. */
export const analysisKey = (userId: string | null, cycleIds: string[]) =>
  ['expenses', 'analysis', userId, ...cycleIds] as const;

/**
 * La base devuelve como mucho 1.000 filas por consulta y varios períodos las superan: se pide de a
 * partes hasta tener las que dice que hay. El orden fijo evita repetir o saltear entre partes.
 */
async function fetchRows(cycleIds: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error, count } = await supabase
      .from('transactions')
      .select('cycle_id, category_id, amount_minor, currency_code, scope, paid_by_member_id, transaction_shares(member_id, amount_minor)', { count: 'exact' })
      .in('cycle_id', cycleIds)
      .is('deleted_at', null)
      .order('id')
      .range(rows.length, rows.length + 999);
    if (error) throw error;
    const batch = (data ?? []) as Row[];
    rows.push(...batch);
    if (batch.length === 0 || rows.length >= (count ?? 0)) return rows;
  }
}

/** Gastos vivos de varios períodos, con sus partes y nombre de categoría. */
export async function fetchAnalysisExpenses(cycleIds: string[]): Promise<AnalysisExpense[]> {
  if (cycleIds.length === 0) return [];
  const [rows, categories] = await Promise.all([
    fetchRows(cycleIds),
    supabase.from('categories').select('id, name, icon'),
  ]);
  if (categories.error) throw categories.error;
  const catNames = new Map((categories.data ?? []).map((c) => [c.id, c.name]));
  const catIcons = new Map((categories.data ?? []).map((c) => [c.id, c.icon ?? null]));
  return rows.map((r) => ({
    cycleId: r.cycle_id,
    categoryId: r.category_id,
    categoryName: catNames.get(r.category_id) ?? '',
    categoryIcon: catIcons.get(r.category_id) ?? null,
    amountMinor: r.amount_minor,
    currencyCode: r.currency_code,
    scope: r.scope,
    paidById: r.paid_by_member_id,
    shares: r.transaction_shares.map((s) => ({ memberId: s.member_id, amountMinor: s.amount_minor })),
  }));
}

// Empieza con 'balances': lo que cambia un gasto o un miembro puede volver privado o abierto el hogar.
export const openHouseholdKey = (userId: string | null) => ['balances', userId, 'open'] as const;

/** Si nadie es privado y no queda ningún gasto privado guardado. */
export async function fetchHouseholdOpen(): Promise<boolean> {
  const { data, error } = await supabase.rpc('household_is_open');
  if (error) throw error;
  return data === true;
}
