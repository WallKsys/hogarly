import { useRouter } from 'expo-router';
import { MethodForm } from '@/features/payment-methods/MethodForm';
import { MethodPage } from '@/features/payment-methods/MethodPage';
import { es } from '@/i18n/es';

export default function MethodDataScreen() {
  const router = useRouter();
  return (
    <MethodPage title={es.methods.data}>
      {({ method, members, me, today }) => (
        <MethodForm key={method.id} method={method} members={members} me={me} today={today} onSaved={() => router.back()} />
      )}
    </MethodPage>
  );
}
