import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { AddCategory } from '@/features/household/AddCategory';
import type { Category } from '@/features/household/categories';
import { catchAllLast, gridCategories } from '@/features/household/categoryUsage';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { CategoryMark } from '@/ui/CategoryMark';
import { ChoiceList, Field, Help, Label } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { plain } from '@/ui/plain';
import { Sheet } from '@/ui/Sheet';
import { makeStyles, useTheme } from '@/ui/theme';

/** Las categorías en grilla. Con muchas, las más usadas y "Todas", que abre una lista con buscador. Quien administra crea desde "Nueva". */
export function CategoryGrid({ categories, usage, value, onChange }: {
  categories: Category[];
  usage: Record<string, number> | undefined;
  value: string | null;
  onChange: (id: string) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const { isAdmin } = useMembers();
  const { shown, more } = gridCategories(categories, usage, value);
  const found = catchAllLast(categories).filter((c) => plain(c.name).includes(plain(search)));
  const cellStyle = [styles.cell, fontScale > 1.3 ? styles.third : styles.quarter];
  const close = () => { setOpen(false); setSearch(''); };

  return (
    <View style={styles.field}>
      <Label>{es.expenses.category}</Label>
      <View accessibilityRole="radiogroup" accessibilityLabel={es.expenses.category} style={styles.grid}>
        {shown.map((category) => {
          const selected = category.id === value;
          return (
            <Pressable
              key={category.id}
              accessibilityRole="radio"
              accessibilityLabel={category.name}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(category.id)}
              style={[cellStyle, selected && styles.selected]}
            >
              <CategoryMark category={category} color={selected ? colors.onAccent : colors.accent} />
              <Text style={[styles.name, selected && styles.selectedName]}>{category.name}</Text>
            </Pressable>
          );
        })}
        {more && (
          <Pressable accessibilityRole="button" accessibilityLabel={es.categories.all} onPress={() => setOpen(true)} style={cellStyle}>
            <Icon name="dots-grid" size={24} color={colors.muted} />
            <Text style={styles.name}>{es.categories.all}</Text>
          </Pressable>
        )}
        {isAdmin && (
          <Pressable accessibilityRole="button" accessibilityLabel={es.categories.new} onPress={() => setCreating(true)} style={[cellStyle, styles.create]}>
            <Icon name="plus" size={24} color={colors.accent} />
            <Text style={styles.name}>{es.categories.new}</Text>
          </Pressable>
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
        <AddCategory label={es.categories.name} onAdded={(id) => { onChange(id); setCreating(false); }} />
      </Sheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  field: { gap: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { minHeight: 68, paddingHorizontal: 4, paddingVertical: 8, gap: 4, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  quarter: { width: '23%', flexGrow: 0 },
  third: { width: '31%', flexGrow: 0 },
  selected: { backgroundColor: c.accent, borderColor: c.accent },
  create: { borderStyle: 'dashed', borderColor: c.accent },
  name: { fontSize: 13, color: c.text, textAlign: 'center' },
  selectedName: { color: c.onAccent },
}));
