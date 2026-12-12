import { fireEvent, screen } from '@testing-library/react-native';
import type { LocalDate } from '@/domain/dateRule';
import { es } from '@/i18n/es';
import { toDate } from '@/ui/calendarDate';

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Abre la hoja de una fila, que se nombra "rótulo: valor". */
export const openRow = async (label: string) =>
  fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${literal(label)}:`) }));

/** Abre la fila y elige una opción de su hoja. */
export const pick = async (row: string, option: string | RegExp) => {
  await openRow(row);
  await fireEvent.press(await screen.findByRole('radio', { name: option }));
};

/** Abre el calendario desde la fila Fecha y elige un día. */
export const pickDay = async (day: LocalDate) => {
  await pick(es.expenses.date, es.expenses.otherDate);
  await fireEvent(await screen.findByTestId('calendario'), 'valueChange', {}, toDate(day));
};

/** Abre una fila de fecha (`CalendarRow`) y elige un día. */
export const pickOn = async (label: string, day: LocalDate) => {
  await openRow(label);
  await fireEvent(await screen.findByTestId('calendario'), 'valueChange', {}, toDate(day));
};
