import { useEffect, useState } from 'react';
import { es } from '@/i18n/es';
import { Card, Chips } from '@/ui/controls';
import { chooseTheme, savedTheme, type ThemeChoice } from '@/ui/themeChoice';

const OPTIONS = [
  { value: 'system', label: es.theme.system },
  { value: 'light', label: es.theme.light },
  { value: 'dark', label: es.theme.dark },
] as const;

/** Se aplica al tocarlo: no hay nada que guardar aparte. */
export function ThemeRow() {
  const [choice, setChoice] = useState<ThemeChoice | null>(null);
  useEffect(() => {
    void savedTheme().then((saved) => setChoice((current) => current ?? saved));
  }, []);
  return (
    <Card>
      <Chips<ThemeChoice>
        label={es.theme.title} options={OPTIONS} value={choice}
        onChange={(next) => { setChoice(next); void chooseTheme(next); }}
      />
    </Card>
  );
}
