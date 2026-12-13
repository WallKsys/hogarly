import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { es } from '@/i18n/es';
import { openRow } from '@/test/form';
import { renderScreen } from '@/test/renderScreen';
import { AmountField, Button, ChoiceList, Group, Screen, Segmented } from '@/ui/controls';
import { palettes } from '@/ui/theme';
import { Sheet, SheetRow } from '@/ui/Sheet';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const styleOf = (element: { props: { style?: unknown } }) => StyleSheet.flatten(element.props.style as never) as Record<string, unknown>;
const OPTIONS = [{ value: 'a', label: 'Una' }, { value: 'b', label: 'Otra' }] as const;
const Row = ({ error }: { error?: string }) => (
  <Screen>
    <SheetRow label="Pagó" value="Ana" error={error}>
      {(close) => <Button label="Elegir a Beto" onPress={close} />}
    </SheetRow>
  </Screen>
);

test('la fila muestra su valor y abre la hoja', async () => {
  await renderScreen(() => <Row />);
  expect(screen.getByRole('button', { name: 'Pagó: Ana' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Elegir a Beto' })).toBeNull();
  await openRow('Pagó');
  expect(screen.getByRole('button', { name: 'Elegir a Beto' })).toBeTruthy();
});

test('la hoja se cierra con Cerrar y desde adentro', async () => {
  await renderScreen(() => <Row />);
  await openRow('Pagó');
  await fireEvent.press(screen.getByRole('button', { name: es.nav.close }));
  expect(screen.queryByRole('button', { name: 'Elegir a Beto' })).toBeNull();
  await openRow('Pagó');
  await fireEvent.press(screen.getByRole('button', { name: 'Elegir a Beto' }));
  expect(screen.queryByRole('button', { name: 'Elegir a Beto' })).toBeNull();
});

test('el botón atrás del celular cierra la hoja', async () => {
  const onClose = jest.fn();
  await renderScreen(() => <Sheet title="T" visible onClose={onClose}><Button label="x" onPress={() => {}} /></Sheet>);
  await fireEvent(screen.getByTestId('hoja'), 'requestClose');
  expect(onClose).toHaveBeenCalled();
});

test('el error de la fila se lee sin abrirla', async () => {
  await renderScreen(() => <Row error="Elegí una persona." />);
  expect(screen.getByRole('alert')).toHaveTextContent('Elegí una persona.');
});

test('el valor de una fila baja de renglón con letra grande', async () => {
  await renderScreen(() => <Row />);
  const style = styleOf(screen.getByRole('button', { name: 'Pagó: Ana' }));
  expect(style.flexWrap).toBe('wrap');
  expect(style.height).toBeUndefined();
});

test('el selector partido y la lista marcan una sola', async () => {
  const onChange = jest.fn();
  await renderScreen(() => (
    <Screen>
      <Segmented label="Qué" options={OPTIONS} value="a" onChange={onChange} />
      <ChoiceList label="Cuál" options={[{ value: 'c', label: 'Ce' }, { value: 'd', label: 'De' }]} value="d" onChange={onChange} />
    </Screen>
  ));
  expect(screen.getByRole('radio', { name: 'Una' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Otra' })).not.toBeChecked();
  expect(screen.getByRole('radio', { name: 'De' })).toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: 'Otra' }));
  expect(onChange).toHaveBeenCalledWith('b');
});

test('el monto grande usa cifras de ancho fijo y muestra la moneda', async () => {
  await renderScreen(() => <Screen><AmountField label="Monto" value="10" onChangeText={() => {}} currency="ARS" /></Screen>);
  const style = styleOf(screen.getByLabelText('Monto'));
  expect(style.fontSize).toBe(48);
  expect(style.fontVariant).toEqual(['tabular-nums']);
  expect(screen.getByText('ARS')).toBeTruthy();
});

test('el pie queda fuera de lo que se desplaza', async () => {
  await renderScreen(() => <Screen back title="X" footer={<Button label="Guardar" onPress={() => {}} />}><Button label="Adentro" onPress={() => {}} /></Screen>);
  const scrolled = (name: string) => {
    let node: ReturnType<typeof screen.getByRole> | null = screen.getByRole('button', { name });
    while (node && node.type !== 'RCTScrollView') node = node.parent;
    return node !== null;
  };
  expect(scrolled('Adentro')).toBe(true);
  expect(scrolled('Guardar')).toBe(false);
});

test('una hoja con campos se abre alta, para que el teclado no los tape', async () => {
  await renderScreen(() => <Sheet title="T" visible tall onClose={() => {}}><Button label="x" onPress={() => {}} /></Sheet>);
  expect(styleOf(screen.getByTestId('hoja-contenido')).height).toBe('85%');
});

test('el monto grande no crece con la letra del celular, para que se lea entero', async () => {
  await renderScreen(() => <Screen><AmountField label="Monto" value="" onChangeText={() => {}} currency="ARS" /></Screen>);
  expect(screen.getByLabelText('Monto').props.maxFontSizeMultiplier).toBe(1);
});

test('el monto de Cargar va al centro, sin caja, en el color de la app, y sin rótulo a la vista', async () => {
  await renderScreen(() => <Screen><AmountField big label="Monto" value="10" onChangeText={() => {}} currency="ARS" /></Screen>);
  const input = screen.getByLabelText('Monto');
  expect(styleOf(input)).toMatchObject({ textAlign: 'center', fontSize: 48, fontVariant: ['tabular-nums'] });
  expect([palettes.light.accent, palettes.dark.accent]).toContain(styleOf(input).color);
  expect(styleOf(screen.getByTestId('monto-grande')).borderWidth).toBeUndefined();
  expect(screen.queryByText('Monto')).toBeNull();
  expect(screen.getByText('ARS')).toBeTruthy();
});

describe('el monto de Cargar, según el ancho del celular', () => {
  const at = async (width: number, value: string) => {
    const spy = jest.spyOn(require('react-native/Libraries/Utilities/useWindowDimensions'), 'default')
      .mockReturnValue({ width, height: 800, scale: 3, fontScale: 1 });
    await renderScreen(() => <Screen><AmountField big label="Monto" value={value} onChangeText={() => {}} currency="ARS" onPressCurrency={() => {}} /></Screen>);
    const size = styleOf(screen.getByLabelText('Monto')).fontSize;
    spy.mockRestore();
    return size;
  };

  test('queda al centro: del otro lado hay un hueco del mismo ancho que la moneda', async () => {
    expect(await at(434, '10')).toBe(48);
    const side = styleOf(screen.getByTestId('monto-moneda')).width;
    expect(side).toBeGreaterThan(0);
    expect(styleOf(screen.getByTestId('monto-hueco')).width).toBe(side);
  });

  test.each([[434, '123456789,50', 30], [360, '1234567', 34]])('en %i, %s se achica y sigue al centro', async (width, value, size) => {
    expect(await at(width, value)).toBe(size);
    expect(screen.getByTestId('monto-hueco')).toBeTruthy();
  });

  test.each([[434, '1234567890123'], [360, '123456789,50']])('en %i, %s ya no entra al centro y usa el hueco', async (width, value) => {
    expect(await at(width, value)).toBeLessThanOrEqual(28);
    expect(screen.queryByTestId('monto-hueco')).toBeNull();
  });
});

test('en una tarjeta agrupada la fila no dibuja la suya, y lo que abre su hoja sí', async () => {
  await renderScreen(() => (
    <Screen>
      <Group>
        <SheetRow label="Pagó" value="Ana">
          {() => <SheetRow label="Adentro" value="x">{() => null}</SheetRow>}
        </SheetRow>
      </Group>
    </Screen>
  ));
  const outer = screen.getByRole('button', { name: 'Pagó: Ana' });
  expect(styleOf(outer).backgroundColor).toBeUndefined();
  expect(styleOf(outer).borderRadius).toBeUndefined();
  await fireEvent.press(outer);
  expect(styleOf(screen.getByRole('button', { name: 'Adentro: x' })).borderRadius).toBe(18);
});

test('sin caja, la moneda sigue siendo un botón y no un texto suelto', async () => {
  await renderScreen(() => <Screen><AmountField big label="Monto" value="10" onChangeText={() => {}} currency="ARS" onPressCurrency={() => {}} /></Screen>);
  const style = styleOf(screen.getByRole('button', { name: `${es.currency.label}: ARS` }));
  expect(style).toMatchObject({ minHeight: 48, borderRadius: 14 });
  expect([palettes.light.soft, palettes.dark.soft]).toContain(style.backgroundColor);
});
