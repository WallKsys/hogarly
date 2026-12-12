import { Pressable, Text, View } from 'react-native';
import { es } from '@/i18n/es';
import { Icon, type IconName } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

/** El período con flechas a los lados. Sin función, esa flecha queda apagada. */
export function PeriodSwitcher({ label, onPrevious, onNext }: { label: string; onPrevious?: () => void; onNext?: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const arrow = (icon: IconName, name: string, onPress: (() => void) | undefined) => (
    <Pressable
      accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ disabled: !onPress }}
      disabled={!onPress} onPress={onPress} style={[styles.arrow, !onPress && styles.disabled]}
    >
      <Icon name={icon} size={24} color={colors.accent} />
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {arrow('chevron-left', es.expenses.previousPeriod, onPrevious)}
      <Text style={styles.label}>{label}</Text>
      {arrow('chevron-right', es.expenses.nextPeriod, onNext)}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: c.text },
  arrow: { minWidth: 48, minHeight: 48, borderRadius: 14, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.35 },
}));
