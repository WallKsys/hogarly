import { randomUUID } from 'expo-crypto';

/**
 * Un uuid v4 criptográfico para lo que crea la app: el id viaja con la operación y reenviarla no
 * duplica. Hermes no trae `crypto`: lo da expo-crypto.
 */
export function newId(): string {
  return randomUUID();
}
