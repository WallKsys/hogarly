// Las acciones de una pantalla o tarjeta: un icono con su palabra, en fila, en vez de botones apilados.
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon, type IconName } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

export function ActionBar({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View testID="acciones" style={styles.bar}>{children}</View>;
}

/** `name`: lo que lee el lector de pantalla, cuando la palabra visible es más corta. `danger`: borra o saca. */
export function Action({ icon, label, name, onPress, disabled = false, danger = false }: {
  icon: IconName; label: string; name?: string; onPress: () => void; disabled?: boolean; danger?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const color = danger ? colors.error : colors.accent;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={name ?? label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress} style={[styles.action, disabled && styles.disabled]}
    >
      <View style={styles.circle}><Icon name={icon} size={24} color={color} /></View>
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  // Con letra grande o muchas acciones, siguen en otro renglón.
  bar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start', rowGap: 12 },
  action: { width: 84, minHeight: 72, alignItems: 'center', gap: 6 },
  circle: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.soft, justifyContent: 'center', alignItems: 'center' },
  label: { fontSize: 12, textAlign: 'center' },
  disabled: { opacity: 0.4 },
}));
