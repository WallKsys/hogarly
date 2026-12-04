import { currencyExponent } from '@/domain/currencies';
import type { DateRule } from '@/domain/dateRule';
import { toWeight, type SplitBasis } from '@/domain/split';
import { es } from '@/i18n/es';
import { splitMessage } from '@/i18n/format';
import type { Input } from '@/domain/api';

export type Draft = {
  /** Lo genera la app al empezar: un reintento manda el mismo y recibe el mismo hogar. */
  id: string;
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

export function toInput(d: Draft): Input<'createHousehold'> {
  const exponent = currencyExponent(d.currencyCode);
  if (exponent === undefined) throw new Error(`Moneda no admitida: ${d.currencyCode}`);
  return {
    id: d.id,
    name: d.name.trim(),
    currencyCode: d.currencyCode,
    currencyExponent: exponent,
    timeZone: d.timeZone,
    periodRule: d.periodRule,
    defaultVisibility: d.visibility,
    splitBasis: d.basis,
    displayName: d.displayName.trim(),
    myWeight: toWeight(d.basis, d.myValue),
    unconnected: d.unconnected.map((m) => ({ displayName: m.displayName.trim(), splitWeight: toWeight(d.basis, m.value) })),
    categories: [...es.defaults.categories],
    cashName: es.defaults.cashMethodName,
  };
}
