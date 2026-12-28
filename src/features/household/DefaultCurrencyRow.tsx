import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { fetchUsedCurrencies, updateDefaultCurrency, usedCurrenciesKey } from '@/features/household/currencies';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { Circle, ErrorText, Row } from '@/ui/controls';
import { CurrencySheet } from '@/ui/CurrencySheet';
import { Icon } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { useSave } from '@/ui/useSave';

/** La moneda con la que nace lo nuevo. Tocarla abre el selector y guarda lo elegido. */
export function DefaultCurrencyRow() {
  const { userId } = useSession();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const used = useQuery({ queryKey: usedCurrenciesKey(userId), queryFn: fetchUsedCurrencies });
  const save = useSave(updateDefaultCurrency, () => {});
  const code = info.data?.currencyCode;
  if (!code) return null;

  return (
    <>
      <Row
        label={es.settings.currency} name={`${es.settings.currency}: ${code}`} detail={code}
        leading={<Circle tint="trabajo"><Icon name="cash-multiple" color={colors.accent} /></Circle>} onPress={() => setOpen(true)}
      />
      <ErrorText>{errorText(save.error)}</ErrorText>
      <CurrencySheet
        visible={open} value={code} preferred={code} used={used.data ?? []}
        onChange={(next) => { if (next !== code) save.mutate(next); }} onClose={() => setOpen(false)}
      />
    </>
  );
}
