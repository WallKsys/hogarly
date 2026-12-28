import { Image, Text } from 'react-native';
import { categoryIcon } from '@/ui/categoryIcons';
import { iconSource } from '@/ui/categoryIconSet';

/** El dibujo de una categoría: su imagen, o la inicial (con `color`) si no tiene. */
export function CategoryMark({ category, color, size = 24 }: { category: { name: string; icon?: string | null }; color: string; size?: number }) {
  const icon = categoryIcon(category);
  return icon
    ? <Image testID={`icono-${icon}`} source={iconSource(icon)} style={{ width: size, height: size }} />
    : <Text style={{ color, fontSize: size * 0.8, fontWeight: '700', minWidth: size, textAlign: 'center' }}>{category.name.trim().charAt(0).toUpperCase()}</Text>;
}
