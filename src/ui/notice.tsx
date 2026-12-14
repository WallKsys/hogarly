import { useEffect, useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles } from '@/ui/theme';

const SHOWN_MS = 4000;

// Vive afuera de las pantallas: el aviso se sigue viendo después de volver de la que lo pidió.
let current: { text: string } | null = null;
const listeners = new Set<() => void>();
const set = (next: typeof current) => {
  current = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Un aviso corto que se va solo. */
export const showNotice = (text: string) => set({ text });

/** Va una sola vez, en la raíz, encima de la navegación. */
export function NoticeHost() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const notice = useSyncExternalStore(subscribe, () => current);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => set(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => () => set(null), []);
  if (!notice) return null;
  return (
    <View pointerEvents="none" style={[styles.place, { bottom: insets.bottom + 88 }]}>
      <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice.text}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  place: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  notice: { overflow: 'hidden', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, fontSize: 15, textAlign: 'center', color: c.bg, backgroundColor: c.text },
}));
