import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

/** Claro u oscuro elegido en este celular. Vive acá y no en la cuenta: anda sin señal y sobrevive a cerrar sesión. */
export type ThemeChoice = 'system' | 'light' | 'dark';

const KEY = 'hogarly-theme';

/** Pisa el modo del celular; `useTheme` se entera solo. */
const apply = (choice: ThemeChoice) => Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);

export async function savedTheme(): Promise<ThemeChoice> {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

export async function loadTheme(): Promise<ThemeChoice> {
  const choice = await savedTheme();
  apply(choice);
  return choice;
}

export async function chooseTheme(choice: ThemeChoice): Promise<void> {
  apply(choice);
  // Si no se puede guardar, vale mientras la app siga abierta.
  await AsyncStorage.setItem(KEY, choice).catch(() => {});
}
