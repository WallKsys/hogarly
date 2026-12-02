import { useRouter } from 'expo-router';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { es } from '@/i18n/es';
import { Row, Screen } from '@/ui/controls';

export default function Settings() {
  const router = useRouter();
  return (
    <Screen title={es.settings.title}>
      <Row label={es.settings.profile} onPress={() => router.push('/configuracion/perfil')} />
      <SignOutButton />
    </Screen>
  );
}
