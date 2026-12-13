import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { es } from '@/i18n/es';
import { Icon, type IconName } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

/** El color del bloque: normal, cerca del tope o pasado. */
export type Tone = 'ok' | 'warn' | 'over';

/** El bloque de color de arriba. Va en `Screen hero`. */
export function Hero({ title, lead, caption, figure, more = [], back = false, action, tone = 'ok', children }: {
  title: string; /** Arriba del número. */ lead?: string; caption?: string; /** El número clave. */ figure?: string;
  /** Más líneas como la primera: una por cada otra moneda, que es su `id` (dos pueden decir lo mismo). */
  more?: { id: string; title: string; figure?: string }[];
  back?: boolean; action?: ReactNode; tone?: Tone; /** Lo que va debajo de la leyenda. */ children?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  // Sobre el bloque, la barra de estado va clara; las pestañas quedan montadas, así que vale solo con foco.
  const focused = useIsFocused();
  return (
    <View testID="hero" style={[styles.hero, tone === 'warn' && styles.warn, tone === 'over' && styles.over]}>
      {focused && <StatusBar style="light" />}
      <View style={styles.top}>
        {back && (
          <Pressable accessibilityRole="button" accessibilityLabel={es.nav.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={styles.back}>
            <Icon name="arrow-left" size={24} color={colors.onHero} />
          </Pressable>
        )}
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {action}
      </View>
      {lead !== undefined && <Text style={styles.caption}>{lead}</Text>}
      {figure !== undefined && <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={styles.figure}>{figure}</Text>}
      {more.map((line) => (
        <View key={line.id}>
          <Text accessibilityRole="header" style={styles.moreTitle}>{line.title}</Text>
          {line.figure !== undefined && <Text maxFontSizeMultiplier={1.3} style={styles.figure}>{line.figure}</Text>}
        </View>
      ))}
      {caption !== undefined && <Text style={styles.caption}>{caption}</Text>}
      {children}
    </View>
  );
}

/** Una barra de dos tramos: lo lleno y, más claro, lo que falta confirmar. De 0 a 1. `label` la lee en voz alta. */
export function HeroBar({ label, filled, faded }: { label: string; filled: number; faded: number }) {
  const styles = useStyles();
  return (
    <View accessible accessibilityLabel={label} style={styles.bar}>
      <View style={[StyleSheet.absoluteFill, styles.track]} />
      <View style={[styles.barFill, { flex: filled }]} />
      {faded > 0 && <View style={[styles.barFill, styles.barFaded, { flex: faded }]} />}
      <View style={{ flex: Math.max(1 - filled - faded, 0) }} />
    </View>
  );
}

/** Un renglón chico sobre el bloque; con dos textos, uno en cada punta. */
export function HeroLine({ text, end }: { text: string; end?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <Text style={styles.caption}>{text}</Text>
      {end !== undefined && <Text style={styles.caption}>{end}</Text>}
    </View>
  );
}

/** Una acción escrita sobre el bloque. */
export function HeroLink({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.linkRow}>
      <Text style={styles.linkLabel}>{label}</Text>
    </Pressable>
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
  bar: { flexDirection: 'row', height: 10, borderRadius: 6, overflow: 'hidden', marginTop: 12, marginBottom: 4 },
  track: { backgroundColor: c.onHero, opacity: 0.22 },
  barFill: { backgroundColor: c.onHero },
  barFaded: { opacity: 0.45, marginLeft: 2 },
  line: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 },
  linkRow: { minHeight: 48, paddingHorizontal: 18, marginTop: 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: c.onHero },
  linkLabel: { fontSize: 16, fontWeight: '700', color: c.hero },
  warn: { backgroundColor: c.heroWarn },
  over: { backgroundColor: c.heroOver },
  top: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, flexShrink: 1, fontSize: 22, fontWeight: '700', color: c.onHero },
  moreTitle: { fontSize: 22, fontWeight: '700', color: c.onHero },
  caption: { fontSize: 14, color: c.onHero },
  figure: { fontSize: 40, fontWeight: '700', fontVariant: ['tabular-nums'], color: c.onHero },
  back: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginLeft: -12 },
  action: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
}));
