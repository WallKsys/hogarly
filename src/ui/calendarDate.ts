import type { LocalDate } from '@/domain/dateRule';

const two = (value: number) => String(value).padStart(2, '0');

/**
 * El calendario del sistema trabaja con `Date` en la hora del celular. Al mediodía y leyendo con los mismos
 * métodos locales, el día no se corre en ninguna zona.
 */
export function toDate(local: LocalDate): Date {
  const [year, month, day] = local.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, day, 12);
}

export const fromDate = (date: Date): LocalDate => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
