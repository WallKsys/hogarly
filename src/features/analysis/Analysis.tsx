import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { categoryBreakdown, currenciesForMode, periodHistory, type AnalysisMode } from '@/domain/analysis';
import { analysisKey, fetchAnalysisExpenses } from '@/features/analysis/api';
import { useSession } from '@/features/auth/SessionProvider';
import { useRoster } from '@/features/balances/useRoster';
import { cyclesKey, fetchCycles, fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { budgetKey, fetchBudget } from '@/features/home/api';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { es } from '@/i18n/es';
import { formatDate, formatDayMonth, formatMoney } from '@/i18n/format';
import { BarRow } from '@/ui/BarList';
import { CategoryMark } from '@/ui/CategoryMark';
import { BigFigure, Card, Chips, Circle, Empty, Help, LinkButton, Screen, SectionTitle, Segmented } from '@/ui/controls';
import { PeriodSwitcher } from '@/ui/PeriodSwitcher';
import { QueryStatus } from '@/ui/QueryStatus';
import { useTheme } from '@/ui/theme';
import { useRefresh } from '@/ui/useRefresh';

const MODES = [
  { value: 'common', label: es.analysis.common },
  { value: 'mine', label: es.analysis.mine },
] as const;

const HISTORY_COUNT = 6;

/** Barras por categoría (5 y "más") y últimos seis períodos contra el tope actual. */
export function Analysis() {
  const { userId } = useSession();
  const { me } = useRoster();
  const { colors } = useTheme();
  const refresh = useRefresh();

  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const cycles = useQuery({ queryKey: cyclesKey(userId), queryFn: fetchCycles });
  const budget = useQuery({ queryKey: budgetKey(userId), queryFn: fetchBudget });
  const categories = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });

  const [mode, setMode] = useState<AnalysisMode>('common');
  const [pickedCycleId, setPickedCycleId] = useState<string | null>(null);
  const [pickedCurrency, setPickedCurrency] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const list = cycles.data ?? [];
  const current = list.find((c) => info.data && c.startsOn <= info.data.today && info.data.today <= c.endsOn) ?? list.at(-1);
  const cycle = list.find((c) => c.id === pickedCycleId) ?? current;
  const index = cycle ? list.indexOf(cycle) : -1;
  const windowCycles = index >= 0 ? list.slice(Math.max(0, index - HISTORY_COUNT + 1), index + 1) : [];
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

  if (!cycle) {
    return (
      <Screen tab title={es.analysis.tab} refresh={refresh}>
        <Empty>{es.analysis.emptyHistory}</Empty>
      </Screen>
    );
  }

  const allExpenses = expenses.data ?? [];
  const periodExpenses = allExpenses.filter((e) => e.cycleId === cycle.id);
  const currencies = currenciesForMode(allExpenses, activeMode, myId, info.data.currencyCode);
  const currency = pickedCurrency !== null && currencies.includes(pickedCurrency) ? pickedCurrency : currencies[0]!;
  const money = (minor: number) => formatMoney(minor, currency);

  const breakdown = categoryBreakdown(periodExpenses, activeMode, myId, currency);
  const topMax = breakdown.top[0]?.amountMinor ?? 0;
  const budgetMinor = activeMode === 'common' && budget.data && budget.data.currencyCode === currency ? budget.data.amountMinor : null;
  const history = periodHistory(windowCycles, allExpenses, activeMode, myId, currency, budgetMinor, HISTORY_COUNT);

  const categoryOf = (id: string, name: string) => categories.data?.find((c) => c.id === id) ?? { name };

  return (
    <Screen tab title={es.analysis.tab} refresh={refresh}>
      {settlement.data !== false && (
        <Segmented label={es.analysis.mode} options={MODES} value={activeMode} onChange={(next) => { setMode(next); setExpanded(false); }} />
      )}
      {activeMode === 'mine' && <Help>{es.analysis.mineHelp}</Help>}
      <PeriodSwitcher
        label={`${formatDate(cycle.startsOn)} – ${formatDate(cycle.endsOn)}`}
        {...(index > 0 && { onPrevious: () => { setPickedCycleId(list[index - 1]!.id); setExpanded(false); } })}
        {...(index < list.length - 1 && { onNext: () => { setPickedCycleId(list[index + 1]!.id); setExpanded(false); } })}
      />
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
          <SectionTitle>{es.analysis.byCategory}</SectionTitle>
          {breakdown.top.length === 0 ? <Empty>{es.analysis.emptyPeriod}</Empty> : (
            <Card>
              <BigFigure label={es.analysis.total} value={money(breakdown.netTotalMinor)} />
              {breakdown.top.map((cat) => (
                <BarRow
                  key={cat.categoryId}
                  label={cat.categoryName}
                  detail={`${cat.percent} %`}
                  amount={money(cat.amountMinor)}
                  ratio={topMax > 0 ? cat.amountMinor / topMax : 0}
                  leading={<Circle><CategoryMark category={categoryOf(cat.categoryId, cat.categoryName)} color={colors.accent} /></Circle>}
                />
              ))}
              {breakdown.rest.length > 0 && !expanded && (
                <BarRow
                  label={es.analysis.more(breakdown.rest.length)}
                  detail={`${breakdown.restPercent} %`}
                  amount={money(breakdown.restMinor)}
                  ratio={topMax > 0 ? Math.min(1, breakdown.restMinor / topMax) : 0}
                  onPress={() => setExpanded(true)}
                />
              )}
              {breakdown.rest.length > 0 && expanded && (
                <>
                  {breakdown.rest.map((cat) => (
                    <BarRow
                      key={cat.categoryId}
                      label={cat.categoryName}
                      detail={`${cat.percent} %`}
                      amount={money(cat.amountMinor)}
                      ratio={topMax > 0 ? cat.amountMinor / topMax : 0}
                      leading={<Circle><CategoryMark category={categoryOf(cat.categoryId, cat.categoryName)} color={colors.accent} /></Circle>}
                    />
                  ))}
                  <LinkButton label={es.analysis.less} onPress={() => setExpanded(false)} />
                </>
              )}
            </Card>
          )}

          <SectionTitle>{es.analysis.lastPeriods}</SectionTitle>
          <Card>
            {budgetMinor !== null && <Help>{es.analysis.budgetRef(money(budgetMinor))}</Help>}
            {history.items.map((item) => (
              <BarRow
                key={item.cycleId}
                label={`${formatDayMonth(item.startsOn)} – ${formatDayMonth(item.endsOn)}`}
                amount={money(item.amountMinor)}
                ratio={item.ratio}
                markerRatio={history.budgetRatio}
                danger={item.overBudget}
              />
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
