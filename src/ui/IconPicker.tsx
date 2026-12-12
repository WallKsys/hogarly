import { Pressable, View } from 'react-native';
import { es } from '@/i18n/es';
import { Label } from '@/ui/controls';
import { CATEGORY_ICONS } from '@/ui/categoryIcons';
import { Icon, type IconName } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

export function IconPicker({ value, onChange }: { value: IconName | null; onChange: (value: IconName) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Label>{es.categories.icon}</Label>
      <View accessibilityRole="radiogroup" accessibilityLabel={es.categories.icon} style={styles.grid}>
        {CATEGORY_ICONS.map(({ name, label }) => {
          const selected = name === value;
          return (
            <View key={name} style={styles.slot}>
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: selected }}
                onPress={() => onChange(name)}
                style={[styles.cell, selected && styles.selected]}
              >
                <Icon name={name} size={24} color={selected ? colors.onAccent : colors.text} />
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  field: { gap: 6 },
  // Seis por fila: los 24 entran en filas completas. El margen negativo lleva la fila de borde a borde.
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -4 },
  slot: { width: `${100 / 6}%`, padding: 4 },
  cell: { height: 48, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: c.accent, borderColor: c.accent },
}));
