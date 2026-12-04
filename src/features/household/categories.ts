import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

export type Category = { id: string; name: string };
export type CategoryChange = { id: string | null; name: string } | { id: string; archive: true };

export const categoriesKey = (userId: string | null) => ['categories', userId] as const;

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('id, name').is('archived_at', null).order('name');
  if (error) throw error;
  return data;
}

/** Por `api`: una que ya no existe es `not_found`; una repetida, `already_exists`. Archivar pone la hora del servidor. */
export async function saveCategory(change: CategoryChange): Promise<void> {
  if ('archive' in change) await callApi('archiveCategory', { id: change.id });
  else await callApi('saveCategory', change.id === null ? { name: change.name } : { id: change.id, name: change.name });
}
