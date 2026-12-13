import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';
import { Appearance } from 'react-native';
import Configuracion from '../../app/configuracion';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchMembers } from '@/features/members/api';
import { es } from '@/i18n/es';
import { clearOutbox } from '@/offline/storage';
import { clearCache } from '@/offline/persist';
import { renderScreen } from '@/test/renderScreen';
import { chooseTheme, loadTheme } from '@/ui/themeChoice';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/api', () => ({ signOut: jest.fn() }));
jest.mock('@/features/outbox/OutboxProvider', () => ({ ...jest.requireActual('@/features/outbox/OutboxProvider'), useOutbox: () => ({ waiting: 0, rejected: 0, wipe: async () => {} }) }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));

const apply = jest.spyOn(Appearance, 'setColorScheme');
const stored = () => AsyncStorage.getItem('hogarly-theme');

beforeEach(() => {
  jest.useFakeTimers();
  apply.mockReset();
  apply.mockImplementation(() => {});
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal', splitVersion: 1,
    members: [{ id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'member', guardianId: null, weight: 1 }],
  });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-02', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
});

test('sin nada guardado sigue al celular', async () => {
  await expect(loadTheme()).resolves.toBe('system');
  expect(apply).toHaveBeenLastCalledWith('unspecified');
});

test('lo elegido pisa al del celular', async () => {
  await AsyncStorage.setItem('hogarly-theme', 'dark');
  await expect(loadTheme()).resolves.toBe('dark');
  expect(apply).toHaveBeenLastCalledWith('dark');
});

test('un valor que no se conoce, o una lectura que falla, es "Como el celular"', async () => {
  await AsyncStorage.setItem('hogarly-theme', 'violeta');
  await expect(loadTheme()).resolves.toBe('system');
  jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disco'));
  await expect(loadTheme()).resolves.toBe('system');
  expect(apply).toHaveBeenLastCalledWith('unspecified');
});

test('cerrar sesión no la borra', async () => {
  await chooseTheme('dark');
  await clearCache();
  await clearOutbox('u1');
  await expect(stored()).resolves.toBe('dark');
});

test('en Tu cuenta se elige y se aplica al tocar, sin Guardar, y queda marcada', async () => {
  const view = await renderScreen(Configuracion);
  void view;
  const radio = (name: string) => screen.findByRole('radio', { name });
  expect(await radio(es.theme.system)).toBeChecked();
  await fireEvent.press(await radio(es.theme.light));
  expect(apply).toHaveBeenLastCalledWith('light');
  await expect(stored()).resolves.toBe('light');
  expect(screen.getByRole('radio', { name: es.theme.light })).toBeChecked();
  expect(screen.queryByRole('button', { name: es.settings.save })).toBeNull();
});

test('al volver a abrir sigue marcada', async () => {
  await AsyncStorage.setItem('hogarly-theme', 'dark');
  await renderScreen(Configuracion);
  expect(await screen.findByRole('radio', { name: es.theme.dark, checked: true })).toBeTruthy();
});
