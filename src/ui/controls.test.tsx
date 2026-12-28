import { fireEvent, render, screen } from '@testing-library/react-native';
import { act } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import { es } from '@/i18n/es';
import { pull, pullControl } from '@/test/pull';
import { renderScreen } from '@/test/renderScreen';
import { Button, Circle, Field, LinkButton, Row, Screen } from '@/ui/controls';
import { Hero, HeroLink } from '@/ui/Hero';
import { palettes } from '@/ui/theme';
import { useScheme } from '@/ui/useScheme';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/ui/useScheme', () => ({ useScheme: jest.fn(() => 'light') }));
// Cada barra de estado montada deja su marca: así se ve cuál manda.
jest.mock('expo-status-bar', () => {
  const { View } = require('react-native');
  return { StatusBar: ({ style }: { style: string }) => <View testID={`barra-${style}`} /> };
});

beforeEach(() => {
  jest.mocked(useScheme).mockReturnValue('light');
});

const styleOf = (element: { props: { style?: unknown } }) => StyleSheet.flatten(element.props.style as never) as Record<string, unknown>;

test('la flecha vuelve a la pantalla anterior', async () => {
  await renderScreen(() => <Screen back title="X" />);
  await fireEvent.press(screen.getByLabelText(es.nav.back));
  expect(screen).toHavePathname('/');
});

test('sin back no hay flecha', async () => {
  await renderScreen(() => <Screen title="X" />);
  expect(screen.queryByLabelText(es.nav.back)).toBeNull();
});

test('en oscuro las pantallas usan la paleta oscura', async () => {
  jest.mocked(useScheme).mockReturnValue('dark');
  await renderScreen(() => <Screen title="X" />);
  expect(styleOf(screen.getByRole('header', { name: 'X' })).color).toBe(palettes.dark.text);
});

test('el bloque de arriba aclara la barra de estado solo mientras se mira', async () => {
  await renderScreen(() => <Screen hero={<Hero title="Casa" caption="25 nov" />} />, { otra: () => <Screen title="Otra" /> });
  expect(screen.getByText('25 nov')).toBeTruthy();
  expect(screen.getByTestId('barra-light')).toBeTruthy();
  await act(async () => router.push('/otra' as never));
  expect(screen.queryByTestId('barra-light', { includeHiddenElements: true })).toBeNull();
});

test('las filas, los botones y los campos crecen con la letra', async () => {
  await renderScreen(() => (
    <Screen>
      <Row label="Fila" onPress={() => {}} />
      <Button label="Botón" onPress={() => {}} />
      <Field label="Campo" value="" onChangeText={() => {}} />
    </Screen>
  ));
  for (const element of [screen.getByRole('button', { name: 'Fila' }), screen.getByRole('button', { name: 'Botón' }), screen.getByLabelText('Campo')]) {
    expect(styleOf(element).minHeight).toBeGreaterThanOrEqual(48);
    expect(styleOf(element).height).toBeUndefined();
  }
});

test.each(['light', 'dark'] as const)('una acción secundaria se ve como botón, no como texto suelto (%s)', async (mode) => {
  jest.mocked(useScheme).mockReturnValue(mode);
  await renderScreen(() => <Screen><LinkButton label="Borrar gasto" onPress={() => {}} /></Screen>);
  expect(styleOf(screen.getByRole('button', { name: 'Borrar gasto' }))).toMatchObject({
    backgroundColor: palettes[mode].soft, borderRadius: 14, minHeight: 48, alignItems: 'center',
  });
});

test('la acción sobre el bloque de color también es un botón', async () => {
  await renderScreen(() => <Screen hero={<Hero title="Casa"><HeroLink label="Poner tope" onPress={() => {}} /></Hero>} />);
  expect(styleOf(screen.getByRole('button', { name: 'Poner tope' }))).toMatchObject({ backgroundColor: palettes.light.onHero, borderRadius: 14 });
});

test('con "refresh", arrastrar hacia abajo lo llama y el indicador lo muestra', async () => {
  const onRefresh = jest.fn();
  await renderScreen(() => <Screen tab title="X" refresh={{ refreshing: true, onRefresh }} />);
  expect(pullControl()?.props.refreshing).toBe(true);
  await pull();
  expect(onRefresh).toHaveBeenCalledTimes(1);
});

test('un formulario no se actualiza arrastrando', async () => {
  await renderScreen(() => <Screen back title="X" />);
  expect(pullControl()).toBeUndefined();
});

describe('Circle con tinte', () => {
  it("sin tinte usa el fondo suave; con tinte, el del grupo (claro y oscuro)", async () => {
    const { rerender } = await render(<Circle>{null}</Circle>);
    expect(styleOf(screen.getByTestId('circulo')).backgroundColor).toBe(palettes.light.soft);
    await rerender(<Circle tint="servicios">{null}</Circle>);
    expect(styleOf(screen.getByTestId('circulo')).backgroundColor).toBe(palettes.light.tints.servicios);
    jest.mocked(useScheme).mockReturnValue('dark');
    await rerender(<Circle tint="servicios">{null}</Circle>);
    expect(styleOf(screen.getByTestId('circulo')).backgroundColor).toBe(palettes.dark.tints.servicios);
  });
});
