import type { LocalDate } from '@/domain/dateRule';
import { supabase } from '@/lib/supabase';

export type Statement = { id: string; closesOn: LocalDate; dueOn: LocalDate; confirmed: boolean };

export const statementsKey = (methodId: string) => ['statements', methodId] as const;

export async function fetchStatements(methodId: string): Promise<Statement[]> {
  const prepared = await supabase.rpc('prepare_statements', { p_method: methodId });
  if (prepared.error) throw prepared.error;
  const { data, error } = await supabase.from('card_statements').select('id, closes_on, due_on, status')
    .eq('payment_method_id', methodId).order('closes_on');
  if (error) throw error;
  return data.map((s) => ({ id: s.id, closesOn: s.closes_on, dueOn: s.due_on, confirmed: s.status === 'confirmed' }));
}

export async function confirmStatement(id: string): Promise<void> {
  const { error } = await supabase.rpc('confirm_statement', { p_statement: id });
  if (error) throw error;
}

export async function setStatementDates(s: { id: string; closesOn: LocalDate; dueOn: LocalDate }): Promise<void> {
  const { error } = await supabase.rpc('set_statement_dates', { p_statement: s.id, p_closes_on: s.closesOn, p_due_on: s.dueOn });
  if (error) throw error;
}

const COUNT = 3;

/** Los próximos tres que faltan vencer. */
export const upcoming = (existing: Statement[], today: LocalDate) => existing.filter((s) => s.dueOn >= today).slice(0, COUNT);
