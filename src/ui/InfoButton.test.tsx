import { fireEvent, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';
import { Chips, Field, Group, Label, Row, Screen, SectionTitle } from '@/ui/controls';
import { InfoButton } from '@/ui/InfoButton';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const styleOf = (element: unknown) => StyleSheet.flatten((element as { props: { style: never } }).props.style) as Record<string, unknown>;
const info = (title: string) => <InfoButton title={title} text="Explicación." />;

test('el texto aparece recién al tocar la i, con su título, y la hoja se cierra', async () => {
  await renderScreen(() => <Screen><InfoButton title="Qué cuenta" text={['Uno.', 'Dos.']} /></Screen>);
  expect(screen.queryByText('Uno.')).toBeNull();
  const button = screen.getByRole('button', { name: es.info.about('Qué cuenta') });
  expect(styleOf(button)).toMatchObject({ minHeight: 48, minWidth: 48 });
  await fireEvent.press(button);
  expect(screen.getByRole('header', { name: 'Qué cuenta' })).toBeTruthy();
  expect(screen.getByText('Uno.')).toBeTruthy();
  expect(screen.getByText('Dos.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: es.nav.close }));
  expect(screen.queryByText('Uno.')).toBeNull();
});

test('una pantalla sin título muestra la flecha y la i', async () => {
  await renderScreen(() => <Screen back action={info('Tema')} />);
  expect(screen.getByLabelText(es.nav.back)).toBeTruthy();
  expect(screen.getByRole('button', { name: es.info.about('Tema') })).toBeTruthy();
});

test('la i va en la línea de su rótulo, que puede achicarse, y no cambia el nombre del campo', async () => {
  await renderScreen(() => (
    <Screen>
      <Field label="Campo" value="" onChangeText={() => {}} info={info('campo')} />
      <Chips label="Pastillas" options={[{ value: 'a', label: 'A' }]} value="a" onChange={() => {}} info={info('pastillas')} />
      <Label info={info('rotulo')}>Rótulo</Label>
      <SectionTitle info={info('seccion')}>Sección</SectionTitle>
      <Group title="Grupo" info={info('grupo')}><Row label="Fila" onPress={() => {}} /></Group>
    </Screen>
  ));
  const rows = screen.getAllByTestId('rotulo');
  const pairs = [['Campo', 'campo'], ['Pastillas', 'pastillas'], ['Rótulo', 'rotulo'], ['Sección', 'seccion'], ['Grupo', 'grupo']];
  expect(rows).toHaveLength(pairs.length);
  pairs.forEach(([label, title], i) => {
    const row = within(rows[i]!);
    expect(styleOf(row.getByText(label!)).flexShrink).toBe(1);
    expect(row.getByRole('button', { name: es.info.about(title!) })).toBeTruthy();
    expect(styleOf(rows[i]).flexDirection).toBe('row');
  });
  expect(screen.getByLabelText('Campo')).toBeTruthy();
});

test('sin i, el rótulo queda como antes', async () => {
  await renderScreen(() => <Screen><Label>Rótulo</Label></Screen>);
  expect(screen.queryByTestId('rotulo')).toBeNull();
});
