import { Text } from 'react-native';
import { categoryIcon } from '@/ui/categoryIcons';
import { Icon } from '@/ui/Icon';

/** El dibujo de una categoría: su ícono, o la inicial. */
export function CategoryMark({ category, color, size = 24 }: { category: { name: string; icon?: string | null }; color: string; size?: number }) {
  const icon = categoryIcon(category);
  return icon
    ? <Icon name={icon} size={size} color={color} />
    : <Text style={{ color, fontSize: size * 0.8, fontWeight: '700', minWidth: size, textAlign: 'center' }}>{category.name.trim().charAt(0).toUpperCase()}</Text>;
}
