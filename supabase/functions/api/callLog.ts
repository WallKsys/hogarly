import type { ErrorKey } from '@/domain/errors.ts';

/** Lo que queda en el registro por cada llamada. Nunca lleva datos de la llamada. */
export const callLine = (op: string, ms: number, result: 'ok' | ErrorKey): string =>
  JSON.stringify({ op, ms: Math.round(ms), result });
