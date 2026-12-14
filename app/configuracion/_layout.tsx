import { Stack } from 'expo-router';
import { guardScreen } from '@/ui/Crashed';

export default function SettingsLayout() {
  return <Stack screenOptions={{ headerShown: false }} screenLayout={guardScreen} />;
}
