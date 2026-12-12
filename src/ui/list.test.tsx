import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';
import { Circle, Empty, Group, InfoRow, Initial, Row, Screen } from '@/ui/controls';
import { Hero } from '@/ui/Hero';
import { PeriodSwitcher } from '@/ui/PeriodSwitcher';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const styleOf = (element: unknown) => StyleSheet.flatten((element as { props: { style: never } }).props.style) as Record<string, unknown>;

test('una fila con importe muestra etiqueta, detalle e importe, y baja de renglón con letra grande', async () => {
  await renderScreen(() => <Screen><Row label="Heladera" detail="cuota 2/3" amount="ARS 33,33" leading={<Initial name="ana" />} onPress={() => {}} /></Screen>);
  expect(screen.getByText('Heladera')).toBeTruthy();
  expect(screen.getByText('cuota 2/3')).toBeTruthy();
  expect(screen.getByText('ARS 33,33')).toBeTruthy();
  expect(screen.getByText('A')).toBeTruthy();
  const style = styleOf(screen.getByRole('button', { name: 'Heladera' }));
  expect(style.flexWrap).toBe('wrap');
  expect(style.height).toBeUndefined();
});

test('dentro de un grupo las filas no dibujan su propia tarjeta', async () => {
  await renderScreen(() => (
    <Screen>
      <Row label="Suelta" onPress={() => {}} />
      <Group title="Del hogar">
        <Row label="Miembros" leading={<Circle><Text>x</Text></Circle>} onPress={() => {}} />
        <InfoRow label="Versión" />
      </Group>
    </Screen>
  ));
  expect(screen.getByRole('header', { name: 'Del hogar' })).toBeTruthy();
  expect(styleOf(screen.getByRole('button', { name: 'Suelta' })).borderRadius).toBe(18);
  expect(styleOf(screen.getByRole('button', { name: 'Miembros' })).borderRadius).toBeUndefined();
});

test('el vacío se lee', async () => {
  await renderScreen(() => <Screen><Empty>No hay nada.</Empty></Screen>);
  expect(screen.getByText('No hay nada.')).toBeTruthy();
});

test('sin período anterior la flecha queda apagada', async () => {
  const onNext = jest.fn();
  await renderScreen(() => <Screen><PeriodSwitcher label="dic" onNext={onNext} /></Screen>);
  expect(screen.getByRole('button', { name: es.expenses.previousPeriod })).toBeDisabled();
  await fireEvent.press(screen.getByRole('button', { name: es.expenses.nextPeriod }));
  expect(onNext).toHaveBeenCalled();
});

test('el bloque muestra el número y permite volver', async () => {
  await renderScreen(() => <Screen back hero={<Hero back title="Te deben" figure="ARS 10,00" />} />);
  expect(screen.getByText('ARS 10,00')).toBeTruthy();
  expect(screen.getByRole('button', { name: es.nav.back })).toBeTruthy();
});
