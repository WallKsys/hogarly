import { Pressable } from 'react-native';
import { es } from '@/i18n/es';
import { Icon } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';
import { chooseTheme } from '@/ui/themeChoice';

/** Sol o luna: pasa al otro modo. Hasta el primer toque, la app sigue al celular. */
export function ThemeToggle() {
  const styles = useStyles();
  const { colors, dark } = useTheme();
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={dark ? es.theme.useLight : es.theme.useDark}
      onPress={() => void chooseTheme(dark ? 'light' : 'dark')} style={styles.button}
    >
      <Icon name={dark ? 'white-balance-sunny' : 'weather-night'} size={24} color={colors.accent} />
    </Pressable>
  );
}

const useStyles = makeStyles(() => ({
  button: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
}));
