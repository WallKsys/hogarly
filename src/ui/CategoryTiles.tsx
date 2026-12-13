import { useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { es } from '@/i18n/es';
import { CategoryMark } from '@/ui/CategoryMark';
import { ChoiceList, Field, Help, Label } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { plain } from '@/ui/plain';
import { Sheet } from '@/ui/Sheet';
import { makeStyles, useTheme } from '@/ui/theme';

type Tile = ComponentProps<typeof CategoryMark>['category'] & { id: string };

/** La grilla de categorías, solo el dibujo: qué va en ella y quién puede crear lo decide `features/household/CategoryGrid`. */
export function CategoryTiles({ shown, all, more, value, onChange, createForm }: {
  /** Las que entran en la grilla. */
  shown: Tile[];
  /** Todas, para la lista con buscador. */
  all: Tile[];
  more: boolean;
  value: string | null;
  onChange: (id: string) => void;
  /** El alta de una categoría; sin ella no aparece "Nueva". */
  createForm?: (onAdded: (id: string) => void) => ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const found = all.filter((c) => plain(c.name).includes(plain(search)));
  const slot = fontScale > 1.3 ? styles.third : styles.quarter;
  const close = () => { setOpen(false); setSearch(''); };

  return (
    <View style={styles.field}>
      <View style={styles.header}>
        <Label>{es.expenses.category}</Label>
        {createForm && (
          <Pressable accessibilityRole="button" accessibilityLabel={es.categories.new} onPress={() => setCreating(true)} style={styles.create}>
            <Icon name="plus" size={20} color={colors.accent} />
            <Text style={styles.createText}>{es.categories.new}</Text>
          </Pressable>
        )}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={es.expenses.category} style={styles.grid}>
        {shown.map((category) => {
          const selected = category.id === value;
          return (
            <View key={category.id} style={slot}>
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={category.name}
                accessibilityState={{ checked: selected }}
                onPress={() => onChange(category.id)}
                style={[styles.cell, selected && styles.selected]}
              >
                <CategoryMark category={category} color={selected ? colors.onAccent : colors.accent} />
                <Text style={[styles.name, selected && styles.selectedName]}>{category.name}</Text>
              </Pressable>
            </View>
          );
        })}
        {more && (
          <View style={slot}>
            <Pressable accessibilityRole="button" accessibilityLabel={es.categories.all} onPress={() => setOpen(true)} style={styles.cell}>
              <Icon name="dots-grid" size={24} color={colors.muted} />
              <Text style={styles.name}>{es.categories.all}</Text>
            </Pressable>
          </View>
        )}
      </View>
      <Sheet tall title={es.expenses.category} visible={open} onClose={close}>
        <Field label={es.categories.search} value={search} onChangeText={setSearch} maxLength={40} />
        <ChoiceList
          label={es.categories.all}
          options={found.map((c) => ({ value: c.id, label: c.name }))}
          value={value}
          onChange={(id) => { onChange(id); close(); }}
        />
        {found.length === 0 && <Help>{es.categories.noMatch}</Help>}
      </Sheet>
      <Sheet tall title={es.categories.newName} visible={creating} onClose={() => setCreating(false)}>
        {createForm?.((id) => { onChange(id); setCreating(false); })}
      </Sheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  field: { gap: 6 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12 },
  // El margen negativo compensa el relleno de cada casilla: la fila llega de borde a borde.
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -3 },
  cell: { flex: 1, minHeight: 68, paddingHorizontal: 4, paddingVertical: 8, gap: 4, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  quarter: { width: '25%', padding: 3 },
  third: { width: '33.33%', padding: 3 },
  selected: { backgroundColor: c.accent, borderColor: c.accent },
  create: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.soft },
  createText: { fontSize: 14, fontWeight: '600', color: c.accent },
  name: { fontSize: 13, color: c.text, textAlign: 'center' },
  selectedName: { color: c.onAccent },
}));
