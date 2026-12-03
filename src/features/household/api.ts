import { toInput, type Draft } from '@/features/household/onboarding';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

/** Por RLS solo se ve el hogar propio. */
export async function fetchMyHouseholdId(): Promise<string | null> {
  const { data, error } = await supabase.from('households').select('id').maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

/** Un reintento después de una respuesta perdida manda el mismo id y recibe el mismo hogar. */
export async function createHousehold(d: Draft): Promise<string> {
  const { householdId } = await callApi('createHousehold', toInput(d));
  return householdId;
}

export async function fetchHouseholdSummary(householdId: string) {
  const household = await supabase.from('households').select('name').eq('id', householdId).single();
  if (household.error) throw household.error;
  const [period, members] = await Promise.all([
    callApi('currentPeriod', {}),
    supabase.from('household_members').select('id, display_name').eq('household_id', householdId)
      .eq('status', 'active').order('created_at').order('display_name'),
  ]);
  if (members.error) throw members.error;
  return { name: household.data.name, cycle: { startsOn: period.startsOn, endsOn: period.endsOn }, members: members.data };
}
