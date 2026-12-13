import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { es } from '@/i18n/es';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/Sheet';
import { makeStyles, useTheme } from '@/ui/theme';

/** La "i": la explicación queda a un toque, sin ocupar la pantalla. Errores y avisos no van acá. */
export function InfoButton({ title, text }: { title: string; text: string | string[] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={es.info.about(title)} onPress={() => setOpen(true)} style={styles.button}>
        <Icon name="information-outline" size={22} color={colors.accent} />
      </Pressable>
      <Sheet title={title} visible={open} onClose={() => setOpen(false)}>
        {[text].flat().map((paragraph) => <Text key={paragraph} style={styles.text}>{paragraph}</Text>)}
      </Sheet>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  button: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
  text: { fontSize: 16, lineHeight: 23, color: c.text },
}));
