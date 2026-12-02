import { useRouter } from 'expo-router';
import { MethodForm } from '@/features/payment-methods/MethodForm';
import { NewMethodPage } from '@/features/payment-methods/MethodPage';

export default function NewMethodScreen() {
  const router = useRouter();
  return (
    <NewMethodPage>
      {({ members, me, today }) => (
        <MethodForm method={null} members={members} me={me} today={today} onSaved={(id) => router.replace(`/configuracion/medio/${id}`)} />
      )}
    </NewMethodPage>
  );
}
