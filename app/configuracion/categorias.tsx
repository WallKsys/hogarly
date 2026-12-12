import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { categoriesKey, fetchCategories, saveCategory, type Category } from '@/features/household/categories';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { ApiError, errorText } from '@/lib/api';
import { categoryIcon } from '@/ui/categoryIcons';
import { CategoryMark } from '@/ui/CategoryMark';
import { Button, ErrorText, Field, InfoRow, LinkButton, Row, Screen } from '@/ui/controls';
import { IconPicker } from '@/ui/IconPicker';
import type { IconName } from '@/ui/Icon';
import { QueryStatus } from '@/ui/QueryStatus';
import { useTheme } from '@/ui/theme';
import { useSave } from '@/ui/useSave';

const saveError = (error: unknown) =>
  error instanceof ApiError && error.key === 'already_exists' ? es.categories.repeated : errorText(error);

function EditCategory({ category, onClose }: { category: Category; onClose: () => void }) {
  const [name, setName] = useState(category.name);
  const [icon, setIcon] = useState<IconName | null>(null);
  const save = useSave(saveCategory, onClose);
  return (
    <>
      <Field label={es.categories.name} value={name} onChangeText={setName} maxLength={40} error={saveError(save.error)} />
      <IconPicker value={icon ?? categoryIcon({ name, icon: category.icon })} onChange={setIcon} />
      <Button label={es.settings.save} disabled={save.isPending || !name.trim()} onPress={() => save.mutate({ id: category.id, name, ...(icon && { icon }) })} />
      <LinkButton label={es.categories.archive} disabled={save.isPending} onPress={() => save.mutate({ id: category.id, archive: true })} />
      <LinkButton label={es.settings.cancel} onPress={onClose} />
    </>
  );
}

function AddCategory() {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<IconName | null>(null);
  const save = useSave(saveCategory, () => { setName(''); setIcon(null); });
  return (
    <>
      <Field label={es.categories.newName} value={name} onChangeText={setName} maxLength={40} error={saveError(save.error)} />
      <IconPicker value={icon ?? categoryIcon({ name })} onChange={setIcon} />
      <Button label={es.categories.add} disabled={save.isPending || !name.trim()} onPress={() => save.mutate({ id: null, name, ...(icon && { icon }) })} />
    </>
  );
}

export default function CategoriesScreen() {
  const { userId } = useSession();
  const { query, isAdmin } = useMembers();
  const { colors } = useTheme();
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const [editing, setEditing] = useState<string | null>(null);
  if (!query.data || !categories.data) {
    return <Screen back title={es.categories.title}><QueryStatus query={query.data ? categories : query} /></Screen>;
  }
  return (
    <Screen back title={es.categories.title}>
      {categories.data.map((category) =>
        !isAdmin ? <InfoRow key={category.id} label={category.name} leading={<CategoryMark category={category} color={colors.accent} />} />
          : editing === category.id ? <EditCategory key={category.id} category={category} onClose={() => setEditing(null)} />
          : <Row key={category.id} label={category.name} leading={<CategoryMark category={category} color={colors.accent} />} onPress={() => setEditing(category.id)} />,
      )}
      {isAdmin && <AddCategory />}
    </Screen>
  );
}
