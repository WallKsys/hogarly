import { Text, View } from 'react-native';
import { makeStyles } from '@/ui/theme';

/** Una lista de nombres con su explicación, para leer dentro de una hoja. */
export function Definitions({ items }: { items: { label: string; text: string }[] }) {
  const styles = useStyles();
  return items.map((item) => (
    <View key={item.label} style={styles.item}>
      <Text style={styles.label}>{item.label}</Text>
      <Text style={styles.text}>{item.text}</Text>
    </View>
  ));
}

const useStyles = makeStyles((c) => ({
  item: { gap: 2 },
  label: { fontSize: 16, fontWeight: '700', color: c.text },
  text: { fontSize: 15, lineHeight: 21, color: c.muted },
}));
