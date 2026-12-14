import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { DEFAULT_THRESHOLDS, parseThresholds, type Budget } from '@/domain/budget';
import { currencyExponent } from '@/domain/currencies';
import { formatAmount, parseAmount } from '@/domain/purchase';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { budgetKey, fetchBudget, saveBudget } from '@/features/home/api';
import { CurrencyAmountField } from '@/features/household/CurrencyAmountField';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { Button, ErrorText, Field, Help, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';
import { InfoButton } from '@/ui/InfoButton';
import { ScreenHelp } from '@/features/help/ScreenHelp';

function BudgetForm({ budget, homeCurrency }: { budget: Budget | null; homeCurrency: string }) {
  const router = useRouter();
  const written = (code: string) => budget && code === budget.currencyCode
    ? formatAmount(budget.amountMinor, currencyExponent(code) ?? 2) : '';
  const [currency, setCurrency] = useState(budget?.currencyCode ?? homeCurrency);
  const [text, setText] = useState(() => written(currency));
  const save = useSave(saveBudget, () => router.back());
  const amountMinor = parseAmount(text, currencyExponent(currency) ?? 2);
  const saved = budget?.thresholds ?? DEFAULT_THRESHOLDS;
  const [percents, setPercents] = useState(saved.join(', '));
  const thresholds = parseThresholds(percents);
  const changed = budget === null || currency !== budget.currencyCode || amountMinor !== budget.amountMinor
    || thresholds?.join() !== saved.join();

  function changeCurrency(code: string) {
    if (code === currency) return;
    // El número del tope no pasa de una moneda a otra; uno que todavía no existe se conserva.
    if (budget) setText(written(code));
    setCurrency(code);
  }

  return (
    <>
      <CurrencyAmountField
        label={es.budget.amount} value={text} onChangeText={setText} currency={currency} onCurrency={changeCurrency}
        error={text !== '' && !amountMinor ? es.expenses.amountInvalid : undefined}
      />
      <Field
        label={es.budget.thresholds} value={percents} onChangeText={setPercents} keyboardType="decimal-pad" maxLength={30}
        info={<InfoButton title={es.budget.thresholds} text={es.budget.thresholdsHelp} />}
        {...(thresholds === null && { error: es.budget.thresholdsInvalid })}
      />
      <ErrorText>{errorText(save.error)}</ErrorText>
      <Button
        label={es.settings.save} disabled={!amountMinor || !thresholds || !changed || save.isPending}
        onPress={() => amountMinor && thresholds && save.mutate({ amountMinor, currencyCode: currency, thresholds })}
      />
    </>
  );
}

/** Configuración → El hogar → Tope. */
export function BudgetScreen() {
  const { userId } = useSession();
  const { query, isAdmin } = useMembers();
  const budget = useQuery({ queryKey: budgetKey(userId), queryFn: fetchBudget });
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  return (
    <Screen back title={es.budget.title} action={<ScreenHelp id="tope" />}>
      {!query.data ? <QueryStatus query={query} />
        : !isAdmin ? <Help>{es.members.unavailable}</Help>
        : budget.data !== undefined && info.data ? <BudgetForm budget={budget.data} homeCurrency={info.data.currencyCode} />
        : <QueryStatus query={budget.data === undefined ? budget : info} />}
    </Screen>
  );
}
