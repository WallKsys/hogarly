import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { addDays, todayIn, type LocalDate } from '@/domain/dateRule';
import type { HouseholdInfo } from '@/features/expenses/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { fromDate, toDate } from '@/ui/calendarDate';
import { ChoiceList, Help } from '@/ui/controls';
import { SheetRow } from '@/ui/Sheet';

type Choice = 'today' | 'yesterday' | 'other';
const DATES = [
  { value: 'today', label: es.expenses.today },
  { value: 'yesterday', label: es.expenses.yesterday },
  { value: 'other', label: es.expenses.otherDate },
] as const;

/** Hoy en la zona del hogar. Sin señal la lectura guardada puede ser de ayer: gana la más nueva entre ella y el reloj del celular. */
export function localToday(info: HouseholdInfo, now: Date): LocalDate {
  if (!info.timeZone) return info.today;
  const device = todayIn(info.timeZone, now);
  return device > info.today ? device : info.today;
}

/** La fecha de un gasto: hoy, ayer u otra del calendario (nunca futura). */
export function useDateChoice(info: HouseholdInfo, now: Date = new Date(), initial?: LocalDate) {
  const today = localToday(info, now);
  // "Hoy" y "Ayer" se siguen moviendo con el día; una fecha elegida queda fija.
  const [picked, setPicked] = useState<'today' | 'yesterday' | LocalDate>(
    initial === undefined || initial === today ? 'today' : initial === addDays(today, -1) ? 'yesterday' : initial,
  );
  const date: LocalDate = picked === 'today' ? today : picked === 'yesterday' ? addDays(today, -1) : picked;
  const ok = date <= today;
  return {
    date,
    ok,
    error: ok ? undefined : es.expenses.futureDate,
    today,
    startsOn: info.period.startsOn,
    setChoice: (choice: 'today' | 'yesterday') => setPicked(choice),
    pick: (day: LocalDate) => setPicked(day),
  };
}

/** Si la fecha cae en un período anterior, que se sepa antes de guardar. */
export function PeriodNote({ state: { date, ok, startsOn } }: { state: ReturnType<typeof useDateChoice> }) {
  return ok && date < startsOn ? <Help>{es.expenses.pastPeriod}</Help> : null;
}

/** `periodNote`: avisar si la fecha cae en un período anterior (vale para gastos, no para pagos). */
export function DateFields({ state, periodNote = true }: { state: ReturnType<typeof useDateChoice>; periodNote?: boolean }) {
  const { date, today, error, setChoice, pick } = state;
  const [calendar, setCalendar] = useState(false);
  const chosen: Choice = date === today ? 'today' : date === addDays(today, -1) ? 'yesterday' : 'other';
  const shown = chosen === 'today' ? es.expenses.today : chosen === 'yesterday' ? es.expenses.yesterday : formatDate(date);
  return (
    <>
      <SheetRow label={es.expenses.date} value={shown} error={error}>
        {(close) => (
          <ChoiceList<Choice>
            label={es.expenses.date}
            options={DATES}
            value={chosen}
            onChange={(choice) => {
              close();
              if (choice === 'other') setCalendar(true);
              else setChoice(choice);
            }}
          />
        )}
      </SheetRow>
      {calendar && (
        <DateTimePicker
          mode="date"
          value={toDate(date)}
          maximumDate={toDate(today)}
          onValueChange={(_, day) => { setCalendar(false); pick(fromDate(day)); }}
          onDismiss={() => setCalendar(false)}
        />
      )}
      {periodNote && <PeriodNote state={state} />}
    </>
  );
}
