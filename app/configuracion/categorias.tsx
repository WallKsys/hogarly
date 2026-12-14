import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { AddCategory, categoryError } from '@/features/household/AddCategory';
import { categoriesKey, fetchCategories, saveCategory, type Category } from '@/features/household/categories';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { categoryIcon } from '@/ui/categoryIcons';
import { CategoryMark } from '@/ui/CategoryMark';
import { Button, Card, Circle, ErrorText, Field, Group, InfoRow, LinkButton, Row, Screen } from '@/ui/controls';
import { IconPicker } from '@/ui/IconPicker';
import type { IconName } from '@/ui/Icon';
import { QueryStatus } from '@/ui/QueryStatus';
import { useTheme } from '@/ui/theme';
import { useSave } from '@/ui/useSave';
import { ScreenHelp } from '@/features/help/ScreenHelp';

function EditCategory({ category, onClose }: { category: Category; onClose: () => void }) {
  const [name, setName] = useState(category.name);
  const [icon, setIcon] = useState<IconName | null>(null);
  const save = useSave(saveCategory, onClose);
  return (
    <Card>
      <Field label={es.categories.name} value={name} onChangeText={setName} maxLength={40} error={categoryError(save.error)} />
      <IconPicker value={icon ?? categoryIcon({ name, icon: category.icon })} onChange={setIcon} />
      <Button label={es.settings.save} disabled={save.isPending || !name.trim()} onPress={() => save.mutate({ id: category.id, name, ...(icon && { icon }) })} />
      <LinkButton label={es.categories.archive} disabled={save.isPending} onPress={() => save.mutate({ id: category.id, archive: true })} />
      <LinkButton label={es.settings.cancel} onPress={onClose} />
    </Card>
  );
}

export default function CategoriesScreen() {
  const { userId } = useSession();
  const { query, isAdmin } = useMembers();
  const { colors } = useTheme();
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const [editing, setEditing] = useState<string | null>(null);
  if (!query.data || !categories.data) {
    return <Screen back title={es.categories.title} action={<ScreenHelp id="categorias" />}><QueryStatus query={query.data ? categories : query} /></Screen>;
  }
  const mark = (category: Category) => <Circle><CategoryMark category={category} color={colors.accent} /></Circle>;
  return (
    <Screen back title={es.categories.title} action={<ScreenHelp id="categorias" />}>
      {categories.data.length > 0 && (
        <Group>
          {categories.data.map((category) =>
            !isAdmin ? <InfoRow key={category.id} label={category.name} leading={mark(category)} />
              : editing === category.id ? <EditCategory key={category.id} category={category} onClose={() => setEditing(null)} />
              : <Row key={category.id} label={category.name} leading={mark(category)} onPress={() => setEditing(category.id)} />,
          )}
        </Group>
      )}
      {isAdmin && <Card><AddCategory /></Card>}
    </Screen>
  );
}
