import { todayIn } from '@/domain/dateRule';
import { toRpcParams, type Draft } from '@/features/household/onboarding';
import { supabase } from '@/lib/supabase';

/** Por RLS solo se ve el hogar propio. */
export async function fetchMyHouseholdId(): Promise<string | null> {
  const { data, error } = await supabase.from('households').select('id').maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

const ALREADY_EXISTS = '23505';

export async function createHousehold(d: Draft): Promise<string> {
  const { data, error } = await supabase.rpc('create_household', toRpcParams(d));
  if (!error) return data;
  // Un reintento después de una respuesta perdida: el hogar ya se había creado.
  const existing = error.code === ALREADY_EXISTS ? await fetchMyHouseholdId() : null;
  if (!existing) throw error;
  return existing;
}

export async function fetchHouseholdSummary(householdId: string) {
  const household = await supabase.from('households').select('name, time_zone').eq('id', householdId).single();
  if (household.error) throw household.error;
  const today = todayIn(household.data.time_zone);
  const [cycle, members] = await Promise.all([
    supabase.from('billing_cycles').select('starts_on, ends_on').eq('household_id', householdId)
      .lte('starts_on', today).gte('ends_on', today).maybeSingle(),
    supabase.from('household_members').select('id, display_name').eq('household_id', householdId)
      .eq('status', 'active').order('created_at').order('display_name'),
  ]);
  if (cycle.error) throw cycle.error;
  if (members.error) throw members.error;
  return { name: household.data.name, cycle: cycle.data, members: members.data };
}
