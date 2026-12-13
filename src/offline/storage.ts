// La cola en el celular: una lista por persona, así quien entra después no ve ni envía la de otra.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseStored, type OutboxItem } from '@/offline/outbox';

const key = (userId: string) => `hogarly-outbox:${userId}`;

export async function loadOutbox(userId: string): Promise<OutboxItem[]> {
  const raw = await AsyncStorage.getItem(key(userId));
  if (raw === null) return [];
  try {
    return parseStored(JSON.parse(raw));
  } catch {
    return []; // formato roto: no se puede leer ni reparar
  }
}

export const saveOutbox = (userId: string, items: OutboxItem[]) => AsyncStorage.setItem(key(userId), JSON.stringify(items));

export const clearOutbox = (userId: string) => AsyncStorage.removeItem(key(userId));
