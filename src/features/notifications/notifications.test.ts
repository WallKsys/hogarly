import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { callApi } from '@/lib/api';
import { registerPushToken, unregisterPushToken } from './push';
import { notificationRoute } from './routes';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: 'test-project-id' } } } },
}));
jest.mock('@/lib/api', () => ({ callApi: jest.fn() }));

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  Platform.OS = 'android';
});

describe('notificationRoute', () => {
  test.each([
    [{ route: '/(tabs)' }, '/(tabs)'],
    [{ route: '/(tabs)/saldos' }, '/(tabs)/saldos'],
    [{ route: '/configuracion' }, null],
    [{ route: 'https://evil.example' }, null],
    [{}, null],
    [null, null],
  ])('para %j devuelve %s', (data, expected) => {
    expect(notificationRoute(data)).toBe(expected);
  });
});

describe('registerPushToken y unregisterPushToken', () => {
  test('pide permiso, crea canal Android, guarda el token en api y lo borra al salir', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ status: 'undetermined' } as never);
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ status: 'granted' } as never);
    jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValue({ data: 'ExponentPushToken[abc]' } as never);
    jest.mocked(callApi).mockResolvedValue(null);

    const result = await registerPushToken();

    expect(result).toEqual({ ok: true, token: 'ExponentPushToken[abc]' });
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith('default', {
      name: 'Avisos',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'test-project-id' });
    expect(callApi).toHaveBeenCalledWith('savePushToken', { token: 'ExponentPushToken[abc]', platform: 'android' });

    await unregisterPushToken();
    expect(callApi).toHaveBeenCalledWith('deletePushToken', { token: 'ExponentPushToken[abc]' });

    // Si se llama de nuevo, no hay token guardado y no hace otra llamada.
    jest.mocked(callApi).mockClear();
    await unregisterPushToken();
    expect(callApi).not.toHaveBeenCalled();
  });

  test('si el permiso fue denegado, no pide token ni llama a api', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ status: 'denied' } as never);
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ status: 'denied' } as never);

    const result = await registerPushToken();

    expect(result).toEqual({ ok: false, reason: 'denied' });
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(callApi).not.toHaveBeenCalled();
  });

  test('si getExpoPushTokenAsync falla (ej. emulador), devuelve error sin lanzar', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ status: 'granted' } as never);
    jest.mocked(Notifications.getExpoPushTokenAsync).mockRejectedValue(new Error('No FCM'));

    const result = await registerPushToken();

    expect(result).toEqual({ ok: false, reason: 'error' });
    expect(callApi).not.toHaveBeenCalled();
  });

  test('unregisterPushToken no falla si deletePushToken da error de red', async () => {
    await AsyncStorage.setItem('hogarly:push-token', 'ExponentPushToken[abc]');
    jest.mocked(callApi).mockRejectedValue(new Error('offline'));

    await expect(unregisterPushToken()).resolves.toBeUndefined();
    expect(callApi).toHaveBeenCalledWith('deletePushToken', { token: 'ExponentPushToken[abc]' });
  });
});
