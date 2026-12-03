/**
 * Un uuid v4 para lo que crea la app: el id viaja con la operación y reenviarla no duplica.
 * Con `crypto` si el motor lo trae; si no (Hermes no lo trae), con Math.random: alcanza para que
 * no choquen, no es un secreto (un choque solo daría already_exists).
 */
export function newId(): string {
  const crypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (crypto?.randomUUID) return crypto.randomUUID();
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = '4';
  hex[16] = (8 + Math.floor(Math.random() * 4)).toString(16);
  const part = (from: number, to: number) => hex.slice(from, to).join('');
  return `${part(0, 8)}-${part(8, 12)}-${part(12, 16)}-${part(16, 20)}-${part(20, 32)}`;
}
