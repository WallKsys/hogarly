import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  budgetVariance, categoryAlerts, categoryBreakdown, categoryComparison, currenciesForMode, periodTotals,
  transfersByPeriod, transfersSummary, type AnalysisMode,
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
import { CategoryAlertRow, DivergingBarChart, DonutChart, PeriodCardHeader, StatCard, StatRow, VerticalBarChart } from '@/ui/Charts';
import { Card, Chips, ChoiceList, Empty, Group, Help, LinkButton, Screen, SectionTitle, Segmented } from '@/ui/controls';
import { PeriodSwitcher } from '@/ui/PeriodSwitcher';
import { QueryStatus } from '@/ui/QueryStatus';
import { SheetRow } from '@/ui/Sheet';
import { useTheme } from '@/ui/theme';
import { useRefresh } from '@/ui/useRefresh';

type SubView = 'summary' | 'categories' | 'transfers';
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

/** Análisis dividido en 3 sub-vistas limpias: Resumen, Categorías (torta + alertas vs promedio) y Transferencias. */
export function Analysis() {
  const { userId } = useSession();
  const { me, people } = useRoster();
  const { colors } = useTheme();
  const refresh = useRefresh();

  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const budget = useQuery({ queryKey: budgetKey(userId), queryFn: fetchBudget });
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });

  const [view, setView] = useState<SubView>('summary');
  const [mode, setMode] = useState<AnalysisMode>('common');
  const [range, setRange] = useState<RangeChoice>('12');
  const [customFromId, setCustomFromId] = useState<string | null>(null);
  const [customToId, setCustomToId] = useState<string | null>(null);
  const [pickedCycleId, setPickedCycleId] = useState<string | null>(null);
  const [pickedCurrency, setPickedCurrency] = useState<string | null>(null);
  const [focusedCategoryId, setFocusedCategoryId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const list = cycles.data ?? [];
  const current = list.find((c) => info.data && c.startsOn <= info.data.today && info.data.today <= c.endsOn) ?? list.at(-1);
  const currentIdx = current ? list.indexOf(current) : -1;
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

  const hasSettlement = settlement.data !== false;
  const activeMode: AnalysisMode = hasSettlement ? mode : 'common';
  const activeView: SubView = !hasSettlement && view === 'transfers' ? 'summary' : view;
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

  const totals = periodTotals(windowCycles, allExpenses, activeMode, myId, currency);
  const budgetMinor = activeMode === 'common' && budget.data && budget.data.currencyCode === currency ? budget.data.amountMinor : null;
  const variance = budgetMinor !== null ? budgetVariance(windowCycles, allExpenses, activeMode, myId, currency, budgetMinor) : [];

  const breakdown = categoryBreakdown(periodExpenses, activeMode, myId, currency);
  const alerts = categoryAlerts(windowCycles, selectedCycle.id, allExpenses, activeMode, myId, currency);
  const validFocusedId = focusedCategoryId !== null && alerts.some((a) => a.categoryId === focusedCategoryId) ? focusedCategoryId : null;
  const focusedAlert = validFocusedId !== null ? alerts.find((a) => a.categoryId === validFocusedId) ?? null : null;
  const comparison = validFocusedId !== null
    ? categoryComparison(windowCycles, allExpenses, activeMode, myId, currency, validFocusedId, es.analysis.otherCategories)
    : null;

  const allTransfers = hasSettlement ? transfersByPeriod(windowCycles, allExpenses, currency).filter((p) => p.transfers.length > 0) : [];
  const transfersNewestFirst = [...allTransfers].reverse();
  const transfersTotal = transfersSummary(allTransfers);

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

  const subViews = hasSettlement
    ? [
      { value: 'summary' as const, label: es.analysis.tabSummary },
      { value: 'categories' as const, label: es.analysis.tabCategories },
      { value: 'transfers' as const, label: es.analysis.tabTransfers },
    ]
    : [
      { value: 'summary' as const, label: es.analysis.tabSummary },
      { value: 'categories' as const, label: es.analysis.tabCategories },
    ];

  const rangeLabel = range === '6' ? es.analysis.range6
    : range === '12' ? es.analysis.range12
    : range === 'all' ? es.analysis.rangeAll
    : `${shortPeriod(windowCycles[0]!.startsOn)} – ${shortPeriod(windowCycles.at(-1)!.endsOn)}`;
  const cycleOptions = list.map((c) => ({ value: c.id, label: fullPeriod(c) }));

  return (
    <Screen tab title={es.analysis.tab} refresh={refresh}>
      <Segmented<SubView> label={es.analysis.section} options={subViews} value={activeView} onChange={setView} />

      <Group>
        <SheetRow label={es.analysis.range} value={rangeLabel}>
          {(close) => (
            <ChoiceList<RangeChoice>
              label={es.analysis.range}
              options={RANGES}
              value={range}
              onChange={(next) => {
                setRange(next);
                if (next === 'custom' && list.length > 0) {
                  setCustomFromId((prev) => prev ?? windowCycles[0]!.id);
                  setCustomToId((prev) => prev ?? windowCycles.at(-1)!.id);
                }
                close();
              }}
            />
          )}
        </SheetRow>
        {range === 'custom' && (
          <>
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
          </>
        )}
      </Group>

      {hasSettlement && activeView !== 'transfers' && (
        <Segmented label={es.analysis.mode} options={MODES} value={activeMode} onChange={(next) => { setMode(next); setExpanded(false); setFocusedCategoryId(null); }} />
      )}
      {activeView !== 'transfers' && activeMode === 'mine' && <Help>{es.analysis.mineHelp}</Help>}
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
          {/* SUB-VISTA 1: RESUMEN (KPIs + Totales verticales + Diferencia contra tope verde/rojo) */}
          {activeView === 'summary' && (
            <>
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

              {budgetMinor !== null && (
                <>
                  <SectionTitle>{es.analysis.budgetDiff}</SectionTitle>
                  <Card>
                    <Help>{es.analysis.budgetRef(money(budgetMinor))}</Help>
                    <DivergingBarChart
                      underLabel={es.analysis.budgetUnderLegend}
                      overLabel={es.analysis.budgetOverLegend}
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
            </>
          )}

          {/* SUB-VISTA 2: CATEGORÍAS (Torta del período + Alertas vs promedio + Evolución al tocar) */}
          {activeView === 'categories' && (
            <>
              <PeriodSwitcher
                label={fullPeriod(selectedCycle)}
                {...(selectedIdx > 0 && { onPrevious: () => { setPickedCycleId(windowCycles[selectedIdx - 1]!.id); setExpanded(false); } })}
                {...(selectedIdx < windowCycles.length - 1 && { onNext: () => { setPickedCycleId(windowCycles[selectedIdx + 1]!.id); setExpanded(false); } })}
              />

              <SectionTitle>{es.analysis.byCategory}</SectionTitle>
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

              {alerts.length > 0 && (
                <>
                  <SectionTitle>{es.analysis.categoryAlerts}</SectionTitle>
                  <Help>{es.analysis.categoryAlertsHelp}</Help>
                  <Card>
                    {alerts.map((a) => {
                      const deltaText = a.deltaPercent === null
                        ? es.analysis.alertNew
                        : a.status === 'high'
                          ? es.analysis.alertUp(a.deltaPercent, money(a.averageMinor))
                          : a.status === 'low'
                            ? es.analysis.alertDown(a.deltaPercent, money(a.averageMinor))
                            : es.analysis.alertNormal(money(a.averageMinor));
                      const isSelected = a.categoryId === validFocusedId;
                      return (
                        <CategoryAlertRow
                          key={a.categoryId}
                          label={a.categoryName}
                          amount={money(a.currentMinor)}
                          percent={`${a.percentOfPeriod} %`}
                          deltaText={deltaText}
                          status={a.status}
                          currentRatio={a.currentRatio}
                          averageRatio={a.averageRatio}
                          selected={isSelected}
                          onPress={() => setFocusedCategoryId(isSelected ? null : a.categoryId)}
                        />
                      );
                    })}
                  </Card>
                </>
              )}

              {focusedAlert !== null && comparison !== null && (
                <>
                  <SectionTitle>{es.analysis.categoryEvolution(focusedAlert.categoryName)}</SectionTitle>
                  <Card>
                    <VerticalBarChart
                      referenceRatio={Math.max(focusedAlert.currentMinor, focusedAlert.averageMinor) > 0
                        ? focusedAlert.averageMinor / Math.max(...comparison.single.map((s) => s.amountMinor), focusedAlert.averageMinor, 1)
                        : null}
                      referenceLabel={es.analysis.averageRef(money(focusedAlert.averageMinor))}
                      items={comparison.single.map((s) => ({
                        key: s.cycleId,
                        label: shortPeriod(s.startsOn),
                        amount: shortMoney(s.amountMinor),
                        percent: `${s.percentOfPeriod} %`,
                        ratio: s.ratio,
                        highlight: s.cycleId === selectedCycle.id && focusedAlert.status === 'high',
                      }))}
                    />
                  </Card>
                </>
              )}
            </>
          )}

          {/* SUB-VISTA 3: TRANSFERENCIAS (Acumulado arriba + una tarjeta separada por período) */}
          {activeView === 'transfers' && (
            transfersNewestFirst.length === 0 ? <Empty>{es.analysis.transfersEmpty}</Empty> : (
              <>
                <SectionTitle>{es.analysis.transfersSummary}</SectionTitle>
                <Card>
                  {transfersTotal.map((t) => (
                    <BarRow
                      key={`sum-${t.fromId}-${t.toId}`}
                      label={es.analysis.transferPair(nameOf(t.fromId), nameOf(t.toId))}
                      detail={`${t.percentOfTotal} %`}
                      amount={money(t.amountMinor)}
                      ratio={t.ratio}
                    />
                  ))}
                </Card>

                <SectionTitle>{es.analysis.transfersTitle}</SectionTitle>
                {transfersNewestFirst.map((period) => (
                  <Card key={period.cycleId}>
                    <PeriodCardHeader title={fullPeriod(period)} total={money(period.totalMovedMinor)} />
                    {period.transfers.map((t) => (
                      <BarRow
                        key={`${period.cycleId}-${t.fromId}-${t.toId}`}
                        label={es.analysis.transferPair(nameOf(t.fromId), nameOf(t.toId))}
                        detail={`${t.percentOfPeriod} %`}
                        amount={money(t.amountMinor)}
                        ratio={t.ratio}
                      />
                    ))}
                  </Card>
                ))}
              </>
            )
          )}
        </>
      )}
    </Screen>
  );
}
