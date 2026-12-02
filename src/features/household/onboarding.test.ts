import { draftErrors, toRpcParams, type Draft } from '@/features/household/onboarding';
import { es } from '@/i18n/es';

const draft: Draft = {
  name: 'Casa', currencyCode: 'ARS', timeZone: 'America/Argentina/Buenos_Aires',
  periodRule: { kind: 'day_of_month', day: 25 }, visibility: 'open', displayName: 'Ana',
  basis: 'equal', myValue: 1, unconnected: [],
};
const abuela = (value: number) => ({ displayName: 'Abuela', value });

test('una persona sola en partes iguales es válida', () => expect(draftErrors(draft)).toEqual({}));

test.each([
  ['nombre vacío', { name: '  ' }, 'name'],
  ['nombre de 61', { name: 'x'.repeat(61) }, 'name'],
  ['nombre propio vacío', { displayName: '' }, 'displayName'],
  ['nombre propio de 41', { displayName: 'x'.repeat(41) }, 'displayName'],
  ['moneda incompleta', { currencyCode: 'AR' }, 'currency'],
  ['moneda que no existe', { currencyCode: 'PES' }, 'currency'],
  ['unidad de cuenta, con más decimales de los que admite la base', { currencyCode: 'CLF' }, 'currency'],
  ['miembro sin nombre', { unconnected: [{ displayName: ' ', value: 0 }] }, 'members'],
  ['miembros repetidos', { unconnected: [abuela(0), { displayName: ' abuela', value: 0 }] }, 'members'],
  ['miembro con mi nombre', { unconnected: [{ displayName: 'ana', value: 0 }] }, 'members'],
] as const)('%s', (_what, change, key) =>
  expect(Object.keys(draftErrors({ ...draft, ...change } as Draft))).toEqual([key]));

test('70 + 20 avisa cuánto falta', () =>
  expect(draftErrors({ ...draft, basis: 'percentage', myValue: 7000, unconnected: [abuela(2000)] }).split).toBe('Falta 10 %'));

test('70 + 50 avisa cuánto sobra', () =>
  expect(draftErrors({ ...draft, basis: 'percentage', myValue: 7000, unconnected: [abuela(5000)] }).split).toBe('Sobra 20 %'));

test('70 + 30 es válido', () =>
  expect(draftErrors({ ...draft, basis: 'percentage', myValue: 7000, unconnected: [abuela(3000)] })).toEqual({}));

test('los porcentajes salen con dos decimales', () => {
  const params = toRpcParams({ ...draft, basis: 'percentage', myValue: 6667, unconnected: [abuela(3333)] });
  expect(params.p_my_weight).toBe(66.67);
  expect(params.p_unconnected).toEqual([{ display_name: 'Abuela', split_weight: 33.33 }]);
});

test('en partes iguales van 1 o 0, y los nombres sin espacios de más', () => {
  const params = toRpcParams({ ...draft, name: ' Casa ', unconnected: [{ displayName: ' Abuela ', value: 0 }] });
  expect(params).toMatchObject({
    p_name: 'Casa', p_my_weight: 1, p_split_basis: 'equal', p_default_visibility: 'open', p_display_name: 'Ana',
    p_time_zone: 'America/Argentina/Buenos_Aires', p_period_rule: { kind: 'day_of_month', day: 25 },
    p_unconnected: [{ display_name: 'Abuela', split_weight: 0 }],
    p_categories: [...es.defaults.categories], p_cash_name: es.defaults.cashMethodName,
  });
});

test.each([['ARS', 2], ['CLP', 0], ['KWD', 3]])('%s tiene %d decimales', (currencyCode, exponent) =>
  expect(toRpcParams({ ...draft, currencyCode }).p_currency_exponent).toBe(exponent));

test('los decimales no dependen del Intl del celular', () => {
  const intl = jest.spyOn(Intl, 'NumberFormat').mockImplementation(() => ({ resolvedOptions: () => ({}) }) as never);
  expect(toRpcParams({ ...draft, currencyCode: 'CLP' }).p_currency_exponent).toBe(0);
  intl.mockRestore();
});
