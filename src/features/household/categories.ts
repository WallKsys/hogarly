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

export async function saveCategory(change: CategoryChange): Promise<void> {
  const { error } = 'archive' in change
    ? await supabase.from('categories').update({ archived_at: new Date().toISOString() }).eq('id', change.id)
    : change.id === null
      ? await add(change.name.trim())
      : await supabase.from('categories').update({ name: change.name.trim() }).eq('id', change.id);
  if (error) throw error;
}
