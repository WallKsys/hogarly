import type { ReactNode } from 'react';
import type { BudgetSummary } from '@/domain/budget';
import type { LocalDate } from '@/domain/dateRule';
import { es } from '@/i18n/es';
import { formatDayMonth, formatMoney } from '@/i18n/format';
import { Hero, HeroBar, HeroLine, HeroLink } from '@/ui/Hero';

/** El bloque de arriba de Inicio: cuánto queda del tope, con su barra. `totalMinor` null: no hay tope. */
export function BudgetHero({ title, summary, totalMinor, periodEnd, ended = false, onSetBudget, action }: {
  title: string; summary: BudgetSummary; totalMinor: number | null; periodEnd: LocalDate; action: ReactNode;
  /** El período ya terminó (se ve lo último leído): no hay plata que "quede". */
  ended?: boolean;
  /** Solo para quien puede ponerlo. */
  onSetBudget?: (() => void) | undefined;
}) {
  const money = (minor: number) => formatMoney(minor, summary.currencyCode);
  const { overMinor, willOverMinor, spentShare, committedShare } = summary;
  const [figure, caption] = ended ? [summary.spentMinor, es.home.spentEnded(formatDayMonth(periodEnd))]
    : totalMinor === null ? [summary.spentMinor, es.home.spent]
    : overMinor > 0 ? [overMinor, es.home.over]
    : willOverMinor > 0 ? [willOverMinor, es.home.willOver]
    : [summary.leftMinor, es.home.leftUntil(formatDayMonth(periodEnd))];

  // Hacia abajo: no dice 75 % ni 100 % antes de que el color cambie.
  const used = totalMinor === null ? null : Math.max(Math.floor((summary.spentMinor * 100) / totalMinor), 0);
  const lead = used === null ? undefined : overMinor > 0 ? es.home.overUsed(used) : es.home.used(used);

  return (
    <Hero title={title} {...(lead !== undefined && { lead })} figure={money(figure)} caption={caption} action={action} tone={summary.tone}>
      {totalMinor !== null && (
        <>
          <HeroBar label={es.home.barLabel(Math.round(spentShare * 100), Math.round(committedShare * 100))} filled={spentShare} faded={committedShare} />
          <HeroLine text={es.home.spentOf(money(summary.spentMinor))} end={es.home.budgetOf(money(totalMinor))} />
          {summary.committedMinor > 0 && <HeroLine text={es.home.committed(money(summary.committedMinor))} />}
        </>
      )}
      {totalMinor === null && onSetBudget && <HeroLink label={es.home.setBudget} onPress={onSetBudget} />}
      {summary.others.map((o) => <HeroLine key={o.currencyCode} text={es.home.otherSpent(formatMoney(o.spentMinor, o.currencyCode))} />)}
    </Hero>
  );
}
