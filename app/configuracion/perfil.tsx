import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchMyProfile, myProfileKey, setMyProfile, type Profile } from '@/features/members/api';
import { es } from '@/i18n/es';
import { Button, Chips, ErrorText, Field, Help, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';

const VISIBILITIES = [
  { value: 'open', label: es.onboarding.visibilityOpen },
  { value: 'private', label: es.onboarding.visibilityPrivate },
] as const;
const NOTIFICATIONS = [
  { value: 'on', label: es.settings.on },
  { value: 'off', label: es.settings.off },
] as const;

function ProfileForm({ initial }: { initial: Profile }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [profile, setProfile] = useState(initial);
  const update = (change: Partial<Profile>) => setProfile((current) => ({ ...current, ...change }));
  const save = useMutation({
    mutationFn: setMyProfile,
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      router.back();
    },
  });
  return (
    <>
      <Field label={es.onboarding.displayName} value={profile.displayName} maxLength={40} onChangeText={(displayName) => update({ displayName })} />
      <Chips label={es.onboarding.visibility} options={VISIBILITIES} value={profile.visibility} onChange={(visibility) => update({ visibility })} />
      <Help>{es.settings.visibilityHelp}</Help>
      <Chips
        label={es.settings.notifications}
        options={NOTIFICATIONS}
        value={profile.notifications ? 'on' : 'off'}
        onChange={(value) => update({ notifications: value === 'on' })}
      />
      <ErrorText>{save.isError ? es.settings.failed : undefined}</ErrorText>
      <Button label={es.settings.save} disabled={save.isPending || !profile.displayName.trim()} onPress={() => save.mutate(profile)} />
    </>
  );
}

export default function ProfileScreen() {
  const { userId } = useSession();
  const profile = useQuery({
    queryKey: myProfileKey(userId),
    queryFn: () => fetchMyProfile(userId ?? ''),
    enabled: userId !== null,
  });
  return (
    <Screen title={es.settings.profile}>
      {profile.data ? <ProfileForm initial={profile.data} /> : <QueryStatus query={profile} />}
    </Screen>
  );
}
