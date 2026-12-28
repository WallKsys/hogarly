import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Keyboard } from 'react-native';
import { useSession } from '@/features/auth/SessionProvider';
import { categoriesKey, saveCategory, type Category } from '@/features/household/categories';
import { es } from '@/i18n/es';
import { ApiError, errorText } from '@/lib/api';
import { categoryIcon } from '@/ui/categoryIcons';
import { Button, Field } from '@/ui/controls';
import { IconPicker } from '@/ui/IconPicker';
import type { IconKey } from '@/ui/categoryIconSet';
import { useSave } from '@/ui/useSave';

export const categoryError = (error: unknown) =>
  error instanceof ApiError && error.key === 'already_exists' ? es.categories.repeated : errorText(error);

/** Nombre, ícono y "Agregar categoría". Lo usan Configuración y la grilla de la carga. */
export function AddCategory({ label = es.categories.newName, onAdded }: { label?: string; onAdded?: (id: string) => void }) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<IconKey | null>(null);
  const queryClient = useQueryClient();
  const { userId } = useSession();
  const save = useSave(async () => {
    const id = await saveCategory({ id: null, name, ...(icon && { icon }) });
    // Ya está creada: entra en la lista aunque después no se la pueda releer.
    if (id) queryClient.setQueryData<Category[]>(categoriesKey(userId), (list) => list && [...list, { id, name: name.trim(), icon }]);
    return id;
  }, (id) => {
    setName('');
    setIcon(null);
    if (id) onAdded?.(id);
  });
  return (
    <>
      <Field label={label} value={name} onChangeText={setName} maxLength={40} error={categoryError(save.error)} />
      {/* El teclado se baja al elegir, para que se vea el botón. */}
      <IconPicker value={icon ?? categoryIcon({ name })} onChange={(value) => { Keyboard.dismiss(); setIcon(value); }} />
      <Button label={es.categories.add} disabled={save.isPending || !name.trim()} onPress={() => save.mutate(undefined)} />
    </>
  );
}
