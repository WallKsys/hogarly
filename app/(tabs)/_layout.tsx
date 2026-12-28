import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { es } from '@/i18n/es';
import { guardScreenIn } from '@/ui/Crashed';
import { Icon, type IconName } from '@/ui/Icon';
import { LoadButton } from '@/ui/LoadButton';
import { useTheme } from '@/ui/theme';

const icon = (name: IconName) => ({ color }: { color: unknown }) => <Icon name={name} color={color as string} />;

export default function TabsLayout() {
  const { userId } = useSession();
  const { colors } = useTheme();
  // Saldos solo si el hogar divide gastos. Mientras no se sabe, no se ofrece.
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });
  return (
    <Tabs screenLayout={guardScreenIn('(tabs)')} screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.accent,
      tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { backgroundColor: colors.card, borderTopWidth: 0, elevation: 8 },
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    }}
    >
      <Tabs.Screen name="index" options={{ title: es.home.tab, tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="gastos" options={{ title: es.expenses.tab, tabBarIcon: icon('format-list-bulleted') }} />
      <Tabs.Screen name="nuevo" options={{ title: es.nav.load, tabBarItemStyle: { flex: 1.3 }, tabBarButton: () => <LoadButton /> }} />
      <Tabs.Screen name="saldos" options={{ title: es.balances.tab, tabBarIcon: icon('swap-horizontal'), href: settlement.data === true ? undefined : null }} />
      <Tabs.Screen name="analisis" options={{ title: es.analysis.tab, tabBarIcon: icon('chart-bar') }} />
    </Tabs>
  );
}
