import { View } from 'react-native';
import { categoryIcon } from '@/ui/categoryIcons';
import { CATEGORY_ICON_SET } from '@/ui/categoryIconSet';
import { CategoryMark } from '@/ui/CategoryMark';
import { makeStyles, useTheme } from '@/ui/theme';

/** El ícono de una categoría en su cuadrito: fondo del color de su grupo, o suave con la inicial si no tiene ícono. */
export function CategoryBadge({ category }: { category: { name: string; icon?: string | null } }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const icon = categoryIcon(category);
  const group = icon ? CATEGORY_ICON_SET.find((i) => i.key === icon)!.group : null;
  return (
    <View testID="circulo" style={[styles.badge, { backgroundColor: group ? colors.tints[group] : colors.soft }]}>
      <CategoryMark category={category} color={colors.text} size={28} />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  badge: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
}));
