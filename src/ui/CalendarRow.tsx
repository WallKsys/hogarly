import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import type { LocalDate } from '@/domain/dateRule';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { fromDate, toDate } from '@/ui/calendarDate';
import { ErrorText, Row } from '@/ui/controls';

/** Una fecha exacta: la fila la muestra y abre el calendario del celular. Puede ser futura. */
export function CalendarRow({ label, value, onChange, minimum, error }: {
  label: string;
  value: LocalDate | null;
  onChange: (date: LocalDate) => void;
  minimum?: LocalDate;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = value === null ? es.expenses.choose : formatDate(value);
  const start = value ?? minimum;
  return (
    <>
      <Row label={label} detail={shown} name={`${label}: ${shown}`} onPress={() => setOpen(true)} />
      {open && (
        <DateTimePicker
          mode="date"
          value={start === undefined ? new Date() : toDate(start)}
          {...(minimum !== undefined && { minimumDate: toDate(minimum) })}
          onValueChange={(_, day) => { setOpen(false); onChange(fromDate(day)); }}
          onDismiss={() => setOpen(false)}
        />
      )}
      <ErrorText>{error}</ErrorText>
    </>
  );
}
