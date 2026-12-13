import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { fetchUsedCurrencies, usedCurrenciesKey } from '@/features/household/currencies';
import { AmountField, Help } from '@/ui/controls';
import { CurrencySheet } from '@/ui/CurrencySheet';

/** El monto con su moneda. Sin `onCurrency` la moneda no se elige; `locked` dice por qué. */
export function CurrencyAmountField({ onCurrency, locked, ...amount }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  currency: string;
  onCurrency?: (code: string) => void;
  locked?: string;
  error?: string;
  big?: boolean;
}) {
  const { userId } = useSession();
  const [open, setOpen] = useState(false);
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  // Se piden al mostrar el campo y no al abrir la hoja, para tenerlas sin señal.
  const used = useQuery({ queryKey: usedCurrenciesKey(userId), queryFn: fetchUsedCurrencies, enabled: onCurrency !== undefined });

  return (
    <>
      <AmountField {...amount} {...(onCurrency && { onPressCurrency: () => setOpen(true) })} />
      {locked && <Help>{locked}</Help>}
      {onCurrency && (
        <CurrencySheet
          visible={open} value={amount.currency} preferred={info.data?.currencyCode ?? amount.currency} used={used.data ?? []}
          onChange={onCurrency} onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
