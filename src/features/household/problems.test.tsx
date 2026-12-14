// Las dos pantallas que no dependen de ninguna otra: una falla al dibujar y una dirección que no existe.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import NotFound from '../../../app/+not-found';
import { es } from '@/i18n/es';
import { resetReports, setErrorSender } from '@/lib/errorReport';
import { Crashed, guardScreen, guardScreenIn } from '@/ui/Crashed';

const layout = () => <Stack screenOptions={{ headerShown: false }} />;
const guarded = () => <Stack screenOptions={{ headerShown: false }} screenLayout={guardScreen} />;
const broken = () => { throw new Error('rota'); };

// React escribe en la consola todo lo que atrapa: acá es lo que se está probando.
beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

const send = jest.fn(async (_input: unknown) => null);
beforeEach(() => {
  send.mockClear();
  resetReports();
  setErrorSender(send);
});

test('una pantalla que rompe muestra la falla sin perder dónde estaba; si vuelve a fallar se puede ir a Inicio', async () => {
  await renderRouter({ _layout: guarded, index: () => null, rota: broken });
  await act(async () => router.push('/rota' as never));
  expect(screen.getByText(es.problem.crashTitle)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: es.offline.retry })));
  expect(screen.getByText(es.problem.crashTitle)).toBeTruthy();
  expect(screen).toHavePathname('/rota');
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ message: 'rota', screen: 'rota' }));
  await act(async () => fireEvent.press(screen.getByRole('button', { name: es.problem.home })));
  expect(screen).toHavePathname('/');
  expect(screen.queryByText(es.problem.crashTitle)).toBeNull();
});

test('si falla algo fuera de las pantallas, queda la red de la raíz', async () => {
  await renderRouter({ _layout: { default: broken, ErrorBoundary: Crashed }, index: () => null });
  expect(screen.getByText(es.problem.crashTitle)).toBeTruthy();
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ message: 'rota', screen: 'raiz' }));
});

test('en un navegador de adentro se informa con su carpeta: hay varias pantallas "index"', async () => {
  const settings = () => <Stack screenOptions={{ headerShown: false }} screenLayout={guardScreenIn('configuracion')} />;
  await renderRouter({ _layout: guarded, index: () => null, 'configuracion/_layout': settings, 'configuracion/index': broken });
  await act(async () => router.push('/configuracion' as never));
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ screen: 'configuracion/index' }));
});

test('los navegadores de la app protegen cada pantalla, y dicen de qué carpeta es', () => {
  const layouts = {
    'app/_layout.tsx': 'screenLayout={guardScreen}',
    'app/(tabs)/_layout.tsx': "screenLayout={guardScreenIn('(tabs)')}",
    'app/(onboarding)/_layout.tsx': "screenLayout={guardScreenIn('(onboarding)')}",
    'app/configuracion/_layout.tsx': "screenLayout={guardScreenIn('configuracion')}",
  };
  for (const [file, guard] of Object.entries(layouts)) expect(readFileSync(join(__dirname, '../../..', file), 'utf8')).toContain(guard);
});

test('una dirección desconocida ofrece ir a Inicio', async () => {
  await renderRouter({ _layout: layout, index: () => null, '+not-found': NotFound });
  await act(async () => router.push('/no-existe' as never));
  expect(screen.getByText(es.problem.notFound)).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: es.problem.home })));
  expect(screen).toHavePathname('/');
});
