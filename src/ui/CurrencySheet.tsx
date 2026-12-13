import { useState } from 'react';
import { currencyCodes } from '@/domain/currencies';
import { currencyNames } from '@/i18n/currencyNames';
import { es } from '@/i18n/es';
import { ChoiceList, Field, Help } from '@/ui/controls';
import { plain } from '@/ui/plain';
import { Sheet } from '@/ui/Sheet';

/** Elegir una moneda: primero la predeterminada, después las ya usadas y después el resto, con buscador. */
export function CurrencySheet({ visible, value, preferred, used, onChange, onClose }: {
  visible: boolean;
  value: string;
  preferred: string;
  used: string[];
  onChange: (code: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const first = [preferred, ...used.filter((code) => code !== preferred).sort()];
  const codes = [...first, ...currencyCodes().filter((code) => !first.includes(code))];
  const found = codes.filter((code) => plain(`${code} ${currencyNames[code]}`).includes(plain(search)));
  const close = () => { setSearch(''); onClose(); };

  return (
    <Sheet tall title={es.currency.label} visible={visible} onClose={close}>
      <Field label={es.currency.search} value={search} onChangeText={setSearch} maxLength={40} autoCapitalize="none" />
      <ChoiceList
        label={es.currency.label}
        options={found.map((code) => ({ value: code, label: `${code} · ${currencyNames[code]}` }))}
        value={value}
        onChange={(code) => { onChange(code); close(); }}
      />
      {found.length === 0 && <Help>{es.currency.noMatch}</Help>}
    </Sheet>
  );
}
