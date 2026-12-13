import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

export type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  return <MaterialCommunityIcons testID={`icono-${name}`} name={name} size={size} color={color} />;
}
