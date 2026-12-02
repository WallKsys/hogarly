import { fireEvent, screen } from '@testing-library/react-native';
import Perfil from '../../../app/configuracion/perfil';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchMyProfile, setMyProfile } from '@/features/members/api';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({
  ...jest.requireActual('@/features/members/api'),
  fetchMyProfile: jest.fn(),
  setMyProfile: jest.fn(),
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchMyProfile).mockResolvedValue({ displayName: 'Ana', visibility: 'open', notifications: true });
});

const save = async () => fireEvent.press(await screen.findByRole('button', { name: es.settings.save }));

test('guardar llama a set_my_profile con lo escrito', async () => {
  jest.mocked(setMyProfile).mockResolvedValue();
  await renderScreen(Perfil);
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.displayName), ' Anita ');
  await fireEvent.press(screen.getByRole('radio', { name: es.onboarding.visibilityPrivate }));
  await save();
  expect(jest.mocked(setMyProfile).mock.calls[0]?.[0]).toEqual({ displayName: ' Anita ', visibility: 'private', notifications: true });
});

test('un error deja lo escrito y avisa', async () => {
  jest.mocked(setMyProfile).mockRejectedValue(new Error('Network request failed'));
  await renderScreen(Perfil);
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.displayName), 'Anita');
  await save();
  expect(await screen.findByText(es.settings.failed)).toBeTruthy();
  expect(screen.getByLabelText(es.onboarding.displayName).props.value).toBe('Anita');
});

test('un nombre vacío no se manda', async () => {
  await renderScreen(Perfil);
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.displayName), '   ');
  expect(screen.getByRole('button', { name: es.settings.save })).toBeDisabled();
});

test('si no se puede leer el perfil, se puede reintentar', async () => {
  jest.mocked(fetchMyProfile).mockRejectedValue(new Error('Network request failed'));
  await renderScreen(Perfil);
  expect(await screen.findByRole('button', { name: es.offline.retry })).toBeTruthy();
});
