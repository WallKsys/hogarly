import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import type { Input } from '@/contract';
import { exitBalancePolicy } from '@/domain/permissions';
import { signOut } from '@/features/auth/api';
import { deleteMyAccount } from '@/features/auth/deleteAccount';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { fetchMemberExitStatus, fetchMyProfile, myProfileKey, saveMyProfile, type Profile } from '@/features/members/api';
import { useMembers } from '@/features/members/useMembers';
import { getPushPermission, registerPushToken, type PushPermission } from '@/features/notifications/push';
import { es } from '@/i18n/es';
import { doneLeavingHousehold, startLeavingHousehold } from '@/lib/intent';
import { errorText } from '@/lib/api';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { Button, Chips, ErrorText, Field, Help, LinkButton, Screen, SectionTitle } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';
import { InfoButton } from '@/ui/InfoButton';
import { ScreenHelp } from '@/features/help/ScreenHelp';

const VISIBILITIES = [
  { value: 'open', label: es.onboarding.visibilityOpen },
  { value: 'private', label: es.onboarding.visibilityPrivate },
] as const;

const ON_OFF = [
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
  const [permission, setPermission] = useState<PushPermission>('undetermined');
  const update = (change: Partial<Profile>) => setProfile((current) => ({ ...current, ...change }));
  const save = useSave(
    async (input: Input<'setMyProfile'>) => {
      await saveMyProfile(input);
      if (input.notifications === true) {
        const res = await registerPushToken();
        if (!res.ok && res.reason === 'denied') setPermission('denied');
      }
    },
    () => router.back(),
  );
  const changed = changes(initial, profile);

  useEffect(() => {
    void getPushPermission().then(setPermission);
  }, []);

  return (
    <>
      <Field label={es.onboarding.displayName} value={profile.displayName} maxLength={40} onChangeText={(displayName) => update({ displayName })} />
      <Chips
        label={es.onboarding.visibility} info={<InfoButton title={es.onboarding.visibility} text={es.settings.visibilityHelp} />}
        options={VISIBILITIES} value={profile.visibility} onChange={(visibility) => update({ visibility })}
      />
      <Chips
        label={es.settings.notifications} info={<InfoButton title={es.settings.notifications} text={es.settings.notificationsHelp} />}
        options={ON_OFF} value={profile.notifications ? 'on' : 'off'} onChange={(v) => update({ notifications: v === 'on' })}
      />
      {profile.notifications && permission === 'denied' ? (
        <>
          <Help>{es.settings.notificationsDenied}</Help>
          <LinkButton label={es.settings.openSettings} onPress={() => void Linking.openSettings()} />
        </>
      ) : null}
      <ErrorText>{errorText(save.error)}</ErrorText>
      <Button
        label={es.settings.save}
        disabled={save.isPending || !profile.displayName.trim() || Object.keys(changed).length === 0}
        onPress={() => save.mutate(changed)}
      />
      <DeleteAccountSection />
    </>
  );
}

function DeleteAccountSection() {
  const { wipe } = useOutbox();
  const { userId } = useSession();
  const [asking, setAsking] = useState(false);
  const { query: members, me } = useMembers();
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement, enabled: asking });
  const status = useQuery({
    queryKey: ['member-exit-status', me?.id],
    queryFn: () => fetchMemberExitStatus(me!.id),
    enabled: asking && me !== undefined && settlement.data === true,
  });
  // La misma regla que para salir; si no queda otra persona registrada, se borra el hogar entero.
  const all = members.data?.members ?? [];
  const stays = all.some((m) => m.userId !== null && m.id !== me?.id);
  const balance = !stays || !me || !status.data ? 'clear' : exitBalancePolicy({
    callerId: me.id, leaverId: me.id, activeAdmins: all.filter((m) => m.role === 'admin').map((m) => m.id),
    counterparties: status.data.counterparties,
  });
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function confirmDelete() {
    setBusy(true);
    setError(null);
    startLeavingHousehold(); // la baja llega en vivo antes de que se cierre la sesión
    try {
      await deleteMyAccount(balance === 'needs_warning');
      await wipe().catch(() => {});
      await signOut().catch(() => {});
    } catch (e) {
      doneLeavingHousehold();
      setError(e);
      setBusy(false);
    }
  }

  if (!asking) {
    return <LinkButton label={es.settings.deleteAccount} onPress={() => setAsking(true)} />;
  }
  const confirmed = word.trim().toUpperCase() === es.settings.deleteAccountWord;
  return (
    <>
      <SectionTitle>{es.settings.deleteAccount}</SectionTitle>
      <Help>{es.settings.deleteAccountHelp}</Help>
      {balance === 'blocked' && status.data && (
        <ErrorText>{status.data.hasPending ? es.errors.reasons.has_pending_payments : es.errors.reasons.has_balance}</ErrorText>
      )}
      {balance === 'needs_warning' && <ErrorText>{es.settings.deleteAccountBalance}</ErrorText>}
      <Field label={es.settings.deleteAccountPrompt} value={word} onChangeText={setWord} autoCapitalize="characters" />
      <ErrorText>{errorText(error)}</ErrorText>
      <Button
        label={es.settings.deleteAccountConfirm}
        disabled={busy || !confirmed || balance === 'blocked'}
        onPress={() => void confirmDelete()}
      />
      <LinkButton label={es.settings.deleteAccountCancel} onPress={() => { setAsking(false); setWord(''); setError(null); }} />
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
    <Screen back title={es.settings.profile} action={<ScreenHelp id="perfil" />}>
      {profile.data ? <ProfileForm initial={profile.data} /> : <QueryStatus query={profile} />}
    </Screen>
  );
}
