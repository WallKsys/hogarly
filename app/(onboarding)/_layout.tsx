import { Stack } from 'expo-router';
import { OnboardingFormProvider } from '@/features/household/OnboardingForm';
import { guardScreen } from '@/ui/Crashed';

export default function OnboardingLayout() {
  return (
    <OnboardingFormProvider>
      <Stack screenOptions={{ headerShown: false }} screenLayout={guardScreen}>
        <Stack.Screen name="hogar" />
        <Stack.Screen name="periodo" />
        <Stack.Screen name="miembros" />
      </Stack>
    </OnboardingFormProvider>
  );
}
