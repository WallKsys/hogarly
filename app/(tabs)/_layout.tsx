import { router, Tabs } from 'expo-router';
import { es } from '@/i18n/es';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: es.home.tab }} />
      <Tabs.Screen name="gastos" options={{ title: es.expenses.tab }} />
      <Tabs.Screen
        name="nuevo"
        options={{ title: '+' }}
        listeners={{ tabPress: (event) => { event.preventDefault(); router.push('/carga'); } }}
      />
    </Tabs>
  );
}
