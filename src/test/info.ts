import { fireEvent, screen } from '@testing-library/react-native';
import { es } from '@/i18n/es';

/** El texto no está a la vista; tocar la i de ese título lo muestra. Deja la hoja cerrada. */
export async function readBehindInfo(title: string, text: string) {
  const button = await screen.findByRole('button', { name: es.info.about(title) });
  expect(screen.queryByText(text)).toBeNull();
  await fireEvent.press(button);
  expect(screen.getByText(text)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: es.nav.close }));
}

/** Abre el ? de la pantalla y comprueba que ahí se lee ese texto. Deja la hoja cerrada. */
export async function readInScreenHelp(text: string) {
  await fireEvent.press(await screen.findByRole('button', { name: es.info.screen }));
  expect(screen.getByText(text, { exact: false })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: es.nav.close }));
}
