import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { es } from '@/i18n/es';
import type { TourCard } from '@/i18n/tour';
import { Help } from '@/ui/controls';
import { Icon, type IconName } from '@/ui/Icon';
import { Sheet } from '@/ui/Sheet';
import { makeStyles, useTheme } from '@/ui/theme';

/** Una tarjeta por vez. `onClose`: la terminó o la cerró con la X. */
export function Tour({ cards, onClose }: { cards: TourCard[]; onClose: () => void }) {
  const styles = useStyles();
  const [at, setAt] = useState(0);
  const index = Math.min(at, cards.length - 1);
  const card = cards[index]!;
  const last = index === cards.length - 1;
  return (
    <Sheet title={card.title} page={card.id} visible onClose={onClose}>
      {card.paragraphs.map((paragraph) => <Help key={paragraph}>{paragraph}</Help>)}
      <View style={styles.nav}>
        {index > 0 ? <Arrow icon="chevron-left" label={es.tour.back} onPress={() => setAt(index - 1)} /> : <View style={styles.arrow} />}
        <View accessible accessibilityLabel={es.tour.step(index + 1, cards.length)} style={styles.dots}>
          {cards.map((c, i) => <View key={c.id} style={[styles.dot, i === index && styles.current]} />)}
        </View>
        <Arrow icon={last ? 'check' : 'chevron-right'} label={last ? es.tour.done : es.tour.next} onPress={last ? onClose : () => setAt(index + 1)} />
      </View>
    </Sheet>
  );
}

function Arrow({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.arrow}>
      <Icon name={icon} size={32} color={colors.accent} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.line },
  current: { width: 20, backgroundColor: c.accent },
}));
