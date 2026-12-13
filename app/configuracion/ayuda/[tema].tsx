import { useLocalSearchParams } from 'expo-router';
import { TopicList } from '@/features/help/TopicList';
import { guide } from '@/i18n/guide';
import { Card, Screen } from '@/ui/controls';
import { Paragraph } from '@/ui/Paragraph';

export default function TopicScreen() {
  const { tema } = useLocalSearchParams<{ tema: string }>();
  const topic = guide.find((t) => t.id === tema);
  if (!topic) return <TopicList />;
  return (
    <Screen back title={topic.title}>
      <Card>
        {topic.paragraphs.map((paragraph) => <Paragraph key={paragraph}>{paragraph}</Paragraph>)}
      </Card>
    </Screen>
  );
}
