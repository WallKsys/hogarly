import { Stack } from 'expo-router';
import { OnboardingFormProvider } from '@/features/household/OnboardingForm';

export default function OnboardingLayout() {
  return (
    <OnboardingFormProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="hogar" />
        <Stack.Screen name="periodo" />
        <Stack.Screen name="miembros" />
      </Stack>
    </OnboardingFormProvider>
  );
}
