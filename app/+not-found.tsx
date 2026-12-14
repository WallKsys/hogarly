import { router } from 'expo-router';
import { es } from '@/i18n/es';
import { Problem } from '@/ui/Problem';

export default function NotFound() {
  return <Problem title={es.problem.notFound} label={es.problem.home} onPress={() => router.replace('/')} />;
}
