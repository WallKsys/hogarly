import { useState } from 'react';
import { addDays, parseDate, type LocalDate } from '@/domain/dateRule';
import type { HouseholdInfo } from '@/features/expenses/api';
import { es } from '@/i18n/es';
import { Chips, Field, Help } from '@/ui/controls';

type Choice = 'today' | 'yesterday' | 'other';
const DATES = [
  { value: 'today', label: es.expenses.today },
  { value: 'yesterday', label: es.expenses.yesterday },
  { value: 'other', label: es.expenses.otherDate },
] as const;

/** La fecha de un gasto: hoy, ayer u otra escrita a mano (nunca futura). */
export function useDateChoice(info: HouseholdInfo) {
  const [choice, setChoice] = useState<Choice>('today');
  const [text, setText] = useState('');
  const date: LocalDate | null = choice === 'today' ? info.today : choice === 'yesterday' ? addDays(info.today, -1) : parseDate(text);
  const error = choice !== 'other' || text === '' ? undefined
    : date === null ? es.expenses.invalidDate : date > info.today ? es.expenses.futureDate : undefined;
  const ok = date !== null && date <= info.today;
  return { choice, setChoice, text, setText, date, error, ok, startsOn: info.period.startsOn };
}

export function DateFields({ state }: { state: ReturnType<typeof useDateChoice> }) {
  const { choice, setChoice, text, setText, date, error, ok, startsOn } = state;
  return (
    <>
      <Chips<Choice> label={es.expenses.date} options={DATES} value={choice} onChange={setChoice} />
      {choice === 'other' && <Field label={es.expenses.dateText} value={text} onChangeText={setText} error={error} />}
      {ok && date !== null && date < startsOn && <Help>{es.expenses.pastPeriod}</Help>}
    </>
  );
}
