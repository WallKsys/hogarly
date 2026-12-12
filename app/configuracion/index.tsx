import { useRouter } from 'expo-router';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { AppVersion } from '@/ui/AppVersion';
import { Row, Screen } from '@/ui/controls';

export default function Settings() {
  const router = useRouter();
  const { isAdmin } = useMembers();
  return (
    <Screen back title={es.settings.title}>
      <Row label={es.settings.profile} onPress={() => router.push('/configuracion/perfil')} />
      <Row label={es.members.title} onPress={() => router.push('/configuracion/miembros')} />
      {isAdmin && <Row label={es.split.title} onPress={() => router.push('/configuracion/reparto')} />}
      {isAdmin && <Row label={es.invitations.title} onPress={() => router.push('/configuracion/invitaciones')} />}
      {isAdmin && <Row label={es.settings.period} onPress={() => router.push('/configuracion/periodo')} />}
      <Row label={es.methods.title} onPress={() => router.push('/configuracion/medios')} />
      <Row label={es.categories.title} onPress={() => router.push('/configuracion/categorias')} />
      <Row label={es.leave.title} onPress={() => router.push('/configuracion/salir')} />
      <SignOutButton />
      <AppVersion />
    </Screen>
  );
}
