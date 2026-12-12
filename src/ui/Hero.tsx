import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon, type IconName } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

/** El bloque de color de arriba. Va en `Screen hero`. */
export function Hero({ title, caption, action }: { title: string; caption?: string; action?: ReactNode }) {
  const styles = useStyles();
  // Sobre el bloque, la barra de estado va clara; las pestañas quedan montadas, así que vale solo con foco.
  const focused = useIsFocused();
  return (
    <View style={styles.hero}>
      {focused && <StatusBar style="light" />}
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {action}
      </View>
      {caption !== undefined && <Text style={styles.caption}>{caption}</Text>}
    </View>
  );
}

/** Un botón de ícono sobre el bloque (el engranaje). */
export function HeroAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.action}>
      <Icon name={icon} size={24} color={colors.onHero} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  hero: { backgroundColor: c.hero, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 42, gap: 4 },
  top: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, flexShrink: 1, fontSize: 22, fontWeight: '700', color: c.onHero },
  caption: { fontSize: 14, color: c.onHero },
  action: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
}));
