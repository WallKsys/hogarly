import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { Tour } from '@/features/help/Tour';
import { markTourSeen, wasTourSeen } from '@/features/help/tourSeen';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { cardsFor } from '@/i18n/tour';
import { Circle, Row } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';

/** Lo que decide qué tarjetas van: el rol y si hay saldos. */
function useWho(enabled: boolean) {
  const { userId } = useSession();
  const { me, isAdmin } = useMembers();
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement, enabled });
  return { userId, known: me !== undefined, isAdmin, settlement };
}

/**
 * La primera vez que se llega a Inicio: espera a saber quién mira antes de abrirse. La hoja se dibuja
 * encima de cualquier pantalla, así que solo se abre estando en Inicio.
 */
export function TourGate() {
  const [seen, setSeen] = useState<boolean>();
  const [open, setOpen] = useState(false);
  const { userId, known, isAdmin, settlement } = useWho(seen === false);
  // Se relee en cada vuelta: pudo verse desde Ayuda.
  useFocusEffect(useCallback(() => {
    let here = true;
    if (userId) void wasTourSeen(userId).then((value) => here && setSeen(value));
    return () => { here = false; setSeen(undefined); };
  }, [userId]));
  if (!open && seen === false && known && settlement.data !== undefined) setOpen(true);
  if (!open || !userId || settlement.data === undefined) return null;
  return (
    <Tour
      cards={cardsFor({ admin: isAdmin, settlement: settlement.data })}
      onClose={() => { setOpen(false); setSeen(true); void markTourSeen(userId); }}
    />
  );
}

/** Configuración → Ayuda → Ver la guía. */
export function TourRow() {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const { userId, known, isAdmin, settlement } = useWho(open);
  // Si los saldos no se pueden leer, a pedido se muestra igual, sin esa tarjeta.
  const ready = open && known && (settlement.data !== undefined || settlement.isError);
  return (
    <>
      <Row label={es.tour.again} leading={<Circle tint="salud"><Icon name="map-outline" color={colors.accent} /></Circle>} onPress={() => setOpen(true)} />
      {ready && <Tour cards={cardsFor({ admin: isAdmin, settlement: settlement.data === true })} onClose={() => { setOpen(false); if (userId) void markTourSeen(userId); }} />}
    </>
  );
}
