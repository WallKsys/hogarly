import { currencyExponent } from '@/domain/currencies';
import type { DateRule } from '@/domain/dateRule';
import type { SplitBasis } from '@/domain/split';
import { es } from '@/i18n/es';
import { splitMessage } from '@/i18n/format';
import type { Database } from '@/lib/database.types';

export type CreateHouseholdParams = Database['public']['Functions']['create_household']['Args'];

export type Draft = {
  name: string;
  currencyCode: string;
  timeZone: string;
  periodRule: DateRule;
  visibility: 'open' | 'private';
  displayName: string;
  basis: SplitBasis;
  /** Partes iguales: 1 participa, 0 no. Porcentajes: centésimas. */
  myValue: number;
  unconnected: { displayName: string; value: number }[];
};

export type DraftErrors = Partial<Record<'name' | 'displayName' | 'currency' | 'members' | 'split', string>>;

const fits = (text: string, max: number) => text.trim().length >= 1 && text.trim().length <= max;

export function draftErrors(d: Draft): DraftErrors {
  const errors: DraftErrors = {};
  if (!fits(d.name, 60)) errors.name = es.errors.name;
  if (!fits(d.displayName, 40)) errors.displayName = es.errors.displayName;
  if (currencyExponent(d.currencyCode) === undefined) errors.currency = es.errors.currency;

  const names = [d.displayName, ...d.unconnected.map((m) => m.displayName)].map((n) => n.trim().toLowerCase());
  const repeated = new Set(names).size !== names.length;
  if (repeated || d.unconnected.some((m) => !fits(m.displayName, 40))) errors.members = es.errors.members;

  const split = splitMessage(d.basis, [d.myValue, ...d.unconnected.map((m) => m.value)]);
  if (split) errors.split = split;
  return errors;
}

export function toRpcParams(d: Draft): CreateHouseholdParams {
  const exponent = currencyExponent(d.currencyCode);
  if (exponent === undefined) throw new Error(`Moneda no admitida: ${d.currencyCode}`);
  const weight = (value: number) => (d.basis === 'percentage' ? value / 100 : value);
  return {
    p_name: d.name.trim(),
    p_currency_code: d.currencyCode,
    p_currency_exponent: exponent,
    p_time_zone: d.timeZone,
    p_period_rule: d.periodRule,
    p_default_visibility: d.visibility,
    p_split_basis: d.basis,
    p_display_name: d.displayName.trim(),
    p_my_weight: weight(d.myValue),
    p_unconnected: d.unconnected.map((m) => ({ display_name: m.displayName.trim(), split_weight: weight(m.value) })),
    p_categories: [...es.defaults.categories],
    p_cash_name: es.defaults.cashMethodName,
  };
}
