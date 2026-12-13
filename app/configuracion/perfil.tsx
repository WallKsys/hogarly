import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import type { Input } from '@/domain/api';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchMyProfile, myProfileKey, type Profile } from '@/features/members/api';
import { es } from '@/i18n/es';
import { callApi, errorText } from '@/lib/api';
import { Button, Chips, ErrorText, Field, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';
import { InfoButton } from '@/ui/InfoButton';

const VISIBILITIES = [
  { value: 'open', label: es.onboarding.visibilityOpen },
  { value: 'private', label: es.onboarding.visibilityPrivate },
] as const;
const NOTIFICATIONS = [
  { value: 'on', label: es.settings.on },
  { value: 'off', label: es.settings.off },
] as const;

/** Solo lo que cambió: lo demás puede haberlo cambiado otro celular mientras tanto. */
function changes(initial: Profile, profile: Profile): Input<'setMyProfile'> {
  const displayName = profile.displayName.trim();
  return {
    ...(displayName !== initial.displayName && { displayName }),
    ...(profile.visibility !== initial.visibility && { visibility: profile.visibility }),
    ...(profile.notifications !== initial.notifications && { notifications: profile.notifications }),
  };
}

function ProfileForm({ initial }: { initial: Profile }) {
  const router = useRouter();
  const [profile, setProfile] = useState(initial);
  const update = (change: Partial<Profile>) => setProfile((current) => ({ ...current, ...change }));
  const save = useSave((input: Input<'setMyProfile'>) => callApi('setMyProfile', input), () => router.back());
  const changed = changes(initial, profile);
  return (
    <>
      <Field label={es.onboarding.displayName} value={profile.displayName} maxLength={40} onChangeText={(displayName) => update({ displayName })} />
      <Chips
        label={es.onboarding.visibility} info={<InfoButton title={es.onboarding.visibility} text={es.settings.visibilityHelp} />}
        options={VISIBILITIES} value={profile.visibility} onChange={(visibility) => update({ visibility })}
      />
      <Chips
        label={es.settings.notifications}
        options={NOTIFICATIONS}
        value={profile.notifications ? 'on' : 'off'}
        onChange={(value) => update({ notifications: value === 'on' })}
      />
      <ErrorText>{errorText(save.error)}</ErrorText>
      <Button
        label={es.settings.save}
        disabled={save.isPending || !profile.displayName.trim() || Object.keys(changed).length === 0}
        onPress={() => save.mutate(changed)}
      />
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
    <Screen back title={es.settings.profile}>
      {profile.data ? <ProfileForm initial={profile.data} /> : <QueryStatus query={profile} />}
    </Screen>
  );
}
