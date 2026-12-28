import { es } from '@/i18n/es';
import { type IconKey, CATEGORY_ICON_SET } from '@/ui/categoryIconSet';
import { plain } from '@/ui/plain';

const KEYS = new Set<string>(CATEGORY_ICON_SET.map((i) => i.key));

/** Los nombres de los íconos de línea de antes: las categorías ya guardadas los traen, y se ven con su equivalente. */
export const LEGACY_ICONS: Record<string, IconKey> = {
  'food-apple': 'frutas', cart: 'supermercado', 'silverware-fork-knife': 'comidas', coffee: 'cafe', home: 'casa', sofa: 'muebles',
  'lightning-bolt': 'luz', water: 'agua', fire: 'gas', wifi: 'internet', bus: 'colectivo', car: 'auto', 'gas-station': 'nafta',
  'heart-pulse': 'medico', pill: 'farmacia', school: 'estudios', 'tshirt-crew': 'ropa', paw: 'mascotas', 'baby-carriage': 'bebe',
  gift: 'regalos', airplane: 'vuelos', 'glass-cocktail': 'salidas', dumbbell: 'deportes', shape: 'otros',
};

/** Los de las categorías de ejemplo, en el orden de `es.defaults.categories`. */
const DEFAULTS: IconKey[] = ['frutas', 'casa', 'luz', 'colectivo', 'medico', 'salidas', 'ropa', 'otros'];
const byName = new Map(es.defaults.categories.map((name, i) => [plain(name), DEFAULTS[i]!]));

/** La de "lo demás": la de ejemplo "Otros", o la que lleve su ícono. */
export function isCatchAll(category: { name: string; icon?: string | null }): boolean {
  return categoryIcon(category) === 'otros' || plain(category.name) === plain(es.defaults.categories.at(-1)!);
}

/** El ícono que se muestra: el guardado (nuevo o de los de antes), o el de ejemplo por nombre; `null` si va la inicial. */
export function categoryIcon({ name, icon }: { name: string; icon?: string | null }): IconKey | null {
  if (icon && KEYS.has(icon)) return icon as IconKey;
  return (icon ? LEGACY_ICONS[icon] : undefined) ?? byName.get(plain(name)) ?? null;
}
