import { useState } from 'react';
import { ExpenseList } from '@/features/expenses/ExpenseList';
import { OutboxBanner } from '@/features/outbox/OutboxBanner';
import { RecurringList } from '@/features/recurring/RecurringList';
import { useSyncRecurring } from '@/features/recurring/useSyncRecurring';
import { es } from '@/i18n/es';
import { Screen, Segmented } from '@/ui/controls';
import { useRefresh } from '@/ui/useRefresh';

const VIEWS = [
  { value: 'movements', label: es.recurring.movements },
  { value: 'recurring', label: es.recurring.tab },
] as const;

export default function Gastos() {
  const [view, setView] = useState<'movements' | 'recurring'>('movements');
  useSyncRecurring();
  const refresh = useRefresh();
  return (
    <Screen tab title={es.expenses.tab} refresh={refresh}>
      <OutboxBanner />
      <Segmented label={es.recurring.view} options={VIEWS} value={view} onChange={setView} />
      {view === 'movements' ? <ExpenseList /> : <RecurringList />}
    </Screen>
  );
}
