import { getCalendars, getLocales } from 'expo-localization';
import { createContext, use, useState, type ReactNode } from 'react';
import type { DateRule } from '@/domain/dateRule';
import type { SplitBasis } from '@/domain/split';
import type { Draft } from '@/features/household/onboarding';
import { newId } from '@/lib/newId';
import { defaultRule } from '@/ui/DateRulePicker';
import { rowValue, type SplitRow } from '@/ui/SplitEditor';

type Share = Pick<SplitRow, 'participates' | 'percentText'>;

/** Lo que se va escribiendo en los tres pasos. Los porcentajes quedan como texto hasta confirmar. */
export type OnboardingForm = {
  /** El id del hogar: el mismo en cada intento de crearlo. */
  id: string;
  name: string;
  displayName: string;
  currencyCode: string;
  visibility: Draft['visibility'];
  periodRule: DateRule;
  basis: SplitBasis;
  me: Share;
  others: (Share & { id: string; name: string })[];
};

export const deviceTimeZone = () =>
  getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

const initialForm = (): OnboardingForm => ({
  id: newId(),
  name: '',
  displayName: '',
  currencyCode: getLocales()[0]?.currencyCode ?? '',
  visibility: 'open',
  periodRule: defaultRule('day_of_month'),
  basis: 'equal',
  me: { participates: true, percentText: '100' },
  others: [],
});

export function toDraft(form: OnboardingForm): Draft {
  const { me, others, ...rest } = form;
  const shared = { ...rest, timeZone: deviceTimeZone() };
  // Una persona sola no tiene con quién repartir, aunque antes haya escrito porcentajes.
  if (others.length === 0) return { ...shared, basis: 'equal', myValue: 1, unconnected: [] };
  return {
    ...shared,
    myValue: rowValue(form.basis, me) ?? 0,
    unconnected: others.map((o) => ({ displayName: o.name, value: rowValue(form.basis, o) ?? 0 })),
  };
}

type Context = { form: OnboardingForm; update: (change: Partial<OnboardingForm>) => void };
const FormContext = createContext<Context | null>(null);

export function useOnboardingForm(): Context {
  const context = use(FormContext);
  if (!context) throw new Error('useOnboardingForm se usa dentro de OnboardingFormProvider');
  return context;
}

export function OnboardingFormProvider({ children }: { children: ReactNode }) {
  const [form, setForm] = useState(initialForm);
  const update = (change: Partial<OnboardingForm>) => setForm((current) => ({ ...current, ...change }));
  return <FormContext value={{ form, update }}>{children}</FormContext>;
}
