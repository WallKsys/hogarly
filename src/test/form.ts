import { fireEvent, screen } from '@testing-library/react-native';

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Abre la hoja de una fila, que se nombra "rótulo: valor". */
export const openRow = async (label: string) =>
  fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${literal(label)}:`) }));

/** Abre la fila y elige una opción de su hoja. */
export const pick = async (row: string, option: string | RegExp) => {
  await openRow(row);
  await fireEvent.press(await screen.findByRole('radio', { name: option }));
};
