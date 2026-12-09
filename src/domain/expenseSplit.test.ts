import { DomainError } from '@/domain/errors';
import { proposeParticipants, splitByWeights, splitMoney, visibilityFor } from '@/domain/expenseSplit';

const equal = (...ids: string[]) => ids.map((memberId) => ({ memberId, value: 1 }));

describe('splitMoney', () => {
  test('10,00 entre tres en partes iguales: el centavo va al de mayor resto, y si empatan, al primero por id', () => {
    expect(splitMoney(1000, 'equal', equal('c', 'a', 'b'))).toEqual([
      { memberId: 'c', amountMinor: 333 }, { memberId: 'a', amountMinor: 334 }, { memberId: 'b', amountMinor: 333 },
    ]);
  });

  test('dos centavos sobrantes van a los dos primeros por id', () => {
    const parts = splitMoney(1001, 'equal', equal('a', 'b', 'c'));
    expect(parts.map((p) => p.amountMinor)).toEqual([334, 334, 333]);
  });

  test('porcentajes 65/35', () => {
    expect(splitMoney(10000, 'percentage', [{ memberId: 'a', value: 6500 }, { memberId: 'b', value: 3500 }])).toEqual([
      { memberId: 'a', amountMinor: 6500 }, { memberId: 'b', amountMinor: 3500 },
    ]);
  });

  test('porcentajes con resto: mayor resto primero', () => {
    const parts = splitMoney(100, 'percentage', [
      { memberId: 'a', value: 3333 }, { memberId: 'b', value: 3333 }, { memberId: 'c', value: 3334 },
    ]);
    expect(parts.map((p) => p.amountMinor)).toEqual([33, 33, 34]);
    expect(parts.reduce((s, p) => s + p.amountMinor, 0)).toBe(100);
  });

  test('los de valor 0 no tienen parte', () => {
    expect(splitMoney(500, 'equal', [{ memberId: 'a', value: 1 }, { memberId: 'b', value: 0 }])).toEqual([
      { memberId: 'a', amountMinor: 500 },
    ]);
  });

  test('un monto negativo (reintegro) reparte igual, con todas las partes negativas', () => {
    const parts = splitMoney(-1000, 'equal', equal('a', 'b', 'c'));
    expect(parts.map((p) => p.amountMinor)).toEqual([-334, -333, -333]);
  });

  test('montos enormes no pierden centavos', () => {
    const parts = splitMoney(900_000_000_000_001, 'percentage', [
      { memberId: 'a', value: 3333 }, { memberId: 'b', value: 3333 }, { memberId: 'c', value: 3334 },
    ]);
    expect(parts.reduce((s, p) => s + p.amountMinor, 0)).toBe(900_000_000_000_001);
  });

  test.each([
    ['porcentajes que no suman 100', 'percentage', [{ memberId: 'a', value: 5000 }]],
    ['porcentajes de más', 'percentage', [{ memberId: 'a', value: 6000 }, { memberId: 'b', value: 5000 }]],
    ['partes iguales sin nadie', 'equal', [{ memberId: 'a', value: 0 }]],
    ['sin partes', 'equal', []],
  ] as const)('%s es split_total', (_name, basis, parts) => {
    expect(() => splitMoney(1000, basis, [...parts])).toThrow(DomainError);
    try {
      splitMoney(1000, basis, [...parts]);
    } catch (e) {
      expect((e as DomainError).data).toEqual({ reason: 'split_total' });
    }
  });
});

describe('visibilityFor', () => {
  test('lo común es abierto aunque alguien sea privado', () => {
    expect(visibilityFor('common', [{ visibility: 'private' }])).toBe('open');
  });
  test('algunas personas: privado si alguna lo es', () => {
    expect(visibilityFor('partial', [{ visibility: 'open' }, { visibility: 'private' }])).toBe('private');
    expect(visibilityFor('partial', [{ visibility: 'open' }, { visibility: 'open' }])).toBe('open');
  });
  test('personal sigue a la persona', () => {
    expect(visibilityFor('personal', [{ visibility: 'private' }])).toBe('private');
    expect(visibilityFor('personal', [{ visibility: 'open' }])).toBe('open');
  });
});

describe('proposeParticipants (los hogares de prueba)', () => {
  const base = { assignedId: null, cardHolderId: null, creatorId: 'ana' };

  test('pareja con regla del hogar en porcentajes 65/35', () => {
    const household = { basis: 'percentage' as const, members: [{ id: 'ana', weight: 65 }, { id: 'beto', weight: 35 }] };
    expect(proposeParticipants({ ...base, mode: 'household_rule', household })).toEqual([
      { memberId: 'ana', value: 6500 }, { memberId: 'beto', value: 3500 },
    ]);
  });

  test('tres roommates con partes iguales, uno que no participa', () => {
    const household = { basis: 'equal' as const, members: [{ id: 'a', weight: 1 }, { id: 'b', weight: 1 }, { id: 'c', weight: 0 }] };
    expect(proposeParticipants({ ...base, mode: 'household_rule', household })).toEqual([
      { memberId: 'a', value: 1 }, { memberId: 'b', value: 1 }, { memberId: 'c', value: 0 },
    ]);
  });

  test('"preguntar" no propone nada', () => {
    const household = { basis: 'equal' as const, members: [{ id: 'a', weight: 1 }] };
    expect(proposeParticipants({ ...base, mode: 'ask_always', household })).toBeNull();
  });

  test('de una persona fija: esa persona al 100 %', () => {
    const household = { basis: 'percentage' as const, members: [{ id: 'ana', weight: 50 }, { id: 'beto', weight: 50 }] };
    expect(proposeParticipants({ ...base, mode: 'assigned_to_member', assignedId: 'beto', household })).toEqual([
      { memberId: 'beto', value: 10000 },
    ]);
  });

  test('"quien la usa": el titular de la tarjeta; sin tarjeta, quien carga', () => {
    const household = { basis: 'equal' as const, members: [{ id: 'ana', weight: 1 }, { id: 'beto', weight: 1 }] };
    expect(proposeParticipants({ ...base, mode: 'assigned_to_member', cardHolderId: 'beto', household })).toEqual([
      { memberId: 'beto', value: 1 },
    ]);
    expect(proposeParticipants({ ...base, mode: 'assigned_to_member', household })).toEqual([{ memberId: 'ana', value: 1 }]);
  });

  test('una sola persona', () => {
    const household = { basis: 'equal' as const, members: [{ id: 'ana', weight: 1 }] };
    expect(proposeParticipants({ ...base, mode: 'household_rule', household })).toEqual([{ memberId: 'ana', value: 1 }]);
  });
});

describe('splitByWeights (cambiar el monto sin tocar quiénes participan ni cuánto pesa cada uno)', () => {
  test('en proporción a lo que ya tenía cada uno', () => {
    expect(splitByWeights(3000, [{ memberId: 'a', weight: 334 }, { memberId: 'b', weight: 333 }, { memberId: 'c', weight: 333 }]))
      .toEqual([{ memberId: 'a', amountMinor: 1002 }, { memberId: 'b', amountMinor: 999 }, { memberId: 'c', amountMinor: 999 }]);
  });
  test('los centavos que sobran, por mayor resto y, si empatan, por id', () => {
    const parts = splitByWeights(100, [{ memberId: 'b', weight: 1 }, { memberId: 'a', weight: 1 }, { memberId: 'c', weight: 1 }]);
    expect(parts).toEqual([{ memberId: 'b', amountMinor: 33 }, { memberId: 'a', amountMinor: 34 }, { memberId: 'c', amountMinor: 33 }]);
  });
  test('sin pesos es split_total', () => {
    expect(() => splitByWeights(100, [{ memberId: 'a', weight: 0 }])).toThrow(DomainError);
  });
});
