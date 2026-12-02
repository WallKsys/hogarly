import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { parsePercent, type SplitBasis } from '@/domain/split';
import { es } from '@/i18n/es';
import { splitMessage } from '@/i18n/format';
import { Button, Chips, ErrorText } from '@/ui/controls';

export type SplitRow = { id: string; label: string; participates: boolean; percentText: string };

type Props = {
  basis: SplitBasis;
  rows: SplitRow[];
  busy?: boolean;
  continueLabel: string;
  onBasisChange: (basis: SplitBasis) => void;
  onRowChange: (id: string, change: Partial<Pick<SplitRow, 'participates' | 'percentText'>>) => void;
  /** Partes iguales: 1 o 0. Porcentajes: centésimas. En el orden de `rows`. */
  onContinue: (values: number[]) => void;
};

const BASES = [
  { value: 'equal', label: es.split.equal },
  { value: 'percentage', label: es.split.percentage },
] as const;

export function rowValue(basis: SplitBasis, row: Pick<SplitRow, 'participates' | 'percentText'>): number | null {
  return basis === 'equal' ? Number(row.participates) : parsePercent(row.percentText);
}

export function SplitEditor({ basis, rows, busy = false, continueLabel, onBasisChange, onRowChange, onContinue }: Props) {
  const values = rows.map((row) => rowValue(basis, row)).filter((value) => value !== null);
  const message = values.length < rows.length ? es.split.invalid : splitMessage(basis, values);

  return (
    <View style={styles.editor}>
      <Chips<SplitBasis> label={es.split.title} options={BASES} value={basis} onChange={onBasisChange} />
      {rows.map((row) =>
        basis === 'equal' ? (
          <Pressable
            key={row.id}
            accessibilityRole="checkbox"
            accessibilityLabel={row.label}
            accessibilityState={{ checked: row.participates }}
            onPress={() => onRowChange(row.id, { participates: !row.participates })}
            style={styles.row}
          >
            <Text style={styles.name}>{row.label}</Text>
            <Text style={styles.name}>{row.participates ? '✓' : '–'}</Text>
          </Pressable>
        ) : (
          <View key={row.id} style={styles.row}>
            <Text style={styles.name}>{row.label}</Text>
            <TextInput
              accessibilityLabel={`${row.label} %`}
              keyboardType="decimal-pad"
              maxLength={6}
              onChangeText={(percentText) => onRowChange(row.id, { percentText })}
              style={styles.percent}
              value={row.percentText}
            />
          </View>
        ),
      )}
      <ErrorText>{message}</ErrorText>
      <Button label={continueLabel} disabled={busy || message !== null} onPress={() => onContinue(values)} />
    </View>
  );
}

const styles = StyleSheet.create({
  editor: { gap: 16 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { fontSize: 16, color: '#111' },
  percent: { minWidth: 80, minHeight: 48, borderWidth: 1, borderColor: '#c9c9c9', borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: '#111', textAlign: 'right' },
});
