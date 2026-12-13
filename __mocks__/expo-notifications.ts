// Mock para Jest: evita depender del módulo nativo de expo-notifications en pruebas de pantalla.
export const AndroidImportance = {
  UNKNOWN: 0,
  UNSPECIFIED: 1,
  NONE: 2,
  MIN: 3,
  LOW: 4,
  DEFAULT: 5,
  HIGH: 6,
  MAX: 7,
};

export const setNotificationHandler = jest.fn();
export const setNotificationChannelAsync = jest.fn(async () => null);
export const getPermissionsAsync = jest.fn(async () => ({ status: 'undetermined', canAskAgain: true, granted: false }));
export const requestPermissionsAsync = jest.fn(async () => ({ status: 'denied', canAskAgain: false, granted: false }));
export const getExpoPushTokenAsync = jest.fn(async () => ({ data: 'ExponentPushToken[test-token]' }));
export const addNotificationResponseReceivedListener = jest.fn(() => ({ remove: jest.fn() }));
export const getLastNotificationResponseAsync = jest.fn(async () => null);
