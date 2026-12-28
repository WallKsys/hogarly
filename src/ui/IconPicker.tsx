import { Image, Pressable, View } from 'react-native';
import { es } from '@/i18n/es';
import { CATEGORY_ICON_SET, ICON_GROUPS, type IconKey } from '@/ui/categoryIconSet';
import { Label, SectionTitle } from '@/ui/controls';
import { makeStyles, useTheme } from '@/ui/theme';

/** Elegir el ícono de una categoría entre los 120, en sus grupos. */
export function IconPicker({ value, onChange }: { value: IconKey | null; onChange: (value: IconKey) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Label>{es.categories.icon}</Label>
      <View accessibilityRole="radiogroup" accessibilityLabel={es.categories.icon} style={styles.groups}>
        {ICON_GROUPS.map((group) => (
          <View key={group} style={styles.group}>
            <SectionTitle>{es.categories.iconGroups[group]}</SectionTitle>
            <View style={styles.grid}>
              {CATEGORY_ICON_SET.filter((icon) => icon.group === group).map(({ key, label, source }) => {
                const selected = key === value;
                return (
                  <View key={key} style={styles.slot}>
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityLabel={label}
                      accessibilityState={{ checked: selected }}
                      onPress={() => onChange(key)}
                      style={[styles.cell, { backgroundColor: colors.tints[group] }, selected && styles.selected]}
                    >
                      <Image source={source} style={styles.image} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  field: { gap: 6 },
  groups: { gap: 10 },
  group: { gap: 4 },
  // Seis por fila. El margen negativo lleva la fila de borde a borde.
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -4 },
  slot: { width: `${100 / 6}%`, padding: 4 },
  cell: { height: 48, borderRadius: 14, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  selected: { borderColor: c.accent },
  image: { width: 30, height: 30 },
}));
