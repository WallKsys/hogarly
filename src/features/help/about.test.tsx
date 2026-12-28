import { fireEvent, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import Acerca from '../../../app/configuracion/acerca';
import { CONTACT_EMAIL, contactUrl } from '@/features/help/contact';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-constants', () => ({ ...jest.requireActual('expo-constants'), __esModule: true, default: { ...jest.requireActual('expo-constants').default, expoConfig: { version: '1.2.3' } } }));
jest.mock('expo-updates', () => ({ __esModule: true, createdAt: null, isEmbeddedLaunch: true }));

const version = es.settings.versionOnly('1.2.3');
const open = jest.spyOn(Linking, 'openURL');
const write = async () => fireEvent.press(await screen.findByRole('button', { name: es.about.write }));

beforeEach(() => { open.mockReset(); open.mockResolvedValue(); });

test('el mail va con destino, asunto y la versión en el cuerpo', () => {
  expect(CONTACT_EMAIL).toBe('sith.walter@gmail.com');
  expect(contactUrl(version)).toBe(
    `mailto:sith.walter@gmail.com?subject=${encodeURIComponent('[Contacto desde Hogarly]')}&body=${encodeURIComponent(`\n\n${version}`)}`,
  );
});

test('muestra qué es la app y su versión, y Escribinos abre el mail', async () => {
  await renderScreen(Acerca);
  expect(screen.getByText(es.appName)).toBeTruthy();
  expect(screen.getByText(es.signIn.tagline)).toBeTruthy();
  expect(screen.getByText(version)).toBeTruthy();
  expect(screen.getByText(es.about.ideas)).toBeTruthy();
  await write();
  expect(open).toHaveBeenCalledWith(contactUrl(version));
  expect(screen.queryByText(es.about.noMail(CONTACT_EMAIL))).toBeNull();
});

test('sin app de mail, muestra la dirección para copiarla', async () => {
  open.mockRejectedValue(new Error('No Activity found'));
  await renderScreen(Acerca);
  await write();
  const text = await screen.findByText(es.about.noMail(CONTACT_EMAIL));
  expect(text.props.selectable).toBe(true);
});

test('da el crédito de los íconos de categorías', async () => {
  await renderScreen(Acerca);
  expect(screen.getByText('Íconos de categorías: Noto Emoji, de Google (licencia Apache 2.0).')).toBeTruthy();
  expect(es.about.credits).toBe('Íconos de categorías: Noto Emoji, de Google (licencia Apache 2.0).');
});
