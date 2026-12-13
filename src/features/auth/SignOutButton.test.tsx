import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { signOut } from '@/features/auth/api';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { unregisterPushToken } from '@/features/notifications/push';
import { es } from '@/i18n/es';
import { useOutbox } from '@/features/outbox/OutboxProvider';

jest.mock('@/features/auth/api', () => ({ signOut: jest.fn() }));
jest.mock('@/features/notifications/push', () => ({ unregisterPushToken: jest.fn() }));
jest.mock('@/features/outbox/OutboxProvider', () => ({ useOutbox: jest.fn() }));

const wipe = jest.fn();
const withPending = (waiting: number, rejected = 0) =>
  jest.mocked(useOutbox).mockReturnValue({ items: [], waiting, rejected, wipe } as unknown as ReturnType<typeof useOutbox>);
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(signOut).mockResolvedValue();
  jest.mocked(unregisterPushToken).mockResolvedValue();
  wipe.mockResolvedValue(undefined);
});

test('sin pendientes cierra de una y borra lo guardado en el celular', async () => {
  withPending(0);
  await render(<SignOutButton />);
  await press(es.home.signOut);
  await waitFor(() => expect(wipe).toHaveBeenCalledTimes(1));
  expect(unregisterPushToken).toHaveBeenCalledTimes(1);
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(jest.mocked(unregisterPushToken).mock.invocationCallOrder[0]).toBeLessThan(
    jest.mocked(signOut).mock.invocationCallOrder[0]!,
  );
  expect(screen.queryByText(/sin enviar/)).toBeNull();
});

test('con pendientes pregunta con el número, y "Volver" no cierra ni borra', async () => {
  withPending(1, 1);
  await render(<SignOutButton />);
  await press(es.home.signOut);
  expect(await screen.findByText(es.outbox.signOutAsk(2))).toBeTruthy();
  expect(signOut).not.toHaveBeenCalled();
  await press(es.outbox.signOutBack);
  expect(screen.queryByText(es.outbox.signOutAsk(2))).toBeNull();
  expect(signOut).not.toHaveBeenCalled();
  expect(wipe).not.toHaveBeenCalled();
});

test('confirmar cierra la sesión y después borra', async () => {
  withPending(2);
  await render(<SignOutButton />);
  await press(es.home.signOut);
  await press(es.outbox.signOutYes);
  await waitFor(() => expect(wipe).toHaveBeenCalledTimes(1));
  expect(jest.mocked(signOut).mock.invocationCallOrder[0]).toBeLessThan(wipe.mock.invocationCallOrder[0]!);
});

test('si cerrar la sesión falla no se borra nada y se avisa', async () => {
  withPending(2);
  jest.mocked(signOut).mockRejectedValue(new Error('sin red'));
  await render(<SignOutButton />);
  await press(es.home.signOut);
  await press(es.outbox.signOutYes);
  expect(await screen.findByText(es.home.signOutFailed)).toBeTruthy();
  expect(wipe).not.toHaveBeenCalled();
});
