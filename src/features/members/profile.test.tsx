import { fireEvent, screen } from '@testing-library/react-native';
import Perfil from '../../../app/configuracion/perfil';
import { signOut } from '@/features/auth/api';
import { deleteMyAccount } from '@/features/auth/deleteAccount';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchMyProfile } from '@/features/members/api';
import { es } from '@/i18n/es';
import { ApiError, callApi } from '@/lib/api';
import { getPushPermission, registerPushToken } from '@/features/notifications/push';
import { readBehindInfo } from '@/test/info';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/api', () => ({ signOut: jest.fn() }));
jest.mock('@/features/auth/deleteAccount', () => ({ deleteMyAccount: jest.fn() }));
jest.mock('@/offline/OutboxProvider', () => ({
  ...jest.requireActual('@/offline/OutboxProvider'),
  useOutbox: () => ({ waiting: 0, rejected: 0, wipe: jest.fn(async () => {}) }),
}));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({
  ...jest.requireActual('@/features/members/api'),
  fetchMyProfile: jest.fn(),
}));
jest.mock('@/features/notifications/push', () => ({
  getPushPermission: jest.fn(),
  registerPushToken: jest.fn(),
}));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchMyProfile).mockResolvedValue({ displayName: 'Ana', visibility: 'open', notifications: true });
  jest.mocked(getPushPermission).mockResolvedValue('granted');
  jest.mocked(registerPushToken).mockResolvedValue({ ok: true, token: 'ExponentPushToken[test]' });
});

const save = async () => fireEvent.press(await screen.findByRole('button', { name: es.settings.save }));

test('guardar manda solo lo que cambió, sin espacios de más', async () => {
  jest.mocked(callApi).mockResolvedValue(null);
  await renderScreen(Perfil);
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.displayName), ' Anita ');
  await fireEvent.press(screen.getByRole('radio', { name: es.onboarding.visibilityPrivate }));
  await save();
  expect(callApi).toHaveBeenCalledWith('setMyProfile', { displayName: 'Anita', visibility: 'private' });
});

test('apagar avisos manda notifications en false', async () => {
  jest.mocked(callApi).mockResolvedValue(null);
  await renderScreen(Perfil);
  await fireEvent.press(await screen.findByRole('radio', { name: es.settings.off }));
  await save();
  expect(callApi).toHaveBeenCalledWith('setMyProfile', { notifications: false });
  expect(registerPushToken).not.toHaveBeenCalled();
});

test('prender avisos registra el token al guardar', async () => {
  jest.mocked(fetchMyProfile).mockResolvedValue({ displayName: 'Ana', visibility: 'open', notifications: false });
  jest.mocked(callApi).mockResolvedValue(null);
  await renderScreen(Perfil);
  await fireEvent.press(await screen.findByRole('radio', { name: es.settings.on }));
  await save();
  expect(callApi).toHaveBeenCalledWith('setMyProfile', { notifications: true });
  expect(registerPushToken).toHaveBeenCalled();
});

test('si el permiso del celular está bloqueado y los avisos prendidos, muestra cómo abrir ajustes', async () => {
  jest.mocked(getPushPermission).mockResolvedValue('denied');
  await renderScreen(Perfil);
  expect(await screen.findByText(es.settings.notificationsDenied)).toBeTruthy();
  expect(screen.getByRole('button', { name: es.settings.openSettings })).toBeTruthy();
});

test('borrar cuenta pide escribir BORRAR y llama a deleteMyAccount + signOut', async () => {
  jest.mocked(deleteMyAccount).mockResolvedValue({ householdDeleted: false });
  jest.mocked(signOut).mockResolvedValue();
  await renderScreen(Perfil);
  await fireEvent.press(await screen.findByRole('button', { name: es.settings.deleteAccount }));
  const confirmBtn = screen.getByRole('button', { name: es.settings.deleteAccountConfirm });
  expect(confirmBtn).toBeDisabled();

  await fireEvent.changeText(screen.getByLabelText(es.settings.deleteAccountPrompt), 'borrar');
  expect(screen.getByRole('button', { name: es.settings.deleteAccountConfirm })).not.toBeDisabled();

  await fireEvent.press(screen.getByRole('button', { name: es.settings.deleteAccountConfirm }));
  expect(deleteMyAccount).toHaveBeenCalledTimes(1);
  expect(signOut).toHaveBeenCalledTimes(1);
});

test('sin cambios no hay nada que guardar', async () => {
  await renderScreen(Perfil);
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.displayName), 'Ana ');
  expect(screen.getByRole('button', { name: es.settings.save })).toBeDisabled();
});

test('un error deja lo escrito y muestra el texto de su clave', async () => {
  jest.mocked(callApi).mockRejectedValue(new ApiError('no_household'));
  await renderScreen(Perfil);
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.displayName), 'Anita');
  await save();
  expect(await screen.findByText(es.errors.no_household)).toBeTruthy();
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

test('a quién alcanza la privacidad está detrás de la i', async () => {
  await renderScreen(Perfil);
  await readBehindInfo(es.onboarding.visibility, es.settings.visibilityHelp);
});
