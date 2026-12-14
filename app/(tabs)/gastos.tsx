import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { ExpenseList } from '@/features/expenses/ExpenseList';
import { OutboxBanner } from '@/features/outbox/OutboxBanner';
import { RecurringList } from '@/features/recurring/RecurringList';
import { useSyncRecurring } from '@/features/recurring/useSyncRecurring';
import { es } from '@/i18n/es';
import { Screen, Segmented } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';
import { useRefresh } from '@/features/recurring/useRefresh';
import { ScreenHelp } from '@/features/help/ScreenHelp';

const VIEWS = [
  { value: 'movements', label: es.recurring.movements },
  { value: 'recurring', label: es.recurring.tab },
] as const;

export default function Gastos() {
  const router = useRouter();
  const styles = useStyles();
  const { colors } = useTheme();
  const [view, setView] = useState<'movements' | 'recurring'>('movements');
  useSyncRecurring();
  const refresh = useRefresh();
  const search = (
    <Pressable accessibilityRole="button" accessibilityLabel={es.search.action} onPress={() => router.push('/buscar')} style={styles.action}>
      <Icon name="magnify" size={22} color={colors.accent} />
    </Pressable>
  );
  return (
    <Screen tab title={es.expenses.tab} action={<>{search}<ScreenHelp id="gastos" /></>} refresh={refresh}>
      <OutboxBanner />
      <Segmented label={es.recurring.view} options={VIEWS} value={view} onChange={setView} />
      {view === 'movements' ? <ExpenseList /> : <RecurringList />}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  action: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
}));
