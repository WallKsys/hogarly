import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import type { Category } from '@/features/household/categories';
import { supabase } from '@/lib/supabase';
import { isCatchAll } from '@/ui/categoryIcons';

/** Con más categorías activas que esto, se muestran las más usadas y "Todas". */
export const GRID_SIZE = 8;

/** Cuántas compras de las últimas `limit` van a cada categoría. Las filas, de la más nueva a la más vieja. */
export function countByCategory(rows: { purchase_id: string; category_id: string }[], limit = 100): Record<string, number> {
  const counts: Record<string, number> = {};
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.size === limit) break;
    if (seen.has(row.purchase_id)) continue;
    seen.add(row.purchase_id);
    counts[row.category_id] = (counts[row.category_id] ?? 0) + 1;
  }
  return counts;
}

export const categoryUsageKey = (userId: string | null) => ['category-usage', userId] as const;

export async function fetchCategoryUsage(memberId: string): Promise<Record<string, number>> {
  // Una compra en cuotas son varias filas: se piden de más.
  const { data, error } = await supabase.from('transactions').select('purchase_id, category_id')
    .eq('created_by_member_id', memberId).eq('is_refund', false).is('deleted_at', null)
    .order('created_at', { ascending: false }).limit(300);
  if (error) throw error;
  return countByCategory(data);
}

/** "Otros" al final, donde se la busca; el resto queda como viene. */
export const catchAllLast = (list: Category[]): Category[] => [...list].sort((a, b) => Number(isCatchAll(a)) - Number(isCatchAll(b)));

/** Lo que va en la grilla. `all` viene ordenada por nombre, y ese orden se conserva: así no cambian de lugar. */
export function gridCategories(all: Category[], usage: Record<string, number> | undefined, selectedId: string | null): { shown: Category[]; more: boolean } {
  if (all.length <= GRID_SIZE) return { shown: catchAllLast(all), more: false };
  const most = new Set([...all].sort((a, b) => (usage?.[b.id] ?? 0) - (usage?.[a.id] ?? 0)).slice(0, GRID_SIZE - 1));
  const shown = all.filter((c) => most.has(c));
  const selected = all.find((c) => c.id === selectedId);
  if (selected && !shown.includes(selected)) shown[shown.length - 1] = selected;
  return { shown: catchAllLast(shown), more: true };
}

/**
 * El uso de quien carga, fijo mientras dura el formulario. `undefined` solo mientras se está pidiendo y no
 * hay nada guardado; si falla, sigue con `{}`. No se pide si entran todas en la grilla.
 */
export function useCategoryUsage(memberId: string | undefined, categories: Category[] | undefined) {
  const { userId } = useSession();
  const many = (categories?.length ?? 0) > GRID_SIZE;
  const query = useQuery({
    queryKey: categoryUsageKey(userId),
    queryFn: () => fetchCategoryUsage(memberId!),
    enabled: many && memberId !== undefined,
  });
  const [usage, setUsage] = useState<Record<string, number>>();
  const waiting = query.data === undefined && query.fetchStatus === 'fetching';
  if (usage === undefined && categories !== undefined && memberId !== undefined && !waiting) setUsage(query.data ?? {});
  return { usage, query };
}
