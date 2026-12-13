import type { Input } from '@/domain/api';
import type { Budget, Spending } from '@/domain/budget';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

export const budgetKey = (userId: string | null) => ['budget', userId] as const;

export async function fetchBudget(): Promise<Budget | null> {
  const { data, error } = await supabase.from('budget_configs').select('amount_minor, currency_code, thresholds').maybeSingle();
  if (error) throw error;
  return data && { amountMinor: data.amount_minor, currencyCode: data.currency_code, thresholds: data.thresholds };
}

export async function saveBudget(input: Input<'setBudget'>): Promise<void> {
  await callApi('setBudget', input);
}

// Empieza con "expenses": un gasto nuevo lo relee.
export const upcomingKey = (userId: string | null, cycleIds: string[]) => ['expenses', userId, 'upcoming', cycleIds] as const;

/** El gasto común ya cargado en esos períodos (cuotas y compras de un pago que caen ahí). */
export async function fetchUpcoming(cycleIds: string[]): Promise<(Spending & { cycleId: string })[]> {
  if (cycleIds.length === 0) return [];
  const { data, error } = await supabase.from('transactions').select('cycle_id, amount_minor, currency_code, scope')
    .eq('scope', 'common').in('cycle_id', cycleIds).is('deleted_at', null);
  if (error) throw error;
  return data.map((t) => ({ cycleId: t.cycle_id, amountMinor: t.amount_minor, currencyCode: t.currency_code, scope: t.scope }));
}

export type DueStatement = { id: string; methodId: string; closesOn: string };

// Empieza con "statements": confirmar uno lo relee.
export const dueStatementsKey = (userId: string | null, today: string) => ['statements', 'due', userId, today] as const;

/** Los resúmenes estimados cuyo cierre ya llegó: el más reciente de cada medio. */
export async function fetchDueStatements(today: string): Promise<DueStatement[]> {
  const { data, error } = await supabase.from('card_statements').select('id, payment_method_id, closes_on')
    .eq('status', 'estimated').lte('closes_on', today).order('closes_on', { ascending: false });
  if (error) throw error;
  const seen = new Set<string>();
  return data.filter((s) => !seen.has(s.payment_method_id) && seen.add(s.payment_method_id))
    .map((s) => ({ id: s.id, methodId: s.payment_method_id, closesOn: s.closes_on }));
}
