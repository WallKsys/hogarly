import { useMutation, useQueryClient } from '@tanstack/react-query';
import { View } from 'react-native';
import { useSession } from '@/features/auth/SessionProvider';
import { createHousehold } from '@/features/household/api';
import { draftErrors } from '@/features/household/onboarding';
import { toDraft, useOnboardingForm } from '@/features/household/OnboardingForm';
import { myHouseholdKey } from '@/features/household/useMyHousehold';
import { es } from '@/i18n/es';
import { Button, ErrorText, Field, Help, LinkButton, Screen } from '@/ui/controls';
import { SplitEditor } from '@/ui/SplitEditor';

const ME = 'me';

export default function MembersStep() {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  const { form, update } = useOnboardingForm();
  const create = useMutation({
    mutationFn: createHousehold,
    onSuccess: async (householdId) => {
      // Una lectura anterior que llegue tarde diría que todavía no hay hogar.
      await queryClient.cancelQueries({ queryKey: myHouseholdKey(userId) });
      queryClient.setQueryData(myHouseholdKey(userId), householdId);
    },
  });

  const draft = toDraft(form);
  const membersError = draftErrors(draft).members;

  const updateOther = (id: string, change: Partial<(typeof form.others)[number]>) =>
    update({ others: form.others.map((other) => (other.id === id ? { ...other, ...change } : other)) });

  const add = () =>
    update({ others: [...form.others, { id: Math.random().toString(36), name: '', participates: true, percentText: '0' }] });

  return (
    <Screen title={es.onboarding.membersTitle}>
      <Help>{es.onboarding.membersHelp}</Help>
      {form.others.map((other) => (
        <View key={other.id}>
          <Field label={es.onboarding.memberName} value={other.name} onChangeText={(name) => updateOther(other.id, { name })} maxLength={40} />
          <LinkButton label={es.onboarding.removeMember} onPress={() => update({ others: form.others.filter((o) => o.id !== other.id) })} />
        </View>
      ))}
      <LinkButton label={es.onboarding.addMember} onPress={add} />
      <ErrorText>{membersError}</ErrorText>
      {form.others.length === 0 ? (
        <>
          <Help>{es.split.alone}</Help>
          <Button label={es.onboarding.create} disabled={create.isPending} onPress={() => create.mutate(draft)} />
        </>
      ) : (
        <SplitEditor
          basis={form.basis}
          rows={[
            { ...form.me, id: ME, label: form.displayName.trim() || es.onboarding.me },
            ...form.others.map((other) => ({ ...other, label: other.name.trim() || es.onboarding.unnamed })),
          ]}
          busy={create.isPending || membersError !== undefined}
          continueLabel={es.onboarding.create}
          onBasisChange={(basis) => update({ basis })}
          onRowChange={(id, change) => (id === ME ? update({ me: { ...form.me, ...change } }) : updateOther(id, change))}
          onContinue={() => create.mutate(draft)}
        />
      )}
      <ErrorText>{create.isError ? es.onboarding.failed : undefined}</ErrorText>
    </Screen>
  );
}
