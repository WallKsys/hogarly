export type SplitBasis = 'equal' | 'percentage';

/** Centésimas de por ciento: 33,33 % = 3333. */
const WHOLE = 10_000;

/** Acepta coma o punto y hasta dos decimales. `null` si no es un porcentaje de 0 a 100. */
export function parsePercent(text: string): number | null {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const value = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return value <= WHOLE ? value : null;
}

/** `remaining` en centésimas: positivo falta repartir, negativo sobra. */
export function checkSplit(basis: SplitBasis, values: number[]): { ok: true } | { ok: false; remaining: number } {
  if (basis === 'equal') {
    return values.some((v) => v > 0) ? { ok: true } : { ok: false, remaining: 0 };
  }
  const remaining = WHOLE - values.reduce((sum, v) => sum + v, 0);
  return remaining === 0 ? { ok: true } : { ok: false, remaining };
}

/** 3333 → "33,33"; 1000 → "10". */
export function formatPercent(value: number): string {
  return String(value / 100).replace('.', ',');
}

/** De lo que se edita (centésimas en porcentajes) a lo que guarda la base, y al revés. */
export const toWeight = (basis: SplitBasis, value: number) => (basis === 'percentage' ? value / 100 : value);
export const fromWeight = (basis: SplitBasis, weight: number) => (basis === 'percentage' ? Math.round(weight * 100) : weight);

/** En partes iguales cada uno participa o no: 1 o 0. */
export const isEqualValues = (values: number[]) => values.every((v) => v === 0 || v === 1);
