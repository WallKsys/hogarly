import { Stack } from 'expo-router';
import { guardScreenIn } from '@/ui/Crashed';

export default function SettingsLayout() {
  return <Stack screenOptions={{ headerShown: false }} screenLayout={guardScreenIn('configuracion')} />;
}
