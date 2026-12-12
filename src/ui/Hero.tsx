import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { makeStyles } from '@/ui/theme';

/** El bloque de color de arriba. Va en `Screen hero`. */
export function Hero({ title, caption, action }: { title: string; caption?: string; action?: ReactNode }) {
  const styles = useStyles();
  // Sobre el bloque, la barra de estado va clara; las pestañas quedan montadas, así que vale solo con foco.
  useFocusEffect(useCallback(() => {
    setStatusBarStyle('light');
    return () => setStatusBarStyle('auto');
  }, []));
  return (
    <View style={styles.hero}>
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {action}
      </View>
      {caption !== undefined && <Text style={styles.caption}>{caption}</Text>}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  hero: { backgroundColor: c.hero, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 42, gap: 4 },
  top: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, flexShrink: 1, fontSize: 22, fontWeight: '700', color: c.onHero },
  caption: { fontSize: 14, color: c.onHero },
}));
