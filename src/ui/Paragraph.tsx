import type { ReactNode } from 'react';
import { Text } from 'react-native';
import { makeStyles } from '@/ui/theme';

/** Texto para leer: más grande que una nota al pie. */
export function Paragraph({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.text}>{children}</Text>;
}

const useStyles = makeStyles((c) => ({
  text: { fontSize: 16, lineHeight: 23, color: c.text },
}));
