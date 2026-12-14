import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { screenHelp, type HelpItem, type ScreenId } from '@/i18n/screenHelp';
import { Help } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Sheet } from '@/ui/Sheet';
import { makeStyles, useTheme } from '@/ui/theme';

/** El ? del encabezado: qué se hace en esta pantalla y qué es cada cosa. `onHero`: sobre el bloque de color. */
export function ScreenHelp({ id, onHero = false }: { id: ScreenId; onHero?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const { title, intro, items } = screenHelp[id];
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={es.info.screen} onPress={() => setOpen(true)} style={styles.button}>
        <Icon name="help-circle-outline" size={24} color={onHero ? colors.onHero : colors.accent} />
      </Pressable>
      <Sheet title={title} visible={open} onClose={() => setOpen(false)}>
        <Help>{intro}</Help>
        {/* Solo se monta con la hoja abierta: el rol y los saldos no se leen antes, ni si no hacen falta. */}
        {items.some((i) => i.only) ? <Filtered items={items} /> : <Items items={items} />}
      </Sheet>
    </>
  );
}

function Filtered({ items }: { items: HelpItem[] }) {
  const { userId } = useSession();
  const { isAdmin } = useMembers();
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });
  // Mientras no se sabe, lo que depende del rol o de los saldos no se muestra.
  return <Items items={items.filter((i) => !i.only || (i.only === 'admin' ? isAdmin : settlement.data === true))} />;
}

function Items({ items }: { items: HelpItem[] }) {
  const styles = useStyles();
  return items.map((i) => (
    <View key={i.label} style={styles.item}>
      <Text style={styles.label}>{i.label}</Text>
      <Text style={styles.text}>{i.text}</Text>
    </View>
  ));
}

const useStyles = makeStyles((c) => ({
  button: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
  item: { gap: 2 },
  label: { fontSize: 16, fontWeight: '700', color: c.text },
  text: { fontSize: 15, lineHeight: 21, color: c.muted },
}));
