// Registro y baja del token de avisos push en el celular.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { callApi } from '@/lib/api';

const PUSH_TOKEN_KEY = 'hogarly:push-token';
let handlerConfigured = false;

export type PushPermission = 'granted' | 'denied' | 'undetermined';

export type RegisterResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'unsupported' | 'denied' | 'no_project' | 'error' };

export function configureNotificationHandler(): void {
  if (handlerConfigured) return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Avisos',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

export async function getPushPermission(): Promise<PushPermission> {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'undetermined';
  }
}

function expoProjectId(): string | undefined {
  const fromExtra = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  return fromExtra ?? Constants.easConfig?.projectId;
}

/**
 * Pide permiso (si corresponde), obtiene el token de Expo Push y lo guarda en la base mediante `api`.
 * Nunca lanza: ante permiso negado, emulador o sin señal devuelve `{ ok: false, reason }`.
 */
export async function registerPushToken(options: { requestPermission?: boolean } = {}): Promise<RegisterResult> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return { ok: false, reason: 'unsupported' };
  }
  try {
    await ensureAndroidChannel();
    const current = await Notifications.getPermissionsAsync();
    let status = current.status;
    if (status !== 'granted' && options.requestPermission !== false) {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status !== 'granted') return { ok: false, reason: 'denied' };

    const projectId = expoProjectId();
    if (!projectId) return { ok: false, reason: 'no_project' };

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!token) return { ok: false, reason: 'error' };

    await callApi('savePushToken', { token, platform: Platform.OS });
    await AsyncStorage.setItem(PUSH_TOKEN_KEY, token).catch(() => {});
    return { ok: true, token };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/**
 * Borra el token guardado en este celular antes de cerrar sesión (best-effort: nunca bloquea la salida).
 */
export async function unregisterPushToken(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
    if (!token) return;
    await callApi('deletePushToken', { token }).catch(() => {});
    await AsyncStorage.removeItem(PUSH_TOKEN_KEY).catch(() => {});
  } catch {
    // No bloquea el cierre de sesión.
  }
}
