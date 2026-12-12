// Los únicos colores de la app (diseño del rediseño). Siguen al modo del celular.
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import { useScheme } from '@/ui/useScheme';

export type Palette = {
  bg: string; card: string; text: string; muted: string; accent: string; onAccent: string; soft: string;
  hero: string; heroWarn: string; heroOver: string; onHero: string; positive: string; error: string; line: string;
};

export const palettes: { light: Palette; dark: Palette } = {
  light: {
    bg: '#f2f6f4', card: '#ffffff', text: '#14201b', muted: '#65726c', accent: '#1f6f54', onAccent: '#ffffff', soft: '#dfeee7',
    hero: '#1f5f4a', heroWarn: '#8a5a00', heroOver: '#9f2a20', onHero: '#ffffff', positive: '#1f7a4d', error: '#b3261e', line: '#c9d5cf',
  },
  dark: {
    bg: '#0f1412', card: '#1a221f', text: '#e8efeb', muted: '#93a29b', accent: '#5fcba2', onAccent: '#08231a', soft: '#1f382e',
    hero: '#174a39', heroWarn: '#6e4900', heroOver: '#7d241d', onHero: '#ffffff', positive: '#5fcba2', error: '#ff8a80', line: '#34423c',
  },
};

export function useTheme(): { colors: Palette; dark: boolean } {
  const dark = useScheme() === 'dark';
  return { colors: dark ? palettes.dark : palettes.light, dark };
}

type Styles = Record<string, ViewStyle | TextStyle | ImageStyle>;

/** Estilos que dependen del tema: se arman una vez por modo. */
export function makeStyles<T extends Styles>(factory: (colors: Palette) => T): () => T {
  const built = new Map<Palette, T>();
  return () => {
    const { colors } = useTheme();
    const found = built.get(colors);
    if (found) return found;
    const styles: T = StyleSheet.create(factory(colors));
    built.set(colors, styles);
    return styles;
  };
}
