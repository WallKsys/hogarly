import { fireEvent, render, screen } from '@testing-library/react-native';
import { currencyCodes } from '@/domain/currencies';
import { es } from '@/i18n/es';
import { AmountField } from '@/ui/controls';
import { CurrencySheet } from '@/ui/CurrencySheet';

const onChange = jest.fn();
const onClose = jest.fn();
beforeEach(() => jest.clearAllMocks());

const open = () => render(
  <CurrencySheet visible value="USD" preferred="ARS" used={['USD', 'ARS', 'BRL']} onChange={onChange} onClose={onClose} />,
);
const names = () => screen.getAllByRole('radio').map((r) => r.props.accessibilityLabel as string);
const search = (text: string) => fireEvent.changeText(screen.getByLabelText(es.currency.search), text);

test('primero la predeterminada, después las usadas, después el resto, sin repetir', async () => {
  await open();
  expect(names().slice(0, 4)).toEqual(['ARS · Peso argentino', 'BRL · Real brasileño', 'USD · Dólar estadounidense', 'AED · Dírham de los Emiratos']);
  expect(names()).toHaveLength(currencyCodes().length);
  expect(screen.getByRole('radio', { name: 'USD · Dólar estadounidense' })).toBeChecked();
});

test('se busca por código o por nombre, sin acentos ni mayúsculas', async () => {
  await open();
  await search('usd');
  expect(names()).toEqual(['USD · Dólar estadounidense']);
  await search('DOLAR ESTADO');
  expect(names()).toEqual(['USD · Dólar estadounidense']);
  await search('xyz');
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.getByText(es.currency.noMatch)).toBeTruthy();
});

test('elegir avisa cuál y cierra', async () => {
  await open();
  await fireEvent.press(screen.getByRole('radio', { name: 'BRL · Real brasileño' }));
  expect(onChange).toHaveBeenCalledWith('BRL');
  expect(onClose).toHaveBeenCalled();
});

test('el monto sin selector muestra el código sin botón; con él, es un botón', async () => {
  const field = (onPressCurrency?: () => void) => (
    <AmountField label="Monto" value="" onChangeText={() => {}} currency="ARS" {...(onPressCurrency && { onPressCurrency })} />
  );
  const view = await render(field());
  expect(screen.queryByRole('button')).toBeNull();
  await view.rerender(field(onChange));
  await fireEvent.press(screen.getByRole('button', { name: `${es.currency.label}: ARS` }));
  expect(onChange).toHaveBeenCalled();
});
