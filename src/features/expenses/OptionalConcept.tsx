import { useState } from 'react';
import { es } from '@/i18n/es';
import { Field, LinkButton } from '@/ui/controls';

/** El concepto es opcional: se pide con un botón, y si ya hay uno se ve el campo. */
export function OptionalConcept({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  // Al empezar con concepto no se le roba el foco a nadie; al pedirlo, sí.
  const [state, setState] = useState<'closed' | 'asked' | 'there'>(value === '' ? 'closed' : 'there');
  if (state === 'closed') return <LinkButton label={es.expenses.addConcept} onPress={() => setState('asked')} />;
  return <Field label={es.expenses.concept} value={value} onChangeText={onChange} maxLength={120} autoFocus={state === 'asked'} />;
}
