import type { ReactNode } from 'react';
import { Button, Help, Screen } from '@/ui/controls';

/** Una pantalla entera para cuando no se puede seguir: qué pasó y qué hacer. */
export function Problem({ title, detail, label, onPress, children }: {
  title: string;
  detail?: string;
  label: string;
  onPress: () => void;
  children?: ReactNode;
}) {
  return (
    <Screen title={title}>
      {detail !== undefined && <Help>{detail}</Help>}
      <Button label={label} onPress={onPress} />
      {children}
    </Screen>
  );
}
