import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { showNotice } from '@/ui/notice';

/** Lo que pasa al guardar una carga: un aviso y se vuelve. `null`: quedó en el celular, sin señal. */
export function useSaved(onDone: () => void) {
  const { userId } = useSession();
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);
  return (countsIn: { startsOn: string; endsOn: string } | null) => {
    // El período solo se dice si no es el que se está viendo.
    if (!countsIn) showNotice(es.outbox.savedOffline);
    else if (countsIn.startsOn === info.data?.period.startsOn) showNotice(es.expenses.saved);
    else showNotice(es.expenses.savedIn(formatDate(countsIn.startsOn), formatDate(countsIn.endsOn)));
    // Si ya se fue mientras guardaba, volver de nuevo lo sacaría de otra pantalla.
    if (here.current) onDone();
  };
}
