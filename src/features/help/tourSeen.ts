import AsyncStorage from '@react-native-async-storage/async-storage';

/** Si esta persona ya vio la guía en este celular: sin migración, y vale sin señal. */
const key = (userId: string) => `hogarly-tour:${userId}`;

export async function wasTourSeen(userId: string): Promise<boolean> {
  // Si no se puede leer, mejor no mostrarla que mostrarla cada vez.
  return AsyncStorage.getItem(key(userId)).then((value) => value !== null, () => true);
}

export async function markTourSeen(userId: string): Promise<void> {
  await AsyncStorage.setItem(key(userId), '1').catch(() => {});
}
