import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';
import { Screen } from '@/ui/controls';
import { IconPicker } from '@/ui/IconPicker';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const styleOf = (node: unknown) => StyleSheet.flatten((node as { props: { style: never } }).props.style) as Record<string, unknown>;

test('seis por fila: los 24 entran en filas completas, de borde a borde', async () => {
  await renderScreen(() => <Screen><IconPicker value="paw" onChange={() => {}} /></Screen>);
  const slots = screen.getByLabelText(es.categories.icon).children;
  expect(slots).toHaveLength(24);
  expect(styleOf(slots[0])).toMatchObject({ width: `${100 / 6}%` });
});

test('se elige uno y queda marcado', async () => {
  const onChange = jest.fn();
  await renderScreen(() => <Screen><IconPicker value="paw" onChange={onChange} /></Screen>);
  expect(screen.getByRole('radio', { name: es.categories.icons.paw })).toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: es.categories.icons.car }));
  expect(onChange).toHaveBeenCalledWith('car');
});
