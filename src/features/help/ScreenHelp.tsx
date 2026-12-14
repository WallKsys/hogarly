import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { screenHelp, type HelpItem, type ScreenId } from '@/i18n/screenHelp';
import { Help } from '@/ui/controls';
import { Definitions } from '@/ui/Definitions';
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
        {items.some((i) => i.only) ? <Filtered items={items} /> : <Definitions items={items} />}
      </Sheet>
    </>
  );
}

function Filtered({ items }: { items: HelpItem[] }) {
  const { userId } = useSession();
  const { isAdmin } = useMembers();
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });
  // Mientras no se sabe, lo que depende del rol o de los saldos no se muestra.
  return <Definitions items={items.filter((i) => !i.only || (i.only === 'admin' ? isAdmin : settlement.data === true))} />;
}

const useStyles = makeStyles(() => ({
  button: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
}));
