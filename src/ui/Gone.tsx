import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { es } from '@/i18n/es';
import { Button, Empty } from '@/ui/controls';

/** Lo que se abrió ya no está, o no se puede ver: se dice y se vuelve. Va adentro del `Screen` de quien lo usa. */
export function Gone({ children }: { children: ReactNode }) {
  return (
    <>
      <Empty>{children}</Empty>
      <Button label={es.nav.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </>
  );
}
