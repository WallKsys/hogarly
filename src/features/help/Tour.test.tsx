import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';
import { Tour } from '@/features/help/Tour';
import { markTourSeen, wasTourSeen } from '@/features/help/tourSeen';
import { es } from '@/i18n/es';
import { cardsFor, tour } from '@/i18n/tour';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const ids = (who: { admin: boolean; settlement: boolean }) => cardsFor(who).map((c) => c.id);
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));

test('quien administra un hogar con saldos ve las diez, en orden', () => {
  expect(ids({ admin: true, settlement: true })).toEqual(['hogar', 'armar', 'medios', 'tarjetas', 'cargar', 'alcance', 'fijos', 'reintegros', 'saldos', 'antes']);
});

test('armar el hogar es de quien administra, y sin saldos no se habla de saldos', () => {
  expect(ids({ admin: false, settlement: true })).not.toContain('armar');
  expect(ids({ admin: true, settlement: false })).not.toContain('saldos');
});

test('cada tarjeta es corta', () => {
  for (const card of tour) {
    expect(card.paragraphs.length).toBeGreaterThanOrEqual(1);
    expect(card.paragraphs.join(' ').length).toBeLessThanOrEqual(320);
  }
});

test('Seguir avanza y la última dice Listo', async () => {
  const onClose = jest.fn();
  const cards = tour.slice(0, 2);
  await renderScreen(() => <Tour cards={cards} onClose={onClose} />);
  expect(screen.getByRole('header', { name: cards[0]!.title })).toBeTruthy();
  expect(screen.getByLabelText(es.tour.step(1, 2))).toBeTruthy();
  await press(es.tour.next);
  expect(screen.getByRole('header', { name: cards[1]!.title })).toBeTruthy();
  for (const paragraph of cards[1]!.paragraphs) expect(screen.getByText(paragraph)).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.tour.next })).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  await press(es.tour.done);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('la X la cierra, y no hay botón de saltar', async () => {
  const onClose = jest.fn();
  await renderScreen(() => <Tour cards={[...tour]} onClose={onClose} />);
  expect(screen.queryByRole('button', { name: 'Saltar' })).toBeNull();
  await press(es.nav.close);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('las flechas van sin texto, para que la guía no quede alta', async () => {
  await renderScreen(() => <Tour cards={[...tour]} onClose={() => {}} />);
  await press(es.tour.next);
  expect(screen.queryByText(es.tour.next)).toBeNull();
  expect(screen.queryByText(es.tour.back)).toBeNull();
  expect(screen.getByTestId('icono-chevron-left')).toBeTruthy();
  expect(screen.getByTestId('icono-chevron-right')).toBeTruthy();
});

test('queda vista recién al marcarla, y es por persona', async () => {
  await expect(wasTourSeen('u1')).resolves.toBe(false);
  await markTourSeen('u1');
  await expect(wasTourSeen('u1')).resolves.toBe(true);
  await expect(wasTourSeen('u2')).resolves.toBe(false);
});

test('si no se puede leer, se da por vista: mejor no mostrarla que mostrarla siempre', async () => {
  jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disco'));
  await expect(wasTourSeen('u1')).resolves.toBe(true);
});

const textOf = (id: string) => tour.find((c) => c.id === id)!.paragraphs.join(' ');

test('lo de las deudas va en la tarjeta de saldos, que sin saldos no sale', () => {
  expect(textOf('alcance')).not.toContain('debe');
  expect(textOf('saldos')).toContain('te lo debe');
});

test('confirmar un fijo no se ofrece a cualquiera', () => {
  expect(textOf('fijos')).toContain('quien lo cargó');
  expect(textOf('fijos')).toContain('quien administra');
});

test('se puede volver a la tarjeta anterior, y cada una se lee desde arriba', async () => {
  const cards = tour.slice(0, 3);
  await renderScreen(() => <Tour cards={cards} onClose={() => {}} />);
  expect(screen.queryByRole('button', { name: es.tour.back })).toBeNull();
  const first = screen.getByTestId('hoja-cuerpo');
  await press(es.tour.next);
  // Otra lista que se desplaza: no arrastra la posición de la anterior.
  expect(screen.getByTestId('hoja-cuerpo')).not.toBe(first);
  await press(es.tour.back);
  expect(screen.getByRole('header', { name: cards[0]!.title })).toBeTruthy();
});

test('dice dónde está Configuración', () => {
  expect(textOf('hogar')).toContain('engranaje');
});
