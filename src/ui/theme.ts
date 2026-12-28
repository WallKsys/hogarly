// Los únicos colores de la app (diseño del rediseño). Siguen al modo del celular.
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import type { IconGroup } from '@/ui/categoryIconSet';
import { useScheme } from '@/ui/useScheme';

export type Palette = {
  bg: string; card: string; text: string; muted: string; accent: string; onAccent: string; soft: string;
  hero: string; heroWarn: string; heroOver: string; onHero: string; positive: string; error: string; line: string; scrim: string;
  chart: readonly string[];
  /** El fondo del ícono de una categoría, por grupo. */
  tints: Record<IconGroup, string>;
};

export const palettes: { light: Palette; dark: Palette } = {
  light: {
    bg: '#dde5e1', card: '#e7ebe8', text: '#14201b', muted: '#45524b', accent: '#175740', onAccent: '#ffffff', soft: '#cfdcd5',
    hero: '#1d5744', heroWarn: '#8a5a00', heroOver: '#9f2a20', onHero: '#ffffff', positive: '#155c39', error: '#8f1c16', line: '#9db2a7',
    scrim: 'rgba(0,0,0,0.45)',
    chart: ['#175740', '#2563eb', '#b45309', '#7e22ce', '#0e7490', '#be123c', '#64748b'],
    tints: {
      comida: '#dff3e6', hogar: '#fdf1c9', servicios: '#fff2b8', transporte: '#fde9d3', salud: '#fbe0e3', ocio: '#f6dff7',
      ropa: '#e3e8fb', ninos: '#ffe3d6', trabajo: '#dcebf5', viajes: '#e6e3f8', varios: '#e6e9ec',
    },
  },
  dark: {
    bg: '#0e1311', card: '#18201d', text: '#e9f0ec', muted: '#8d9d95', accent: '#5fcba2', onAccent: '#08231a', soft: '#1f382e',
    hero: '#14483a', heroWarn: '#6e4900', heroOver: '#7d241d', onHero: '#ffffff', positive: '#5fcba2', error: '#ff8a80', line: '#34423c',
    scrim: 'rgba(0,0,0,0.6)',
    chart: ['#5fcba2', '#60a5fa', '#fbbf24', '#c084fc', '#22d3ee', '#fb7185', '#94a3b8'],
    tints: {
      comida: '#1e3a2b', hogar: '#4a3f17', servicios: '#4a4210', transporte: '#4a3318', salud: '#4b2329', ocio: '#42254a',
      ropa: '#252c4d', ninos: '#4d2c1f', trabajo: '#1f3a4d', viajes: '#2f2a52', varios: '#2b3238',
    },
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
