import { useQuery } from '@tanstack/react-query';
import { router, Tabs } from 'expo-router';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { es } from '@/i18n/es';

export default function TabsLayout() {
  const { userId } = useSession();
  // Saldos solo si el hogar divide gastos. Mientras no se sabe, no se ofrece.
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: es.home.tab }} />
      <Tabs.Screen name="gastos" options={{ title: es.expenses.tab }} />
      <Tabs.Screen
        name="nuevo"
        options={{ title: '+' }}
        listeners={{ tabPress: (event) => { event.preventDefault(); router.push('/carga'); } }}
      />
      <Tabs.Screen name="saldos" options={{ title: es.balances.tab, href: settlement.data === true ? undefined : null }} />
    </Tabs>
  );
}
