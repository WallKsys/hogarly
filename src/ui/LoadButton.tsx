import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { es } from '@/i18n/es';
import { Icon } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

/** El botón destacado de la barra: cargar no es una pestaña, abre la carga. */
export function LoadButton() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={es.nav.load} onPress={() => router.push('/carga')} style={styles.slot}>
      <View style={styles.pill}>
        <Icon name="plus" size={20} color={colors.onAccent} />
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.label}>{es.nav.load}</Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  slot: { flex: 1.3, alignItems: 'center', justifyContent: 'center' },
  pill: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.accent },
  label: { fontSize: 14, fontWeight: '700', color: c.onAccent },
}));
