import { Stack } from 'expo-router';
import { OnboardingFormProvider } from '@/features/household/OnboardingForm';
import { guardScreenIn } from '@/ui/Crashed';

export default function OnboardingLayout() {
  return (
    <OnboardingFormProvider>
      <Stack screenOptions={{ headerShown: false }} screenLayout={guardScreenIn('(onboarding)')}>
        <Stack.Screen name="hogar" />
        <Stack.Screen name="periodo" />
        <Stack.Screen name="miembros" />
      </Stack>
    </OnboardingFormProvider>
  );
}
