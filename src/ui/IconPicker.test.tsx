import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';
import { Screen } from '@/ui/controls';
import { IconPicker } from '@/ui/IconPicker';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const styleOf = (node: unknown) => StyleSheet.flatten((node as { props: { style: never } }).props.style) as Record<string, unknown>;

test('muestra los 11 grupos con su título y los 120 íconos', async () => {
  await renderScreen(() => <Screen><IconPicker value={null} onChange={() => {}} /></Screen>);
  for (const title of Object.values(es.categories.iconGroups)) expect(screen.getByRole('header', { name: title })).toBeTruthy();
  expect(screen.getAllByRole('radio')).toHaveLength(120);
});

test('seis por fila, de borde a borde', async () => {
  await renderScreen(() => <Screen><IconPicker value={null} onChange={() => {}} /></Screen>);
  const slot = screen.getByRole('radio', { name: 'Frutas' }).parent!;
  expect(styleOf(slot)).toMatchObject({ width: `${100 / 6}%` });
});

test('se elige uno y queda marcado', async () => {
  const onChange = jest.fn();
  await renderScreen(() => <Screen><IconPicker value="mascotas" onChange={onChange} /></Screen>);
  expect(screen.getByRole('radio', { name: 'Mascotas' })).toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: 'Auto' }));
  expect(onChange).toHaveBeenCalledWith('auto');
});

test('sin valor no hay nada marcado', async () => {
  await renderScreen(() => <Screen><IconPicker value={null} onChange={() => {}} /></Screen>);
  expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0);
});

test('con letra grande siguen estando los 120', async () => {
  const spy = jest.spyOn(require('react-native/Libraries/Utilities/useWindowDimensions'), 'default')
    .mockReturnValue({ width: 360, height: 780, scale: 3, fontScale: 1.5 });
  await renderScreen(() => <Screen><IconPicker value={null} onChange={() => {}} /></Screen>);
  expect(screen.getAllByRole('radio')).toHaveLength(120);
  spy.mockRestore();
});
