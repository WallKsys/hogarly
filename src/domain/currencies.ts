// Monedas de ISO 4217 con 0, 2 o 3 decimales, que es lo que admite la base. No se usa el Intl
// del celular: lo guardado son unidades mínimas, así que los decimales no pueden variar.
const BY_EXPONENT: Record<number, string> = {
  0: 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF',
  2: `AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF
      CNY COP CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL
      HTG HUF IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT
      MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB
      SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH
      USD UYU UZS VES WST XCD XCG YER ZAR ZMW ZWG`,
  3: 'BHD IQD JOD KWD LYD OMR TND',
};

const EXPONENTS = new Map(
  Object.entries(BY_EXPONENT).flatMap(([exponent, codes]) =>
    codes.split(/\s+/).map((code) => [code, Number(exponent)] as const)),
);

/** `undefined` si la moneda no existe o no se admite. */
export function currencyExponent(code: string): number | undefined {
  return EXPONENTS.get(code);
}

/** Separado por moneda, sin mezclar: `first` adelante si está y el resto por código. */
export function byCurrency<T extends { currencyCode: string }>(items: readonly T[], first: string): { currencyCode: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(item.currencyCode, [...(groups.get(item.currencyCode) ?? []), item]);
  return [...groups]
    .sort(([a], [b]) => (a === first ? -1 : b === first ? 1 : a < b ? -1 : 1))
    .map(([currencyCode, grouped]) => ({ currencyCode, items: grouped }));
}

/** Las monedas admitidas, por código. */
export function currencyCodes(): string[] {
  return [...EXPONENTS.keys()].sort();
}
