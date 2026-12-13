import { Text, View } from 'react-native';
import { makeStyles } from '@/ui/theme';

/** Columnas del mismo ancho: un título chico y debajo uno o más números. */
export function Columns({ items }: { items: { key: string; title: string; lines: string[] }[] }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      {items.map((item) => (
        <View key={item.key} accessible accessibilityLabel={`${item.title}: ${item.lines.join(', ')}`} style={styles.column}>
          <Text style={styles.title}>{item.title}</Text>
          {item.lines.map((line) => <Text key={line} adjustsFontSizeToFit numberOfLines={1} style={styles.line}>{line}</Text>)}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', gap: 8 },
  column: { flex: 1, alignItems: 'center', gap: 2, borderRadius: 16, backgroundColor: c.card, paddingHorizontal: 6, paddingVertical: 12 },
  title: { fontSize: 13, color: c.muted },
  line: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'], color: c.text },
}));
