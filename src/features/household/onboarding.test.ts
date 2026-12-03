import { draftErrors, toInput, type Draft } from '@/features/household/onboarding';
import { es } from '@/i18n/es';

const draft: Draft = {
  id: '6f1c2e0a-8a9b-4c3d-9e8f-0a1b2c3d4e5f', name: 'Casa', currencyCode: 'ARS', timeZone: 'America/Argentina/Buenos_Aires',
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
  const input = toInput({ ...draft, basis: 'percentage', myValue: 6667, unconnected: [abuela(3333)] });
  expect(input.myWeight).toBe(66.67);
  expect(input.unconnected).toEqual([{ displayName: 'Abuela', splitWeight: 33.33 }]);
});

test('va el id del borrador, en partes iguales 1 o 0, y los nombres sin espacios de más', () => {
  const input = toInput({ ...draft, name: ' Casa ', unconnected: [{ displayName: ' Abuela ', value: 0 }] });
  expect(input).toEqual({
    id: draft.id, name: 'Casa', currencyCode: 'ARS', currencyExponent: 2, myWeight: 1, splitBasis: 'equal',
    defaultVisibility: 'open', displayName: 'Ana', timeZone: 'America/Argentina/Buenos_Aires',
    periodRule: { kind: 'day_of_month', day: 25 }, unconnected: [{ displayName: 'Abuela', splitWeight: 0 }],
    categories: [...es.defaults.categories], cashName: es.defaults.cashMethodName,
  });
});

test.each([['ARS', 2], ['CLP', 0], ['KWD', 3]])('%s tiene %d decimales', (currencyCode, exponent) =>
  expect(toInput({ ...draft, currencyCode }).currencyExponent).toBe(exponent));

test('los decimales no dependen del Intl del celular', () => {
  const intl = jest.spyOn(Intl, 'NumberFormat').mockImplementation(() => ({ resolvedOptions: () => ({}) }) as never);
  expect(toInput({ ...draft, currencyCode: 'CLP' }).currencyExponent).toBe(0);
  intl.mockRestore();
});
