import type { DateRule, LocalDate } from '@/domain/dateRule';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

/** "Hoy" y el período en curso los da el servidor, con la zona del hogar. */
export type PeriodSettings = { rule: DateRule; today: LocalDate; currentEndsOn: LocalDate };

export const periodKey = (userId: string | null) => ['period-settings', userId] as const;

export async function fetchPeriodSettings(): Promise<PeriodSettings> {
  const [household, period] = await Promise.all([
    supabase.from('households').select('period_rule').single(),
    callApi('currentPeriod', {}),
  ]);
  if (household.error) throw household.error;
  return { rule: household.data.period_rule as DateRule, today: period.today, currentEndsOn: period.endsOn };
}

export async function setPeriodRule(rule: DateRule): Promise<void> {
  await callApi('setPeriodRule', { rule });
}
