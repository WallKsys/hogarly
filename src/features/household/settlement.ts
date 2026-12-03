import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

export const settlementKey = (userId: string | null) => ['settlement', userId] as const;

/** Si el hogar divide gastos y lleva saldos. */
export async function fetchSettlement(): Promise<boolean> {
  const { data, error } = await supabase.from('households').select('settlement_enabled').single();
  if (error) throw error;
  return data.settlement_enabled;
}

export async function setSettlement(enabled: boolean): Promise<void> {
  await callApi('updateHousehold', { settlementEnabled: enabled });
}
