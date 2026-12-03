import type { Input, Output } from '@/domain/api';
import type { LocalDate } from '@/domain/dateRule';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

/** `version`: para mandarla al confirmar o corregir (ediciones a la vez). */
export type Statement = { id: string; closesOn: LocalDate; dueOn: LocalDate; confirmed: boolean; version: number };

export const statementsKey = (methodId: string) => ['statements', methodId] as const;

export async function fetchStatements(methodId: string): Promise<Statement[]> {
  await callApi('prepareStatements', { methodId });
  const { data, error } = await supabase.from('card_statements').select('id, closes_on, due_on, status, version')
    .eq('payment_method_id', methodId).order('closes_on');
  if (error) throw error;
  return data.map((s) => ({ id: s.id, closesOn: s.closes_on, dueOn: s.due_on, confirmed: s.status === 'confirmed', version: s.version }));
}

/** Devuelven la versión que dejaron, para reconocer el cambio propio. */
export async function confirmStatement(s: Input<'confirmStatement'>): Promise<Output<'confirmStatement'>> {
  return callApi('confirmStatement', s);
}

export async function setStatementDates(s: Input<'setStatementDates'>): Promise<Output<'setStatementDates'>> {
  return callApi('setStatementDates', s);
}

const COUNT = 3;

/** Los próximos tres que faltan vencer. */
export const upcoming = (existing: Statement[], today: LocalDate) => existing.filter((s) => s.dueOn >= today).slice(0, COUNT);
