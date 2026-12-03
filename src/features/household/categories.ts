import { fetchMyHouseholdId } from '@/features/household/api';
import { supabase } from '@/lib/supabase';

export type Category = { id: string; name: string };
export type CategoryChange = { id: string | null; name: string } | { id: string; archive: true };

export const categoriesKey = (userId: string | null) => ['categories', userId] as const;

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('id, name').is('archived_at', null).order('name');
  if (error) throw error;
  return data;
}

async function add(name: string) {
  const householdId = await fetchMyHouseholdId();
  if (!householdId) throw new Error('Sin hogar');
  return supabase.from('categories').insert({ household_id: householdId, name });
}

/** Una edición tiene que cambiar su fila: si no, ya no existe o ya no se puede tocar. */
async function update(id: string, values: { name: string } | { archived_at: string }) {
  const { data, error } = await supabase.from('categories').update(values).eq('id', id).select('id');
  if (error) throw error;
  if (data.length !== 1) throw { code: 'P0002', message: 'La categoría no existe' };
}

export async function saveCategory(change: CategoryChange): Promise<void> {
  if ('archive' in change) return update(change.id, { archived_at: new Date().toISOString() });
  if (change.id !== null) return update(change.id, { name: change.name.trim() });
  const { error } = await add(change.name.trim());
  if (error) throw error;
}
