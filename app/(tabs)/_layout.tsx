import { Tabs } from 'expo-router';
import { es } from '@/i18n/es';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: es.home.tab }} />
    </Tabs>
  );
}
