import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

export type Category = { id: string; name: string; icon?: string | null };
/** Sin `icon`, el guardado queda como está. */
export type CategoryChange = { id: string | null; name: string; icon?: string } | { id: string; archive: true };

export const categoriesKey = (userId: string | null) => ['categories', userId] as const;

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('id, name, icon').is('archived_at', null).order('name');
  if (error) throw error;
  return data;
}

/** Por `api`: una que ya no existe es `not_found`; una repetida, `already_exists`. Archivar pone la hora del servidor. */
/** Devuelve el id de la que se guardó; al archivar, `null`. */
export async function saveCategory(change: CategoryChange): Promise<string | null> {
  if ('archive' in change) {
    await callApi('archiveCategory', { id: change.id });
    return null;
  }
  const fields = { name: change.name, ...(change.icon !== undefined && { icon: change.icon }) };
  return (await callApi('saveCategory', change.id === null ? fields : { id: change.id, ...fields })).categoryId;
}
