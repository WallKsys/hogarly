import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

export const usedCurrenciesKey = (userId: string | null) => ['used-currencies', userId] as const;

/** Las monedas de lo que quien llama puede ver: gastos y fijos. */
export async function fetchUsedCurrencies(): Promise<string[]> {
  const { data, error } = await supabase.from('household_currencies').select('currency_code');
  if (error) throw error;
  return data.flatMap((row) => (row.currency_code ? [row.currency_code] : []));
}

export async function updateDefaultCurrency(code: string): Promise<void> {
  await callApi('updateHousehold', { currencyCode: code });
}
