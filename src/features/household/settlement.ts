import { fetchMyHouseholdId } from '@/features/household/api';
import { supabase } from '@/lib/supabase';

export const settlementKey = (userId: string | null) => ['settlement', userId] as const;

/** Si el hogar divide gastos y lleva saldos. */
export async function fetchSettlement(): Promise<boolean> {
  const { data, error } = await supabase.from('households').select('settlement_enabled').single();
  if (error) throw error;
  return data.settlement_enabled;
}

export async function setSettlement(enabled: boolean): Promise<void> {
  const id = await fetchMyHouseholdId();
  // `single` falla si no se cambió ninguna fila, por ejemplo si ya no administra.
  const { error } = await supabase.from('households').update({ settlement_enabled: enabled }).eq('id', id ?? '').select('id').single();
  if (error) throw error;
}
