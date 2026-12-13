import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { makeStyles, useTheme } from '@/ui/theme';

export type BarRowProps = {
  label: string;
  detail?: string;
  amount: string;
  /** 0..1: largo de la barra. */
  ratio: number;
  /** Marca de referencia en la pista (0..1), por ejemplo el tope. */
  markerRatio?: number | null;
  /** En rojo cuando llega o pasa el tope. */
  danger?: boolean;
  /** Ícono o marca a la izquierda. */
  leading?: ReactNode;
  /** Si se pasa, la fila es tocable (ej. "Más" para desplegar). */
  onPress?: () => void;
};

/** Una fila con rótulo, monto y barra horizontal (categorías y períodos en Análisis). */
export function BarRow({ label, detail, amount, ratio, markerRatio, danger = false, leading, onPress }: BarRowProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const clamped = Math.max(0, Math.min(1, ratio));
  const marker = markerRatio !== null && markerRatio !== undefined ? Math.max(0, Math.min(1, markerRatio)) : null;

  const content = (
    <View style={styles.row}>
      <View style={styles.header}>
        {leading}
        <View style={styles.titles}>
          <Text style={styles.label} numberOfLines={1}>{label}</Text>
          {detail !== undefined && <Text style={styles.detail}>{detail}</Text>}
        </View>
        <Text style={[styles.amount, danger && styles.amountDanger]}>{amount}</Text>
      </View>
      <View style={styles.track}>
        {clamped > 0 && (
          <View style={[styles.fill, { width: `${Math.round(clamped * 100)}%`, backgroundColor: danger ? colors.error : colors.accent }]} />
        )}
        {marker !== null && (
          <View style={[styles.marker, { left: `${Math.round(marker * 100)}%` }]} />
        )}
      </View>
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  row: { gap: 8, paddingVertical: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titles: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  label: { fontSize: 16, fontWeight: '600', color: c.text, flexShrink: 1 },
  detail: { fontSize: 13, color: c.muted },
  amount: { fontSize: 15, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
  amountDanger: { color: c.error },
  track: { height: 8, borderRadius: 4, backgroundColor: c.soft, overflow: 'visible', justifyContent: 'center' },
  fill: { height: 8, borderRadius: 4 },
  marker: { position: 'absolute', width: 2, height: 14, borderRadius: 1, backgroundColor: c.text, marginLeft: -1 },
  pressed: { opacity: 0.7 },
}));
