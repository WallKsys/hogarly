import { useState } from 'react';
import { View } from 'react-native';
import { es } from '@/i18n/es';
import type { TourCard } from '@/i18n/tour';
import { Button, Help, LinkButton } from '@/ui/controls';
import { Sheet } from '@/ui/Sheet';
import { makeStyles } from '@/ui/theme';

/** Una tarjeta por vez. `onClose`: la terminó o la saltó. */
export function Tour({ cards, onClose }: { cards: TourCard[]; onClose: () => void }) {
  const styles = useStyles();
  const [at, setAt] = useState(0);
  const index = Math.min(at, cards.length - 1);
  const card = cards[index]!;
  const last = index === cards.length - 1;
  return (
    <Sheet title={card.title} page={card.id} visible onClose={onClose}>
      {card.paragraphs.map((paragraph) => <Help key={paragraph}>{paragraph}</Help>)}
      <View accessible accessibilityLabel={es.tour.step(index + 1, cards.length)} style={styles.dots}>
        {cards.map((c, i) => <View key={c.id} style={[styles.dot, i === index && styles.current]} />)}
      </View>
      <Button label={last ? es.tour.done : es.tour.next} onPress={last ? onClose : () => setAt(index + 1)} />
      {index > 0 && <LinkButton label={es.tour.back} onPress={() => setAt(index - 1)} />}
      {!last && <LinkButton label={es.tour.skip} onPress={onClose} />}
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.line },
  current: { width: 20, backgroundColor: c.accent },
}));
