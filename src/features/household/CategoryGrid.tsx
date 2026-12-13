import { es } from '@/i18n/es';
import { AddCategory } from '@/features/household/AddCategory';
import type { Category } from '@/features/household/categories';
import { catchAllLast, gridCategories } from '@/features/household/categoryUsage';
import { useMembers } from '@/features/members/useMembers';
import { CategoryTiles } from '@/ui/CategoryTiles';

/** Las categorías en grilla. Con muchas, las más usadas y "Todas", que abre una lista con buscador. Quien administra crea desde "Nueva", en el título. */
export function CategoryGrid({ categories, usage, value, onChange }: {
  categories: Category[];
  usage: Record<string, number> | undefined;
  value: string | null;
  onChange: (id: string) => void;
}) {
  const { isAdmin } = useMembers();
  const { shown, more } = gridCategories(categories, usage, value);
  return (
    <CategoryTiles
      shown={shown}
      all={catchAllLast(categories)}
      more={more}
      value={value}
      onChange={onChange}
      createForm={isAdmin ? (onAdded) => <AddCategory label={es.categories.name} onAdded={onAdded} /> : undefined}
    />
  );
}
