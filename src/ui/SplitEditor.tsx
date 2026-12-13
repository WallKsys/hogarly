import { Text, TextInput, View } from 'react-native';
import { parsePercent, type SplitBasis } from '@/domain/split';
import { es } from '@/i18n/es';
import { splitMessage } from '@/i18n/format';
import { Button, CheckRow, Chips, ErrorText } from '@/ui/controls';
import { makeStyles, useTheme } from '@/ui/theme';

export type SplitRow = { id: string; label: string; participates: boolean; percentText: string };

type Props = {
  basis: SplitBasis;
  rows: SplitRow[];
  busy?: boolean;
  /** Sin él, la forma de repartir no se puede cambiar. */
  onBasisChange?: (basis: SplitBasis) => void;
  onRowChange: (id: string, change: Partial<Pick<SplitRow, 'participates' | 'percentText'>>) => void;
  /** El botón propio; sin él, confirma quien muestra el editor. */
  continueLabel?: string;
  /** Partes iguales: 1 o 0. Porcentajes: centésimas. En el orden de `rows`. */
  onContinue?: (values: number[]) => void;
};

const BASES = [
  { value: 'equal', label: es.split.equal },
  { value: 'percentage', label: es.split.percentage },
] as const;

export function rowValue(basis: SplitBasis, row: Pick<SplitRow, 'participates' | 'percentText'>): number | null {
  return basis === 'equal' ? Number(row.participates) : parsePercent(row.percentText);
}

/** Qué le falta a un reparto entre algunas personas; `null` si está bien. */
export function splitError(basis: SplitBasis, rows: SplitRow[]): string | null {
  const values = rows.map((row) => rowValue(basis, row)).filter((value) => value !== null);
  return values.length < rows.length ? es.split.invalid : splitMessage(basis, values);
}

export function SplitEditor({ basis, rows, busy = false, continueLabel, onBasisChange, onRowChange, onContinue }: Props) {
  const styles = useStyles();
  const { dark } = useTheme();
  const values = rows.map((row) => rowValue(basis, row)).filter((value) => value !== null);
  const message = splitError(basis, rows);

  return (
    <View style={styles.editor}>
      {onBasisChange && <Chips<SplitBasis> label={es.split.title} options={BASES} value={basis} onChange={onBasisChange} />}
      {rows.map((row) =>
        basis === 'equal' ? (
          <CheckRow
            key={row.id}
            label={row.label}
            checked={row.participates}
            onToggle={() => onRowChange(row.id, { participates: !row.participates })}
          />
        ) : (
          <View key={row.id} style={styles.row}>
            <Text style={styles.name}>{row.label}</Text>
            <TextInput
              accessibilityLabel={`${row.label} %`}
              keyboardAppearance={dark ? 'dark' : 'light'}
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
      {continueLabel !== undefined && <Button label={continueLabel} disabled={busy || message !== null} onPress={() => onContinue?.(values)} />}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  editor: { gap: 14 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: c.card, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
  name: { flex: 1, fontSize: 16, color: c.text },
  percent: { minWidth: 80, minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 14, paddingHorizontal: 12, fontSize: 16, color: c.text, textAlign: 'right' },
}));
