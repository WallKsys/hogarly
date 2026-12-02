import type { AnyDateRule, LocalDate } from '@/domain/dateRule';
import { nextStatement } from '@/domain/statement';
import { supabase } from '@/lib/supabase';

/** `id` es `null` si todavía no existe en la base. */
export type Statement = { id: string | null; closesOn: LocalDate; dueOn: LocalDate; confirmed: boolean };

export const statementsKey = (methodId: string) => ['statements', methodId] as const;

export async function fetchStatements(methodId: string): Promise<Statement[]> {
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

/** Los próximos tres que faltan vencer: los que existen y, si no alcanzan, los calculados. */
export function upcoming(closing: AnyDateRule, due: AnyDateRule, existing: Statement[], today: LocalDate): Statement[] {
  const all = [...existing];
  const pending = () => all.filter((s) => s.dueOn >= today);
  let last = all.at(-1);
  while (last && pending().length < COUNT && all.length < existing.length + 240) {
    last = { id: null, confirmed: false, ...nextStatement(closing, due, last.closesOn, last.dueOn) };
    all.push(last);
  }
  return pending().slice(0, COUNT);
}
