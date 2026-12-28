import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';
import { Button, Card, Circle, Empty, Field, Group, InfoRow, Initial, Row, Screen } from '@/ui/controls';
import { Hero } from '@/ui/Hero';
import { PeriodSwitcher } from '@/ui/PeriodSwitcher';
import { SheetRow } from '@/ui/Sheet';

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
  expect(styleOf(screen.getByRole('button', { name: 'Suelta' })).borderRadius).toBe(20);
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

test('con letra normal el importe queda en el mismo renglón que el nombre', async () => {
  const spy = jest.spyOn(require('react-native/Libraries/Utilities/useWindowDimensions'), 'default')
    .mockReturnValue({ width: 360, height: 780, scale: 3, fontScale: 1 });
  await renderScreen(() => <Screen><Row label="Supermercado del barrio" amount="ARS 125.000,00" leading={<Initial name="s" />} onPress={() => {}} /></Screen>);
  expect(styleOf(screen.getByRole('button', { name: 'Supermercado del barrio' })).flexWrap).toBe('nowrap');
  expect(styleOf(screen.getByText('ARS 125.000,00')).flexShrink).toBe(0);
  spy.mockRestore();
});

test('una fila con importe y nota muestra la nota bajo el importe, y sin nota no hay texto de más', async () => {
  await renderScreen(() => (
    <Screen>
      <Row label="Con nota" amount="ARS 10,00" note="pagó Ana" onPress={() => {}} />
      <Row label="Sin nota" amount="ARS 20,00" onPress={() => {}} />
    </Screen>
  ));
  expect(screen.getByText('ARS 10,00')).toBeTruthy();
  expect(screen.getAllByText('pagó Ana')).toHaveLength(1);
  expect(screen.getByText('ARS 20,00')).toBeTruthy();
});

test('una nota larga se corta en un renglón y no le quita el lugar al nombre', async () => {
  await renderScreen(() => <Screen><Row label="Supermercado" amount="ARS 10,00" note="pagó Maria Guadalupe Fernandez de la Vega" onPress={() => {}} /></Screen>);
  const note = screen.getByText('pagó Maria Guadalupe Fernandez de la Vega');
  expect(note.props.numberOfLines).toBe(1);
  expect(styleOf(note).maxWidth).toBeDefined();
});

test('con letra grande el importe y la nota siguen en pantalla', async () => {
  const spy = jest.spyOn(require('react-native/Libraries/Utilities/useWindowDimensions'), 'default')
    .mockReturnValue({ width: 360, height: 780, scale: 3, fontScale: 1.5 });
  await renderScreen(() => <Screen><Row label="Supermercado del barrio" amount="ARS 125.000,00" note="pagó Ana" onPress={() => {}} /></Screen>);
  expect(screen.getByText('ARS 125.000,00')).toBeTruthy();
  expect(screen.getByText('pagó Ana')).toBeTruthy();
  spy.mockRestore();
});

test('sumar una fila arriba no borra lo que se estaba escribiendo en otra', async () => {
  function Editor() {
    const [value, setValue] = useState('');
    return <Field label="Nombre" value={value} onChangeText={setValue} />;
  }
  function List() {
    const [more, setMore] = useState(false);
    return (
      <Screen>
        <Group>
          {more && <InfoRow key="nueva" label="Nueva" />}
          <Editor key="editando" />
        </Group>
        <Button label="Sumar" onPress={() => setMore(true)} />
      </Screen>
    );
  }
  await renderScreen(List);
  await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Mascotas');
  await fireEvent.press(screen.getByRole('button', { name: 'Sumar' }));
  expect(screen.getByLabelText('Nombre').props.value).toBe('Mascotas');
});

test('dentro de una tarjeta, la fila que abre una hoja se ve como un campo', async () => {
  await renderScreen(() => <Screen><Card><SheetRow label="Fecha" value="Hoy">{() => null}</SheetRow></Card></Screen>);
  expect(styleOf(screen.getByRole('button', { name: 'Fecha: Hoy' })).borderWidth).toBe(1);
});

test('arriba de la barra de abajo no se suma otro margen', async () => {
  await renderScreen(() => <Screen tab title="Gastos" />);
  expect(screen.getByTestId('pantalla').props.edges).not.toHaveProperty('bottom', 'additive');
});

test('sin barra de abajo, la pantalla deja el margen de los botones del celular', async () => {
  await renderScreen(() => <Screen back title="Detalle" />);
  expect(screen.getByTestId('pantalla').props.edges).toHaveProperty('bottom', 'additive');
});

test('con bloque de color y sin barra de abajo, el contenido no se mete bajo los botones del celular', async () => {
  await renderScreen(() => <Screen back hero={<Hero back title="Jose te debe" />} />);
  expect(screen.getByTestId('margen-abajo')).toBeTruthy();
});

test('una pestaña con bloque de color no suma ese margen', async () => {
  await renderScreen(() => <Screen tab hero={<Hero title="Te deben" />} />);
  expect(screen.queryByTestId('margen-abajo')).toBeNull();
});
