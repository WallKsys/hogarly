import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import {
  budgetVariance, categoryBreakdown, categoryComparison, currenciesForMode, periodTotals, transfersByPeriod,
  type AnalysisMode,
} from '@/domain/analysis';
import { analysisKey, fetchAnalysisExpenses } from '@/features/analysis/api';
import { useSession } from '@/features/auth/SessionProvider';
import { useRoster } from '@/features/balances/useRoster';
import { cyclesKey, fetchCycles, fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { budgetKey, fetchBudget } from '@/features/home/api';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { es } from '@/i18n/es';
import { formatDate, formatDayMonth, formatMoney, formatShortMoney } from '@/i18n/format';
import { BarRow } from '@/ui/BarList';
import { DivergingBarChart, DonutChart, StackedBarChart, StatCard, StatRow, VerticalBarChart } from '@/ui/Charts';
import { Card, Chips, ChoiceList, Empty, Group, Help, LinkButton, Screen, SectionTitle, Segmented } from '@/ui/controls';
import { PeriodSwitcher } from '@/ui/PeriodSwitcher';
import { QueryStatus } from '@/ui/QueryStatus';
import { SheetRow } from '@/ui/Sheet';
import { useTheme } from '@/ui/theme';
import { useRefresh } from '@/ui/useRefresh';

type RangeChoice = '6' | '12' | 'all' | 'custom';

const MODES = [
  { value: 'common', label: es.analysis.common },
  { value: 'mine', label: es.analysis.mine },
] as const;

const RANGES = [
  { value: '6', label: es.analysis.range6 },
  { value: '12', label: es.analysis.range12 },
  { value: 'all', label: es.analysis.rangeAll },
  { value: 'custom', label: es.analysis.rangeCustom },
] as const;

const ALL_CATS = '__all__';

/** Gráficos de Análisis: torta por categoría, comparativa por categoría, totales, promedio, mayor gasto, tope y transferencias. */
export function Analysis() {
  const { userId } = useSession();
  const { me, people } = useRoster();
  const { colors } = useTheme();
  const refresh = useRefresh();

  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const budget = useQuery({ queryKey: budgetKey(userId), queryFn: fetchBudget });
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });

  const [mode, setMode] = useState<AnalysisMode>('common');
  const [range, setRange] = useState<RangeChoice>('12');
  const [customFromId, setCustomFromId] = useState<string | null>(null);
  const [customToId, setCustomToId] = useState<string | null>(null);
  const [pickedCycleId, setPickedCycleId] = useState<string | null>(null);
  const [pickedCurrency, setPickedCurrency] = useState<string | null>(null);
  const [pickedCategoryId, setPickedCategoryId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const list = cycles.data ?? [];
  const current = list.find((c) => info.data && c.startsOn <= info.data.today && info.data.today <= c.endsOn) ?? list.at(-1);
  const currentIdx = current ? list.indexOf(current) : -1;
  // Hasta el período actual por defecto (los futuros son solo cuotas proyectadas).
  const uptoCurrent = currentIdx >= 0 ? list.slice(0, currentIdx + 1) : list;

  let windowCycles = uptoCurrent;
  if (range === '6') {
    windowCycles = uptoCurrent.slice(-6);
  } else if (range === '12') {
    windowCycles = uptoCurrent.slice(-12);
  } else if (range === 'custom' && list.length > 0) {
    const fromIdx = Math.max(0, list.findIndex((c) => c.id === customFromId));
    const toFound = list.findIndex((c) => c.id === customToId);
    const toIdx = toFound >= 0 ? toFound : Math.max(0, currentIdx);
    const [lo, hi] = fromIdx <= toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
    windowCycles = list.slice(lo, hi + 1);
  }
  const windowIds = windowCycles.map((c) => c.id);

  const expenses = useQuery({
    queryKey: analysisKey(userId, windowIds),
    queryFn: () => fetchAnalysisExpenses(windowIds),
    enabled: windowIds.length > 0,
  });

  const activeMode: AnalysisMode = settlement.data === false ? 'common' : mode;
  const myId = me?.id ?? null;

  if (!info.data || !cycles.data) {
    return (
      <Screen tab title={es.analysis.tab} refresh={refresh}>
        <QueryStatus query={info.data ? cycles : info} />
      </Screen>
    );
  }

  if (windowCycles.length === 0) {
    return (
      <Screen tab title={es.analysis.tab} refresh={refresh}>
        <Empty>{es.analysis.emptyHistory}</Empty>
      </Screen>
    );
  }

  const selectedCycle = windowCycles.find((c) => c.id === pickedCycleId) ?? windowCycles.at(-1)!;
  const selectedIdx = windowCycles.indexOf(selectedCycle);
  const allExpenses = expenses.data ?? [];
  const periodExpenses = allExpenses.filter((e) => e.cycleId === selectedCycle.id);

  const currencies = currenciesForMode(allExpenses, activeMode, myId, info.data.currencyCode);
  const currency = pickedCurrency !== null && currencies.includes(pickedCurrency) ? pickedCurrency : currencies[0]!;
  const money = (minor: number) => formatMoney(minor, currency);
  const shortMoney = (minor: number) => formatShortMoney(minor, currency);
  const shortPeriod = (startsOn: string) => formatDayMonth(startsOn);
  const fullPeriod = (c: { startsOn: string; endsOn: string }) => `${formatDate(c.startsOn)} – ${formatDate(c.endsOn)}`;
  const colorAt = (idx: number) => colors.chart[idx % colors.chart.length]!;
  const nameOf = (id: string) => people.find((m) => m.id === id)?.name ?? es.balances.exMember;

  const breakdown = categoryBreakdown(periodExpenses, activeMode, myId, currency);
  const totals = periodTotals(windowCycles, allExpenses, activeMode, myId, currency);
  const budgetMinor = activeMode === 'common' && budget.data && budget.data.currencyCode === currency ? budget.data.amountMinor : null;
  const variance = budgetMinor !== null ? budgetVariance(windowCycles, allExpenses, activeMode, myId, currency, budgetMinor) : [];
  const validCatId = pickedCategoryId !== null && allExpenses.some((e) => e.categoryId === pickedCategoryId) ? pickedCategoryId : null;
  const comparison = categoryComparison(windowCycles, allExpenses, activeMode, myId, currency, validCatId, es.analysis.otherCategories);
  const transfers = settlement.data === true ? transfersByPeriod(windowCycles, allExpenses, currency).filter((p) => p.transfers.length > 0) : [];

  const donutSlices = [
    ...breakdown.top.map((cat, i) => ({
      key: cat.categoryId,
      label: cat.categoryName,
      amount: money(cat.amountMinor),
      percent: cat.percent,
      value: cat.amountMinor,
      color: colorAt(i),
    })),
    ...(breakdown.rest.length > 0 && !expanded ? [{
      key: '__rest__',
      label: es.analysis.more(breakdown.rest.length),
      amount: money(breakdown.restMinor),
      percent: breakdown.restPercent,
      value: breakdown.restMinor,
      color: colorAt(5),
      onPress: () => setExpanded(true),
    }] : []),
    ...(breakdown.rest.length > 0 && expanded ? breakdown.rest.map((cat, i) => ({
      key: cat.categoryId,
      label: cat.categoryName,
      amount: money(cat.amountMinor),
      percent: cat.percent,
      value: cat.amountMinor,
      color: colorAt(5 + i),
    })) : []),
  ];

  const cycleOptions = list.map((c) => ({ value: c.id, label: fullPeriod(c) }));
  const compareCatOptions = [
    { value: ALL_CATS, label: es.analysis.allCategoriesStacked },
    ...comparison.categories.map((c) => ({ value: c.categoryId, label: c.categoryName })),
  ];
  const compareCatLabel = validCatId !== null
    ? comparison.categories.find((c) => c.categoryId === validCatId)?.categoryName ?? es.analysis.allCategoriesStacked
    : es.analysis.allCategoriesStacked;

  return (
    <Screen tab title={es.analysis.tab} refresh={refresh}>
      {settlement.data !== false && (
        <Segmented label={es.analysis.mode} options={MODES} value={activeMode} onChange={(next) => { setMode(next); setExpanded(false); }} />
      )}
      {activeMode === 'mine' && <Help>{es.analysis.mineHelp}</Help>}

      <Chips<RangeChoice>
        label={es.analysis.range}
        options={RANGES}
        value={range}
        onChange={(next) => {
          setRange(next);
          if (next === 'custom' && list.length > 0) {
            setCustomFromId((prev) => prev ?? windowCycles[0]!.id);
            setCustomToId((prev) => prev ?? windowCycles.at(-1)!.id);
          }
        }}
      />
      {range === 'custom' && (
        <Group>
          <SheetRow label={es.analysis.fromPeriod} value={fullPeriod(windowCycles[0]!)}>
            {(close) => (
              <ChoiceList<string> label={es.analysis.fromPeriod} options={cycleOptions} value={windowCycles[0]!.id} onChange={(v) => { setCustomFromId(v); close(); }} />
            )}
          </SheetRow>
          <SheetRow label={es.analysis.toPeriod} value={fullPeriod(windowCycles.at(-1)!)}>
            {(close) => (
              <ChoiceList<string> label={es.analysis.toPeriod} options={cycleOptions} value={windowCycles.at(-1)!.id} onChange={(v) => { setCustomToId(v); close(); }} />
            )}
          </SheetRow>
        </Group>
      )}
      {currencies.length > 1 && (
        <Chips
          label={es.currency.label}
          options={currencies.map((code) => ({ value: code, label: code }))}
          value={currency}
          onChange={setPickedCurrency}
        />
      )}

      {!expenses.data ? <QueryStatus query={expenses} /> : (
        <>
          {/* Resumen: Total, Promedio, Mayor gasto */}
          <StatRow>
            <StatCard
              label={es.analysis.summaryTotal}
              value={money(totals.totalMinor)}
              detail={es.analysis.summaryPeriods(windowCycles.length)}
            />
            <StatCard
              label={es.analysis.summaryAverage}
              value={money(totals.averageMinor)}
              {...(budgetMinor !== null && budgetMinor > 0 && {
                detail: es.analysis.percentOfBudget(Math.round((totals.averageMinor / budgetMinor) * 100)),
              })}
            />
          </StatRow>
          {totals.highest && (
            <StatCard
              label={es.analysis.summaryHighest}
              value={money(totals.highest.amountMinor)}
              detail={`${fullPeriod(totals.highest)} · ${es.analysis.percentOfTotal(totals.highest.percentOfTotal)}`}
            />
          )}

          {/* 1. Totales del período por categoría — Gráfico de torta (Donut) */}
          <SectionTitle>{es.analysis.byCategory}</SectionTitle>
          <PeriodSwitcher
            label={fullPeriod(selectedCycle)}
            {...(selectedIdx > 0 && { onPrevious: () => { setPickedCycleId(windowCycles[selectedIdx - 1]!.id); setExpanded(false); } })}
            {...(selectedIdx < windowCycles.length - 1 && { onNext: () => { setPickedCycleId(windowCycles[selectedIdx + 1]!.id); setExpanded(false); } })}
          />
          {donutSlices.length === 0 ? <Empty>{es.analysis.emptyPeriod}</Empty> : (
            <Card>
              <DonutChart
                slices={donutSlices}
                centerLabel={es.analysis.total}
                centerValue={shortMoney(breakdown.netTotalMinor)}
              />
              {breakdown.rest.length > 0 && expanded && (
                <LinkButton label={es.analysis.less} onPress={() => setExpanded(false)} />
              )}
            </Card>
          )}

          {/* 2. Totales por período — Barras verticales con línea de promedio */}
          <SectionTitle>{es.analysis.totalsByPeriod}</SectionTitle>
          <Card>
            <VerticalBarChart
              referenceRatio={totals.averageRatio}
              referenceLabel={es.analysis.averageRef(money(totals.averageMinor))}
              items={totals.items.map((item) => ({
                key: item.cycleId,
                label: shortPeriod(item.startsOn),
                amount: shortMoney(item.amountMinor),
                percent: `${item.percentOfTotal} %`,
                ratio: item.ratio,
                highlight: totals.highest !== null && item.cycleId === totals.highest.cycleId && totals.items.length > 1,
              }))}
            />
          </Card>

          {/* 3. Comparativa período a período por categoría — Barras apiladas o verticales de 1 categoría */}
          {comparison.categories.length > 0 && (
            <>
              <SectionTitle>{es.analysis.categoryCompare}</SectionTitle>
              <SheetRow label={es.expenses.category} value={compareCatLabel}>
                {(close) => (
                  <ChoiceList<string>
                    label={es.expenses.category}
                    options={compareCatOptions}
                    value={validCatId ?? ALL_CATS}
                    onChange={(v) => { setPickedCategoryId(v === ALL_CATS ? null : v); close(); }}
                  />
                )}
              </SheetRow>
              <Card>
                {validCatId === null ? (
                  <StackedBarChart
                    legend={comparison.legend.map((l) => ({
                      key: l.key,
                      name: l.name,
                      color: colorAt(l.colorIndex),
                      amount: money(l.totalMinor),
                      percent: l.percentOfRange,
                    }))}
                    rows={comparison.stacked.map((row) => ({
                      key: row.cycleId,
                      label: shortPeriod(row.startsOn),
                      amount: money(row.totalMinor),
                      percent: `${row.percentOfRange} %`,
                      segments: row.segments.map((s) => ({ key: s.key, color: colorAt(s.colorIndex), ratioOfMax: s.ratioOfMax })),
                    }))}
                  />
                ) : (
                  <VerticalBarChart
                    barColor={colorAt(comparison.categories.find((c) => c.categoryId === validCatId)?.colorIndex ?? 0)}
                    items={comparison.single.map((s) => ({
                      key: s.cycleId,
                      label: shortPeriod(s.startsOn),
                      amount: shortMoney(s.amountMinor),
                      percent: `${s.percentOfPeriod} %`,
                      ratio: s.ratio,
                    }))}
                  />
                )}
              </Card>
            </>
          )}

          {/* 4. Diferencia contra el tope — Barras divergentes (verde = faltó, rojo = se pasó) */}
          {budgetMinor !== null && (
            <>
              <SectionTitle>{es.analysis.budgetDiff}</SectionTitle>
              <Card>
                <Help>{es.analysis.budgetRef(money(budgetMinor))}</Help>
                <DivergingBarChart
                  items={variance.map((v) => ({
                    key: v.cycleId,
                    label: shortPeriod(v.startsOn),
                    over: v.over,
                    ratio: v.ratio,
                    status: v.diffMinor === 0
                      ? es.analysis.budgetExact
                      : v.over
                        ? es.analysis.budgetOver(money(v.diffMinor), v.diffPercent)
                        : es.analysis.budgetUnder(money(-v.diffMinor), v.diffPercent),
                  }))}
                />
              </Card>
            </>
          )}

          {/* 5. Transferencias entre personas por período — Barras horizontales */}
          {settlement.data === true && (
            <>
              <SectionTitle>{es.analysis.transfersTitle}</SectionTitle>
              {transfers.length === 0 ? <Empty>{es.analysis.transfersEmpty}</Empty> : (
                <Card>
                  {transfers.map((period) => (
                    <Fragment key={period.cycleId}>
                      <Help>{fullPeriod(period)}</Help>
                      {period.transfers.map((t) => (
                        <BarRow
                          key={`${period.cycleId}-${t.fromId}-${t.toId}`}
                          label={es.analysis.transferPair(nameOf(t.fromId), nameOf(t.toId))}
                          detail={`${t.percentOfPeriod} %`}
                          amount={money(t.amountMinor)}
                          ratio={t.ratio}
                        />
                      ))}
                    </Fragment>
                  ))}
                </Card>
              )}
            </>
          )}
        </>
      )}
    </Screen>
  );
}
