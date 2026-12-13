import { router, useLocalSearchParams } from 'expo-router';
import { PurchaseForm } from '@/features/expenses/PurchaseForm';

export default function CargaScreen() {
  const { refundOf } = useLocalSearchParams<{ refundOf?: string }>();
  return (
    <PurchaseForm
      onDone={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      {...(refundOf && { refundOf })}
    />
  );
}
