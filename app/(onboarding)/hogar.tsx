import { useRouter } from 'expo-router';
import { useState } from 'react';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { draftErrors } from '@/features/household/onboarding';
import { toDraft, useOnboardingForm } from '@/features/household/OnboardingForm';
import { useSearchInvitations } from '@/features/invitations/useMyInvitations';
import { es } from '@/i18n/es';
import { Button, Chips, Field, Help, LinkButton, Screen } from '@/ui/controls';
import { ScreenHelp } from '@/features/help/ScreenHelp';

const VISIBILITIES = [
  { value: 'open', label: es.onboarding.visibilityOpen },
  { value: 'private', label: es.onboarding.visibilityPrivate },
] as const;

export default function HouseholdStep() {
  const router = useRouter();
  const search = useSearchInvitations();
  const { form, update } = useOnboardingForm();
  const [checked, setChecked] = useState(false);
  const { name, displayName, currency } = draftErrors(toDraft(form));
  const errors = checked ? { name, displayName, currency } : {};

  function next() {
    setChecked(true);
    if (!name && !displayName && !currency) router.push('/periodo');
  }

  return (
    <Screen title={es.onboarding.householdTitle} action={<ScreenHelp id="crear-hogar" />}>
      <Field label={es.onboarding.name} value={form.name} onChangeText={(value) => update({ name: value })} maxLength={60} error={errors.name} />
      <Field label={es.onboarding.displayName} value={form.displayName} onChangeText={(value) => update({ displayName: value })} maxLength={40} error={errors.displayName} />
      <Field
        label={es.onboarding.currency}
        value={form.currencyCode}
        onChangeText={(value) => update({ currencyCode: value.toUpperCase() })}
        maxLength={3}
        autoCapitalize="characters"
        error={errors.currency}
      />
      <Help>{es.onboarding.currencyHelp}</Help>
      <Chips<'open' | 'private'> label={es.onboarding.visibility} options={VISIBILITIES} value={form.visibility} onChange={(visibility) => update({ visibility })} />
      <Help>{es.onboarding.visibilityHelp}</Help>
      <Button label={es.onboarding.next} onPress={next} />
      <LinkButton label={es.invitations.search} onPress={search} />
      <SignOutButton />
    </Screen>
  );
}
