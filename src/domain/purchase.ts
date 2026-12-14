// Monto y cuotas de una compra. Todo en la unidad mínima de la moneda, con enteros: los montos se
// leen del texto, sin pasar por números de punto flotante. Los imports llevan la extensión porque
// Deno también carga este archivo.

import { DomainError } from './errors.ts';

/** El monto que se carga: el total de la compra o lo que vale cada cuota. */
export type AmountInput = { kind: 'total' | 'perInstallment'; minor: number };

const THOUSANDS = /^\d{1,3}(\.\d{3})+$/;

/**
 * Lo que escribe una persona, en la unidad mínima. Acepta coma o punto decimal, hasta `exponent`
 * decimales, y miles con punto (si hay coma decimal, o si no hay y no cabe como decimal) o con
 * espacio. `null` si no es un monto positivo.
 */
export function parseAmount(text: string, exponent: number): number | null {
  const clean = text.trim().replace(/\s/g, '');
  let whole: string;
  let fraction: string;
  if (clean.includes(',')) {
    const parts = clean.split(',');
    if (parts.length !== 2) return null;
    [whole, fraction] = [parts[0]!, parts[1]!];
    if (whole.includes('.') && !THOUSANDS.test(whole)) return null;
    whole = whole.replaceAll('.', '');
  } else if (exponent !== 3 && THOUSANDS.test(clean)) {
    [whole, fraction] = [clean.replaceAll('.', ''), ''];
  } else {
    const parts = clean.split('.');
    if (parts.length > 2) return null;
    [whole, fraction] = [parts[0]!, parts[1] ?? ''];
    if (parts.length === 2 && fraction === '') return null;
  }
  if (!/^\d+$/.test(whole) || !/^\d*$/.test(fraction) || fraction.length > exponent) return null;
  if (clean.includes(',') && fraction === '') return null;
  const minor = Number(whole + fraction.padEnd(exponent, '0'));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/** 125050 → "1.250,50"; con exponente 0, sin decimales. */
export function formatAmount(minor: number, exponent: number): string {
  const digits = String(Math.abs(minor)).padStart(exponent + 1, '0');
  const whole = digits.slice(0, digits.length - exponent).replace(/\B(?=(\d{3})+$)/g, '.');
  const fraction = exponent === 0 ? '' : `,${digits.slice(-exponent)}`;
  return `${minor < 0 ? '-' : ''}${whole}${fraction}`;
}

/** Lo que vale cada cuota. Del total, la diferencia de centavos va a la última. */
export function installmentAmounts(amount: AmountInput, count: number): number[] {
  if (amount.kind === 'perInstallment') return Array.from({ length: count }, () => amount.minor);
  const base = Math.floor(amount.minor / count);
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? amount.minor - base * (count - 1) : base));
}

/** Un total repartido en cuotas deja al menos un centavo en cada una (la base no admite montos en cero). */
export function amountFits(amount: AmountInput, count: number): boolean {
  return amount.kind === 'perInstallment' || amount.minor >= count;
}

/** Las cuotas que se cargan, de la inicial a la última (se puede empezar por la mitad). */
export function installmentNumbers(count: number, first: number): number[] {
  return Array.from({ length: count - first + 1 }, (_, i) => first + i);
}

/** El período (por orden) de la cuota `number`, si la cuota `first` cae en `firstSeq`. */
export function installmentSeq(firstSeq: number, first: number, number: number): number {
  return firstSeq + (number - first);
}

/**
 * Quién pagó: el pagador del medio; si no tiene (efectivo), el elegido o quien carga. Elegir otro que el
 * del medio, o alguien que no está en el hogar, es `payer_invalid`.
 */
export function payerFor({ methodPayerId, chosenId, callerId, members }: {
  methodPayerId: string | null;
  chosenId: string | undefined;
  callerId: string;
  members: { id: string; active: boolean }[];
}): string {
  const payerId = methodPayerId ?? chosenId ?? callerId;
  const other = methodPayerId !== null && chosenId !== undefined && chosenId !== methodPayerId;
  if (other || !members.some((m) => m.id === payerId && m.active)) throw new DomainError('rule', { reason: 'payer_invalid' });
  return payerId;
}
