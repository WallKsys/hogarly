import type { Recurring } from '@/features/recurring/api';
import { existingSplit, toInput } from '@/features/recurring/split';

const base: Recurring = {
  id: 'r1', concept: 'Alquiler', categoryId: 'c1', categoryName: 'Casa', methodId: 'm1', methodName: 'Efectivo', cardId: null, paidById: 'ana',
  createdById: 'ana', estimatedMinor: 100000, currencyCode: 'ARS', dateRule: { kind: 'day_of_month', day: 10 }, autoConfirm: false, splitBasis: null,
  scope: 'common', visibility: 'open', startsOn: '2026-12-01', endsOn: null, version: 3, shares: [],
};

describe('existingSplit', () => {
  test('lo común sigue la regla del hogar', () => expect(existingSplit(base)).toEqual({ scope: 'common' }));
  test('personal: la persona del reparto', () => {
    expect(existingSplit({ ...base, scope: 'personal', splitBasis: 'equal', shares: [{ memberId: 'beto', weight: 1 }] })).toEqual({ scope: 'personal', memberId: 'beto' });
  });
  test('algunas personas en partes iguales: 1 cada una', () => {
    expect(existingSplit({ ...base, scope: 'partial', splitBasis: 'equal', shares: [{ memberId: 'ana', weight: 1 }, { memberId: 'beto', weight: 1 }] }))
      .toEqual({ scope: 'partial', basis: 'equal', parts: [{ memberId: 'ana', value: 1 }, { memberId: 'beto', value: 1 }] });
  });
  test('algunas personas en porcentajes: centésimas', () => {
    expect(existingSplit({ ...base, scope: 'partial', splitBasis: 'percentage', shares: [{ memberId: 'ana', weight: 66.67 }, { memberId: 'beto', weight: 33.33 }] }))
      .toEqual({ scope: 'partial', basis: 'percentage', parts: [{ memberId: 'ana', value: 6667 }, { memberId: 'beto', value: 3333 }] });
  });
});

test('toInput arma lo que se manda para guardar el fijo tal cual, con su versión', () => {
  expect(toInput({ ...base, cardId: 'k1' }, { endsOn: '2026-12-31' })).toEqual({
    id: 'r1', version: 3, concept: 'Alquiler', categoryId: 'c1', methodId: 'm1', cardId: 'k1', paidById: 'ana', estimated: 100000,
    dateRule: { kind: 'day_of_month', day: 10 }, autoConfirm: false, split: { scope: 'common' }, startsOn: '2026-12-01', endsOn: '2026-12-31',
  });
});
