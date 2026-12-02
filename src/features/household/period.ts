import { todayIn, type DateRule, type LocalDate } from '@/domain/dateRule';
import { supabase } from '@/lib/supabase';

export type PeriodSettings = { rule: DateRule; today: LocalDate; currentEndsOn: LocalDate | null };

export const periodKey = (userId: string | null) => ['period-settings', userId] as const;

export async function fetchPeriodSettings(): Promise<PeriodSettings> {
  const household = await supabase.from('households').select('period_rule, time_zone').single();
  if (household.error) throw household.error;
  const today = todayIn(household.data.time_zone);
  const cycle = await supabase.from('billing_cycles').select('ends_on').lte('starts_on', today).gte('ends_on', today).maybeSingle();
  if (cycle.error) throw cycle.error;
  return { rule: household.data.period_rule as DateRule, today, currentEndsOn: cycle.data?.ends_on ?? null };
}

export async function setPeriodRule(rule: DateRule): Promise<void> {
  const { error } = await supabase.rpc('set_period_rule', { p_rule: rule });
  if (error) throw error;
}
