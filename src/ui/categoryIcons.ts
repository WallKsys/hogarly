import { es } from '@/i18n/es';
import type { IconName } from '@/ui/Icon';
import { plain } from '@/ui/plain';

const NAMES = [
  'food-apple', 'cart', 'silverware-fork-knife', 'coffee', 'home', 'sofa', 'lightning-bolt', 'water', 'fire', 'wifi', 'bus', 'car',
  'gas-station', 'heart-pulse', 'pill', 'school', 'tshirt-crew', 'paw', 'baby-carriage', 'gift', 'airplane', 'glass-cocktail', 'dumbbell',
  'dots-horizontal',
] as const satisfies readonly IconName[];

/** Los íconos que se pueden elegir para una categoría. Se guarda `name`. */
export const CATEGORY_ICONS = NAMES.map((name) => ({ name, label: es.categories.icons[name] }));

/** Los de las categorías de ejemplo, en el orden de `es.defaults.categories`. */
const DEFAULTS: IconName[] = ['food-apple', 'home', 'lightning-bolt', 'bus', 'heart-pulse', 'glass-cocktail', 'tshirt-crew', 'dots-horizontal'];
const byName = new Map(es.defaults.categories.map((name, i) => [plain(name), DEFAULTS[i]!]));

/** El ícono que se muestra: el guardado, o el de ejemplo por nombre; `null` si va la inicial. */
export function categoryIcon({ name, icon }: { name: string; icon?: string | null }): IconName | null {
  const saved = NAMES.find((known) => known === icon);
  return saved ?? byName.get(plain(name)) ?? null;
}
