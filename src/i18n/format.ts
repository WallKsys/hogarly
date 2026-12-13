import { currencyExponent } from '@/domain/currencies';
import type { LocalDate } from '@/domain/dateRule';
import { formatAmount } from '@/domain/purchase';
import { checkSplit, formatPercent, type SplitBasis } from '@/domain/split';
import { es } from '@/i18n/es';

export function formatDate(date: LocalDate): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${es.months[(month ?? 1) - 1]} ${year}`;
}

/** Sin el año: "24 dic". */
export function formatDayMonth(date: LocalDate): string {
  const [, month, day] = date.split('-').map(Number);
  return `${day} ${es.months[(month ?? 1) - 1]}`;
}

/** `null` si el reparto cierra. */
export function splitMessage(basis: SplitBasis, values: number[]): string | null {
  const result = checkSplit(basis, values);
  if (result.ok) return null;
  if (basis === 'equal') return es.split.nobody;
  const percent = formatPercent(Math.abs(result.remaining));
  return result.remaining > 0 ? es.split.missing(percent) : es.split.extra(percent);
}

/** "ARS 1.250,50", con los decimales de esa moneda. */
export function formatMoney(minor: number, currencyCode: string): string {
  return `${currencyCode} ${formatAmount(minor, currencyExponent(currencyCode) ?? 2)}`;
}
