import { useRouter } from 'expo-router';
import { es } from '@/i18n/es';
import { guide } from '@/i18n/guide';
import { Group, Row, Screen } from '@/ui/controls';

/** Los temas de "Cómo funciona". */
export function TopicList() {
  const router = useRouter();
  return (
    <Screen back title={es.help.how}>
      <Group>
        {guide.map((topic) => <Row key={topic.id} label={topic.title} onPress={() => router.push(`/configuracion/ayuda/${topic.id}`)} />)}
      </Group>
    </Screen>
  );
}
