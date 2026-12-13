import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { makeStyles, useTheme } from '@/ui/theme';

// ---------------------------------------------------------------------------------------------
// Resumen numérico (KPIs)
// ---------------------------------------------------------------------------------------------

export function StatRow({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.statRow}>{children}</View>;
}

export function StatCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {detail !== undefined && <Text style={styles.statDetail} numberOfLines={2}>{detail}</Text>}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Gráfico de torta (Donut) con leyenda de montos y %
// ---------------------------------------------------------------------------------------------

export type DonutSlice = {
  key: string;
  label: string;
  amount: string;
  percent: number;
  value: number;
  color: string;
  onPress?: () => void;
};

const DONUT_SIZE = 168;
const HALF = DONUT_SIZE / 2;

function Wedge({ startDeg, sweepDeg, color }: { startDeg: number; sweepDeg: number; color: string }) {
  const styles = useStyles();
  return (
    <View style={[styles.wedgeWrap, { transform: [{ rotate: `${startDeg}deg` }] }]}>
      <View style={styles.wedgeClip}>
        <View style={[styles.wedgeInner, { transform: [{ rotate: `${sweepDeg}deg` }] }]}>
          <View style={[styles.wedgeHalf, { backgroundColor: color }]} />
        </View>
      </View>
    </View>
  );
}

export function DonutChart({
  slices, centerLabel, centerValue,
}: {
  slices: DonutSlice[];
  centerLabel: string;
  centerValue: string;
}) {
  const styles = useStyles();
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const wedges: { key: string; startDeg: number; sweepDeg: number; color: string }[] = [];
  let cursor = 0;
  for (const s of slices) {
    if (s.value <= 0 || total <= 0) continue;
    const sweep = (s.value / total) * 360;
    if (sweep <= 180) {
      wedges.push({ key: `${s.key}-a`, startDeg: cursor, sweepDeg: sweep, color: s.color });
    } else {
      wedges.push({ key: `${s.key}-a`, startDeg: cursor, sweepDeg: 180, color: s.color });
      wedges.push({ key: `${s.key}-b`, startDeg: cursor + 180, sweepDeg: sweep - 180, color: s.color });
    }
    cursor += sweep;
  }

  return (
    <View style={styles.donutWrap}>
      <View style={styles.donutRing}>
        {wedges.map((w) => <Wedge key={w.key} startDeg={w.startDeg} sweepDeg={w.sweepDeg} color={w.color} />)}
        <View style={styles.donutHole}>
          <Text style={styles.donutCenterLabel} numberOfLines={1}>{centerLabel}</Text>
          <Text style={styles.donutCenterValue} numberOfLines={1} adjustsFontSizeToFit>{centerValue}</Text>
        </View>
      </View>
      <View style={styles.legendList}>
        {slices.map((s) => {
          const inner = (
            <View style={styles.legendRow}>
              <View style={[styles.dot, { backgroundColor: s.color }]} />
              <Text style={styles.legendLabel} numberOfLines={1}>{s.label}</Text>
              <Text style={styles.legendPct}>{s.percent} %</Text>
              <Text style={styles.legendAmt}>{s.amount}</Text>
            </View>
          );
          if (!s.onPress) return <View key={s.key}>{inner}</View>;
          return (
            <Pressable key={s.key} accessibilityRole="button" onPress={s.onPress} style={({ pressed }) => [pressed && styles.pressed]}>
              {inner}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Gráfico de barras verticales (totales por período o evolución de una categoría)
// ---------------------------------------------------------------------------------------------

export type VerticalBarItem = {
  key: string;
  label: string;
  amount: string;
  percent: string;
  ratio: number;
  highlight?: boolean;
};

const BAR_MAX_H = 128;

export function VerticalBarChart({
  items, referenceRatio, referenceLabel, barColor,
}: {
  items: VerticalBarItem[];
  referenceRatio?: number | null;
  referenceLabel?: string;
  barColor?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const color = barColor ?? colors.accent;
  const refBottom = referenceRatio !== null && referenceRatio !== undefined
    ? Math.round(Math.max(0, Math.min(1, referenceRatio)) * BAR_MAX_H)
    : null;

  return (
    <View style={styles.vChartWrap}>
      {referenceLabel !== undefined && <Text style={styles.refNote}>{referenceLabel}</Text>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.vScroll}>
        <View style={styles.vPlot}>
          {refBottom !== null && (
            <View pointerEvents="none" style={[styles.vRefLine, { bottom: 26 + refBottom }]} />
          )}
          {items.map((item) => {
            const h = item.ratio > 0 ? Math.max(4, Math.round(Math.min(1, item.ratio) * BAR_MAX_H)) : 0;
            return (
              <View key={item.key} style={styles.vCol}>
                <Text style={styles.vAmt} numberOfLines={1}>{item.amount}</Text>
                <Text style={styles.vPct} numberOfLines={1}>{item.percent}</Text>
                <View style={styles.vTrack}>
                  {h > 0 && (
                    <View style={[styles.vBar, { height: h, backgroundColor: item.highlight ? colors.error : color }]} />
                  )}
                </View>
                <Text style={styles.vLabel} numberOfLines={1}>{item.label}</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Gráfico de barras horizontales apiladas (comparativa por categoría período a período)
// ---------------------------------------------------------------------------------------------

export type StackedLegendItem = { key: string; name: string; color: string; amount: string; percent: number };
export type StackedRowItem = {
  key: string;
  label: string;
  amount: string;
  percent: string;
  segments: { key: string; color: string; ratioOfMax: number }[];
};

export function StackedBarChart({ legend, rows }: { legend: StackedLegendItem[]; rows: StackedRowItem[] }) {
  const styles = useStyles();
  return (
    <View style={styles.stackedWrap}>
      <View style={styles.legendChips}>
        {legend.map((l) => (
          <View key={l.key} style={styles.legendChip}>
            <View style={[styles.dot, { backgroundColor: l.color }]} />
            <Text style={styles.legendChipText}>{l.name} ({l.percent} %)</Text>
          </View>
        ))}
      </View>
      {rows.map((row) => (
        <View key={row.key} style={styles.stackedRow}>
          <View style={styles.stackedHeader}>
            <Text style={styles.rowLabel} numberOfLines={1}>{row.label}</Text>
            <Text style={styles.rowPct}>{row.percent}</Text>
            <Text style={styles.rowAmt}>{row.amount}</Text>
          </View>
          <View style={styles.stackedTrack}>
            {row.segments.map((seg) => (
              <View
                key={seg.key}
                style={[styles.stackedSeg, { width: `${Math.max(1, Math.round(seg.ratioOfMax * 100))}%`, backgroundColor: seg.color }]}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Gráfico de barras divergentes (verde = faltó para el tope, rojo = se pasó del tope)
// ---------------------------------------------------------------------------------------------

export type DivergingRowItem = {
  key: string;
  label: string;
  status: string;
  over: boolean;
  ratio: number;
};

export function DivergingBarChart({ items, underLabel, overLabel }: { items: DivergingRowItem[]; underLabel?: string; overLabel?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.divWrap}>
      {(underLabel !== undefined || overLabel !== undefined) && (
        <View style={styles.divLegend}>
          <Text style={[styles.divLegendText, { color: colors.positive }]}>{underLabel ?? ''}</Text>
          <Text style={[styles.divLegendText, { color: colors.error }]}>{overLabel ?? ''}</Text>
        </View>
      )}
      {items.map((item) => {
        const pct = Math.max(item.ratio > 0 ? 4 : 0, Math.round(Math.min(1, item.ratio) * 100));
        return (
          <View key={item.key} style={styles.divRow}>
            <View style={styles.divHeader}>
              <Text style={styles.rowLabel} numberOfLines={1}>{item.label}</Text>
              <Text style={[styles.divStatus, { color: item.over ? colors.error : colors.positive }]}>{item.status}</Text>
            </View>
            <View style={styles.divTrack}>
              <View style={styles.divLeft}>
                {!item.over && pct > 0 && <View style={[styles.divBarLeft, { width: `${pct}%`, backgroundColor: colors.positive }]} />}
              </View>
              <View style={styles.divZero} />
              <View style={styles.divRight}>
                {item.over && pct > 0 && <View style={[styles.divBarRight, { width: `${pct}%`, backgroundColor: colors.error }]} />}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Comparativa por categoría contra su promedio habitual (alerta a golpe de vista)
// ---------------------------------------------------------------------------------------------

export type CategoryAlertRowProps = {
  label: string;
  amount: string;
  percent: string;
  deltaText: string;
  status: 'high' | 'low' | 'normal';
  currentRatio: number;
  averageRatio: number;
  selected?: boolean;
  onPress?: () => void;
};

export function CategoryAlertRow({
  label, amount, percent, deltaText, status, currentRatio, averageRatio, selected = false, onPress,
}: CategoryAlertRowProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const barColor = status === 'high' ? colors.error : status === 'low' ? colors.positive : colors.accent;
  const deltaColor = status === 'high' ? colors.error : status === 'low' ? colors.positive : colors.muted;
  const curPct = Math.max(currentRatio > 0 ? 4 : 0, Math.round(Math.min(1, currentRatio) * 100));
  const avgPct = Math.max(averageRatio > 0 ? 4 : 0, Math.round(Math.min(1, averageRatio) * 100));

  const body = (
    <View style={[styles.alertRow, selected && styles.alertRowSelected]}>
      <View style={styles.alertHeader}>
        <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
        <Text style={styles.rowPct}>{percent}</Text>
        <Text style={[styles.rowAmt, status === 'high' && { color: colors.error }]}>{amount}</Text>
      </View>
      <Text style={[styles.alertDelta, { color: deltaColor }]} numberOfLines={1}>{deltaText}</Text>
      <View style={styles.alertBars}>
        <View style={styles.alertTrack}>
          {curPct > 0 && <View style={[styles.alertBarMain, { width: `${curPct}%`, backgroundColor: barColor }]} />}
        </View>
        <View style={styles.alertTrackAvg}>
          {avgPct > 0 && <View style={[styles.alertBarAvg, { width: `${avgPct}%` }]} />}
        </View>
      </View>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [pressed && styles.pressed]}>
      {body}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------------------------
// Encabezado de tarjeta de transferencias por período (separación visual clara)
// ---------------------------------------------------------------------------------------------

export function PeriodCardHeader({ title, total }: { title: string; total: string }) {
  const styles = useStyles();
  return (
    <View style={styles.periodHeader}>
      <Text style={styles.periodTitle} numberOfLines={1}>{title}</Text>
      <Text style={styles.periodTotal}>{total}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  statRow: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, minWidth: 130, backgroundColor: c.card, borderRadius: 16, padding: 14, gap: 4 },
  statLabel: { fontSize: 13, color: c.muted, fontWeight: '600' },
  statValue: { fontSize: 20, fontWeight: '800', color: c.text, fontVariant: ['tabular-nums'] },
  statDetail: { fontSize: 12, color: c.muted },

  donutWrap: { alignItems: 'center', gap: 16 },
  donutRing: { width: DONUT_SIZE, height: DONUT_SIZE, borderRadius: HALF, backgroundColor: c.soft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  wedgeWrap: { position: 'absolute', width: DONUT_SIZE, height: DONUT_SIZE },
  wedgeClip: { position: 'absolute', left: HALF, top: 0, width: HALF, height: DONUT_SIZE, overflow: 'hidden' },
  wedgeInner: { position: 'absolute', left: -HALF, top: 0, width: DONUT_SIZE, height: DONUT_SIZE },
  wedgeHalf: { position: 'absolute', left: 0, top: 0, width: HALF, height: DONUT_SIZE, borderTopLeftRadius: HALF, borderBottomLeftRadius: HALF },
  donutHole: { width: Math.round(DONUT_SIZE * 0.58), height: Math.round(DONUT_SIZE * 0.58), borderRadius: HALF, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  donutCenterLabel: { fontSize: 11, color: c.muted, fontWeight: '600' },
  donutCenterValue: { fontSize: 16, fontWeight: '800', color: c.text, fontVariant: ['tabular-nums'] },

  legendList: { alignSelf: 'stretch', gap: 8 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: c.text },
  legendPct: { fontSize: 13, color: c.muted, fontVariant: ['tabular-nums'] },
  legendAmt: { fontSize: 15, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.7 },

  vChartWrap: { gap: 8 },
  refNote: { fontSize: 13, color: c.muted },
  vScroll: { paddingBottom: 4 },
  vPlot: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, position: 'relative', paddingTop: 4 },
  vRefLine: { position: 'absolute', left: 0, right: 0, height: 1.5, backgroundColor: c.muted, opacity: 0.7 },
  vCol: { width: 64, alignItems: 'center', gap: 2 },
  vAmt: { fontSize: 11, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
  vPct: { fontSize: 10, color: c.muted, fontVariant: ['tabular-nums'] },
  vTrack: { height: BAR_MAX_H, width: 28, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: c.soft, borderRadius: 6, overflow: 'hidden' },
  vBar: { width: 28, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  vLabel: { fontSize: 12, color: c.muted, fontWeight: '600', marginTop: 4 },

  stackedWrap: { gap: 10 },
  legendChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  legendChip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendChipText: { fontSize: 12, color: c.muted, fontWeight: '600' },
  stackedRow: { gap: 6 },
  stackedHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  rowLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: c.text },
  rowPct: { fontSize: 12, color: c.muted, fontVariant: ['tabular-nums'] },
  rowAmt: { fontSize: 14, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
  stackedTrack: { height: 12, borderRadius: 6, backgroundColor: c.soft, flexDirection: 'row', overflow: 'hidden' },
  stackedSeg: { height: 12 },

  divWrap: { gap: 10 },
  divLegend: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 2 },
  divLegendText: { fontSize: 12, fontWeight: '700' },
  divRow: { gap: 6 },
  divHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  divStatus: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  divTrack: { height: 12, borderRadius: 6, backgroundColor: c.soft, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  divLeft: { flex: 1, alignItems: 'flex-end', height: 12 },
  divRight: { flex: 1, alignItems: 'flex-start', height: 12 },
  divZero: { width: 2, height: 12, backgroundColor: c.muted },
  divBarLeft: { height: 12, borderTopLeftRadius: 6, borderBottomLeftRadius: 6 },
  divBarRight: { height: 12, borderTopRightRadius: 6, borderBottomRightRadius: 6 },

  alertRow: { gap: 4, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 12 },
  alertRowSelected: { backgroundColor: c.soft },
  alertHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  alertDelta: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  alertBars: { gap: 3, marginTop: 2 },
  alertTrack: { height: 8, borderRadius: 4, backgroundColor: c.soft, overflow: 'hidden' },
  alertBarMain: { height: 8, borderRadius: 4 },
  alertTrackAvg: { height: 4, borderRadius: 2, backgroundColor: c.soft, overflow: 'hidden' },
  alertBarAvg: { height: 4, borderRadius: 2, backgroundColor: c.muted, opacity: 0.7 },

  periodHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.line, marginBottom: 4 },
  periodTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: c.text },
  periodTotal: { fontSize: 14, fontWeight: '700', color: c.muted, fontVariant: ['tabular-nums'] },
}));
