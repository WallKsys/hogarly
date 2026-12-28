import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  accountsByPayer, budgetVariance, categoryAlerts, categoryBreakdown, categoryComparison, currenciesForMode,
  pairAccounts, periodAxisLabels, periodTotals, type AnalysisMode,
} from '@/domain/analysis';
import { analysisKey, fetchAnalysisExpenses, fetchHouseholdOpen, openHouseholdKey } from '@/features/analysis/api';
import { useSession } from '@/features/auth/SessionProvider';
import { balancesKey, fetchBalances, fetchTransfers, transfersKey } from '@/features/balances/api';
import { useRoster } from '@/features/balances/useRoster';
import { cyclesKey, fetchCycles, fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { budgetKey, fetchBudget } from '@/features/home/api';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { fetchPayments, paymentsKey } from '@/features/payments/api';
import { es } from '@/i18n/es';
import { formatDate, formatDayMonth, formatMoney, formatShortMoney } from '@/i18n/format';
import {
  AlertBanner, CategoryAlertRow, DivergingBarChart, DonutChart, PeriodCardHeader, StatCard, StatRow,
  TransferPairRow, VerticalBarChart,
} from '@/ui/Charts';
import { Card, Chips, ChoiceList, Empty, Group, Help, LinkButton, Screen, SectionTitle, Segmented } from '@/ui/controls';
import { PeriodSwitcher } from '@/ui/PeriodSwitcher';
import { QueryStatus } from '@/ui/QueryStatus';
import { SheetRow } from '@/ui/Sheet';
import { useTheme } from '@/ui/theme';
import { useRefresh } from '@/features/recurring/useRefresh';
import { ScreenHelp } from '@/features/help/ScreenHelp';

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

const VARIANCE_PREVIEW = 6;

/** Análisis en 3 sub-vistas: Resumen, Categorías (torta + alertas vs promedio) y Transferencias (por persona). */
export function Analysis() {
  const { userId } = useSession();
  const { me, people } = useRoster();
  const { colors } = useTheme();
  const refresh = useRefresh();

  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const budget = useQuery({ queryKey: budgetKey(userId), queryFn: fetchBudget });
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });
  const open = useQuery({ queryKey: openHouseholdKey(userId), queryFn: fetchHouseholdOpen });

  const [view, setView] = useState<SubView>('summary');
  const [mode, setMode] = useState<AnalysisMode>('common');
  const [range, setRange] = useState<RangeChoice>('12');
  const [customFromId, setCustomFromId] = useState<string | null>(null);
  const [customToId, setCustomToId] = useState<string | null>(null);
  const [pickedCycleId, setPickedCycleId] = useState<string | null>(null);
  const [pickedCurrency, setPickedCurrency] = useState<string | null>(null);
  const [focusedCategoryId, setFocusedCategoryId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [showAllVariance, setShowAllVariance] = useState(false);
  const [openPair, setOpenPair] = useState<string | null>(null);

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
  // Las cuentas entre personas miran desde el primer período elegido hasta hoy: lo que vino después
  // del rango también se cubre con lo que falta. Los que no empezaron no cuentan, como en Saldos.
  const started = list.filter((c) => info.data && c.startsOn <= info.data.today && c.seq >= (windowCycles[0]?.seq ?? 0));
  const fetchIds = [...new Set([...windowIds, ...started.map((c) => c.id)])];

  const expenses = useQuery({
    queryKey: analysisKey(userId, fetchIds),
    queryFn: () => fetchAnalysisExpenses(fetchIds),
    enabled: windowIds.length > 0,
  });

  const hasSettlement = settlement.data !== false;
  const activeMode: AnalysisMode = hasSettlement ? mode : 'common';
  const activeView: SubView = !hasSettlement && view === 'transfers' ? 'summary' : view;
  const myId = me?.id ?? null;

  // Lo que se debe hoy, con las mismas consultas que Saldos. En un hogar con algo privado, solo lo propio.
  const inTransfers = activeView === 'transfers';
  const householdDebts = useQuery({ queryKey: transfersKey(userId), queryFn: fetchTransfers, enabled: inTransfers && open.data === true });
  const myDebts = useQuery({ queryKey: balancesKey(userId, null), queryFn: () => fetchBalances(null), enabled: inTransfers && open.data === false });
  const payments = useQuery({ queryKey: paymentsKey(userId), queryFn: fetchPayments, enabled: inTransfers });
  const debts = open.data === true ? householdDebts.data
    : open.data === false && myId !== null
      ? myDebts.data?.map((b) => ({ debtorId: myId, creditorId: b.otherId, owedMinor: b.owedMinor, currencyCode: b.currencyCode }))
      : undefined;

  if (!info.data || !cycles.data) {
    return (
      <Screen tab title={es.analysis.tab} action={<ScreenHelp id="analisis" />} refresh={refresh}>
        <QueryStatus query={info.data ? cycles : info} />
      </Screen>
    );
  }

  if (windowCycles.length === 0) {
    return (
      <Screen tab title={es.analysis.tab} action={<ScreenHelp id="analisis" />} refresh={refresh}>
        <Empty>{es.analysis.emptyHistory}</Empty>
      </Screen>
    );
  }

  const selectedCycle = windowCycles.find((c) => c.id === pickedCycleId) ?? windowCycles.at(-1)!;
  const selectedIdx = windowCycles.indexOf(selectedCycle);
  const fetched = expenses.data ?? [];
  const allExpenses = fetched.filter((e) => windowIds.includes(e.cycleId));
  const periodExpenses = allExpenses.filter((e) => e.cycleId === selectedCycle.id);

  // En Transferencias cuentan las monedas en las que alguien le debe o le debió a otro.
  const debtCurrencies = [...new Set([
    ...allExpenses.filter((e) => e.shares.some((s) => s.memberId !== e.paidById)).map((e) => e.currencyCode),
    ...(debts ?? []).map((d) => d.currencyCode),
  ])].sort((a, b) => Number(b === info.data.currencyCode) - Number(a === info.data.currencyCode) || a.localeCompare(b));
  const currencies = inTransfers
    ? (debtCurrencies.length > 0 ? debtCurrencies : [info.data.currencyCode])
    : currenciesForMode(allExpenses, activeMode, myId, info.data.currencyCode);
  const currency = pickedCurrency !== null && currencies.includes(pickedCurrency) ? pickedCurrency : currencies[0]!;
  const money = (minor: number) => formatMoney(minor, currency);
  const shortMoney = (minor: number) => formatShortMoney(minor, currency);
  const shortPeriod = (startsOn: string) => formatDayMonth(startsOn);
  const fullPeriod = (c: { startsOn: string; endsOn: string }) => `${formatDate(c.startsOn)} – ${formatDate(c.endsOn)}`;
  const colorAt = (idx: number) => colors.chart[idx % colors.chart.length]!;
  const nameOf = (id: string) => people.find((m) => m.id === id)?.name ?? es.balances.exMember;
  const axis = periodAxisLabels(windowCycles);

  const totals = periodTotals(windowCycles, allExpenses, activeMode, myId, currency);
  const budgetMinor = activeMode === 'common' && budget.data && budget.data.currencyCode === currency ? budget.data.amountMinor : null;
  const varianceAsc = budgetMinor !== null ? budgetVariance(windowCycles, allExpenses, activeMode, myId, currency, budgetMinor) : [];
  const varianceDesc = [...varianceAsc].reverse();
  const visibleVariance = showAllVariance ? varianceDesc : varianceDesc.slice(0, VARIANCE_PREVIEW);

  const breakdown = categoryBreakdown(periodExpenses, activeMode, myId, currency);
  const alerts = categoryAlerts(windowCycles, selectedCycle.id, allExpenses, activeMode, myId, currency);
  const highAlerts = alerts.filter((a) => a.status === 'high');
  const validFocusedId = focusedCategoryId !== null && alerts.some((a) => a.categoryId === focusedCategoryId) ? focusedCategoryId : null;
  const focusedAlert = validFocusedId !== null ? alerts.find((a) => a.categoryId === validFocusedId) ?? null : null;
  const comparison = validFocusedId !== null
    ? categoryComparison(windowCycles, allExpenses, activeMode, myId, currency, validFocusedId, es.analysis.otherCategories)
    : null;

  const accounts = debts === undefined ? [] : pairAccounts(
    started, new Set(windowIds), fetched.filter((e) => e.currencyCode === currency),
    debts.filter((d) => d.currencyCode === currency), open.data === true ? null : myId,
  );
  const payerGroups = accountsByPayer(accounts, myId, nameOf);
  const pendingOf = (fromId: string, toId: string) => (payments.data ?? [])
    .filter((p) => p.status === 'pending' && p.fromId === fromId && p.toId === toId && p.currencyCode === currency)
    .reduce((sum, p) => sum + p.amountMinor, 0);

  const donutSlices = [
    ...breakdown.top.map((cat, i) => ({
      key: cat.categoryId,
      label: cat.categoryName,
      category: { name: cat.categoryName, icon: cat.categoryIcon },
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
      category: { name: cat.categoryName, icon: cat.categoryIcon },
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

  // Arma encabezados de año para "Diferencia contra el tope" (más reciente primero)
  let lastVarianceYear: string | null = null;
  const varianceRows = visibleVariance.map((v) => {
    const year = v.startsOn.slice(0, 4);
    const yearHeader = year !== lastVarianceYear ? year : undefined;
    lastVarianceYear = year;
    const labelIdx = windowCycles.findIndex((c) => c.id === v.cycleId);
    const label = labelIdx >= 0 ? axis[labelIdx]!.monthLabel : shortPeriod(v.startsOn);
    return {
      key: v.cycleId,
      label,
      ...(yearHeader !== undefined && { yearHeader }),
      over: v.over,
      ratio: v.ratio,
      status: v.diffMinor === 0
        ? es.analysis.budgetExact
        : v.over
          ? es.analysis.budgetOver(money(v.diffMinor), v.diffPercent)
          : es.analysis.budgetUnder(money(-v.diffMinor), v.diffPercent),
    };
  });

  return (
    <Screen tab title={es.analysis.tab} action={<ScreenHelp id="analisis" />} refresh={refresh}>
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
                setShowAllVariance(false);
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
          {/* SUB-VISTA 1: RESUMEN */}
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
                  items={totals.items.map((item, i) => ({
                    key: item.cycleId,
                    label: axis[i]!.monthLabel,
                    yearLabel: axis[i]!.yearLabel,
                    yearChange: axis[i]!.yearChange,
                    amount: shortMoney(item.amountMinor),
                    percent: `${item.percentOfTotal} %`,
                    ratio: item.ratio,
                    highlight: budgetMinor !== null && item.amountMinor >= budgetMinor,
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
                      items={varianceRows}
                    />
                    {varianceDesc.length > VARIANCE_PREVIEW && (
                      <LinkButton
                        label={showAllVariance ? es.analysis.showLessPeriods : es.analysis.showAllPeriods(varianceDesc.length)}
                        onPress={() => setShowAllVariance((prev) => !prev)}
                      />
                    )}
                  </Card>
                </>
              )}
            </>
          )}

          {/* SUB-VISTA 2: CATEGORÍAS */}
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
                  <AlertBanner
                    tone={highAlerts.length > 0 ? 'warn' : 'ok'}
                    lines={highAlerts.length > 0
                      ? highAlerts.slice(0, 3).map((a) => (
                        a.multiple !== null && a.averageMinor > 0
                          ? es.analysis.alertBannerLine(a.categoryName, money(a.currentMinor), String(a.multiple).replace('.', ','), money(a.averageMinor))
                          : es.analysis.alertBannerNew(a.categoryName, money(a.currentMinor))
                      ))
                      : [es.analysis.alertBannerOk]}
                  />
                  <Help>{es.analysis.categoryAlertsHelp}</Help>
                  <Card>
                    {alerts.map((a) => {
                      const badge = a.deltaPercent === null
                        ? es.analysis.alertBadgeNew
                        : a.status === 'high'
                          ? es.analysis.alertBadgeUp(a.deltaPercent)
                          : a.status === 'low'
                            ? es.analysis.alertBadgeDown(a.deltaPercent)
                            : es.analysis.alertBadgeNormal;
                      const subtitle = a.averageMinor > 0
                        ? es.analysis.alertSubtitle(money(a.averageMinor), a.percentOfPeriod)
                        : es.analysis.alertSubtitleNew(a.percentOfPeriod);
                      const isSelected = a.categoryId === validFocusedId;
                      return (
                        <CategoryAlertRow
                          key={a.categoryId}
                          label={a.categoryName}
                          subtitle={subtitle}
                          amount={money(a.currentMinor)}
                          badge={badge}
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
                      items={comparison.single.map((s, i) => ({
                        key: s.cycleId,
                        label: axis[i]!.monthLabel,
                        yearLabel: axis[i]!.yearLabel,
                        yearChange: axis[i]!.yearChange,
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

          {/* SUB-VISTA 3: TRANSFERENCIAS (agrupadas por quien paga: la persona logueada primero) */}
          {activeView === 'transfers' && (debts === undefined || !payments.data ? (
            <QueryStatus query={open.data === undefined ? open : debts === undefined ? (open.data ? householdDebts : myDebts) : payments} />
          ) : (
            <>
              {open.data === false && <Help>{es.analysis.transfersOnlyMine}</Help>}
              {payerGroups.length === 0 ? <Empty>{es.analysis.transfersEmpty}</Empty> : (
                <>
                  <SectionTitle>{es.analysis.transfersByPersonTitle}</SectionTitle>
                  <Help>{es.analysis.transfersByPersonHelp}</Help>
                  {payerGroups.map((group) => (
                    <Card key={group.fromId}>
                      <PeriodCardHeader
                        title={group.fromId === myId ? es.analysis.transfersMeSuffix(nameOf(group.fromId)) : nameOf(group.fromId)}
                        total={money(group.dueMinor)}
                      />
                      {group.recipients.map((account) => {
                        const pairKey = `${account.fromId}->${account.toId}`;
                        const pending = pendingOf(account.fromId, account.toId);
                        return (
                          <TransferPairRow
                            key={pairKey}
                            recipient={nameOf(account.toId)}
                            amount={es.analysis.transfersDue(money(account.dueMinor))}
                            notes={[
                              ...(account.chargedMinor > 0
                                ? [es.analysis.transfersSummary(money(account.chargedMinor), money(account.settledMinor))] : []),
                              ...(pending > 0 ? [es.analysis.transfersPending(money(pending))] : []),
                            ]}
                            expanded={openPair === pairKey}
                            onToggle={() => setOpenPair((prev) => (prev === pairKey ? null : pairKey))}
                            periods={[
                              ...account.periods.map((p) => ({
                                key: p.cycleId,
                                label: fullPeriod(p),
                                detail: p.chargedMinor > 0
                                  ? es.analysis.transfersPeriod(money(p.chargedMinor), money(p.dueMinor))
                                  : es.analysis.transfersPeriodBack(money(-p.chargedMinor)),
                              })),
                              ...(account.outsideMinor > 0
                                ? [{ key: 'outside', label: es.analysis.transfersOutside, detail: es.analysis.transfersDue(money(account.outsideMinor)) }] : []),
                            ]}
                          />
                        );
                      })}
                    </Card>
                  ))}
                </>
              )}
            </>
          ))}
        </>
      )}
    </Screen>
  );
}
