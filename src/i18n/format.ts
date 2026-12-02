import type { LocalDate } from '@/domain/dateRule';
import { checkSplit, formatPercent, type SplitBasis } from '@/domain/split';
import { es } from '@/i18n/es';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function formatDate(date: LocalDate): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

/** `null` si el reparto cierra. */
export function splitMessage(basis: SplitBasis, values: number[]): string | null {
  const result = checkSplit(basis, values);
  if (result.ok) return null;
  if (basis === 'equal') return es.split.nobody;
  const percent = formatPercent(Math.abs(result.remaining));
  return result.remaining > 0 ? es.split.missing(percent) : es.split.extra(percent);
}
