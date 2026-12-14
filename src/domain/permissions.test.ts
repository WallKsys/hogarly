// Los casos de roles, responsables y salida de 110_members, con los mismos miembros.
import { canBeGuardian, canDropRole, canEditExpense, canEditRecord, canManage, exitBalancePolicy, exitBlockers, payersFor, type Member } from '@/domain/permissions';

const member = (id: string, change: Partial<Member> = {}): Member => ({
  id, name: id, kind: 'person', userId: `u-${id}`, role: 'member', guardianId: null, weight: 0, ...change,
});

test('no se puede quitar el rol al último administrador', () => {
  const ana = member('ana', { role: 'admin' });
  const beto = member('beto', { role: 'admin' });
  expect(canDropRole(ana, [ana, member('caro')])).toBe(false);
  expect(canDropRole(ana, [ana, beto])).toBe(true);
  expect(canDropRole(member('caro'), [ana, beto])).toBe(false);
});

test('explica qué falta para que alguien salga', () => {
  const ana = member('ana', { role: 'admin', weight: 70 });
  const beto = member('beto', { weight: 30 });
  const abuela = member('abuela', { userId: null, guardianId: 'beto' });
  const all = [ana, beto, abuela];
  expect(exitBlockers(beto, all)).toEqual(['has_wards']);
  expect(exitBlockers(ana, all)).toEqual(['last_admin']);
  expect(exitBlockers(abuela, all)).toEqual([]);
});

test('el fondo a cargo de alguien también lo frena', () => {
  const ana = member('ana', { role: 'admin', weight: 1 });
  const caro = member('caro', { weight: 1 });
  const fondo = member('fondo', { kind: 'fund', userId: null, guardianId: 'caro' });
  expect(exitBlockers(caro, [ana, caro, fondo])).toEqual(['has_wards']);
});

test('tener la única parte del reparto no frena la salida', () => {
  const ana = member('ana', { role: 'admin', weight: 0 });
  const beto = member('beto', { weight: 1 });
  expect(exitBlockers(beto, [ana, beto])).toEqual([]);
});

describe('responsables', () => {
  const ana = member('ana', { role: 'admin' });
  const caro = member('caro');
  const abuela = member('abuela', { userId: null, guardianId: 'ana' });
  const fondo = member('fondo', { kind: 'fund', userId: null, guardianId: 'ana' });

  test('de alguien sin la app responde una persona registrada', () => {
    expect(canBeGuardian(ana, { admin: false })).toBe(true);
    expect(canBeGuardian(caro, { admin: false })).toBe(true);
    expect(canBeGuardian(abuela, { admin: false })).toBe(false);
    expect(canBeGuardian(fondo, { admin: false })).toBe(false);
  });

  test('de los pagos de quien sale responde un administrador', () => {
    expect(canBeGuardian(ana, { admin: true })).toBe(true);
    expect(canBeGuardian(caro, { admin: true })).toBe(false);
  });
});

test('quien no administra maneja sus medios y los de quienes tiene a cargo', () => {
  const ana = member('ana', { role: 'admin' });
  const beto = member('beto');
  const nene = member('nene', { userId: null, guardianId: 'beto' });
  const abuela = member('abuela', { userId: null, guardianId: 'ana' });
  const all = [ana, beto, nene, abuela];
  expect(payersFor(beto, all).map((m) => m.id)).toEqual(['beto', 'nene']);
  expect(payersFor(ana, all)).toEqual(all);
  expect(canManage('nene', beto, all)).toBe(true);
  expect(canManage('abuela', beto, all)).toBe(false);
  expect(canManage(null, ana, all)).toBe(true);
});

describe('canEditExpense', () => {
  const ana = member('ana', { role: 'admin' });
  const beto = member('beto');
  const caro = member('caro');
  const abuela = member('abuela', { userId: null, guardianId: 'ana' });

  test('quien lo cargó siempre puede', () => {
    expect(canEditExpense(beto, beto, 'personal')).toBe(true);
  });
  test('otro miembro común no', () => {
    expect(canEditExpense(caro, beto, 'common')).toBe(false);
  });
  test('un administrador, lo común y lo cargado por miembros sin usuario', () => {
    expect(canEditExpense(ana, beto, 'common')).toBe(true);
    expect(canEditExpense(ana, abuela, 'personal')).toBe(true);
  });
  test('un administrador no edita lo personal o parcial que cargó otro con usuario', () => {
    expect(canEditExpense(ana, beto, 'personal')).toBe(false);
    expect(canEditExpense(ana, beto, 'partial')).toBe(false);
  });
});

describe('exitBalancePolicy', () => {
  test('sin deudas ni pagos pendientes es clear', () => {
    expect(exitBalancePolicy({ callerId: 'beto', leaverId: 'beto', activeAdmins: ['ana'], counterparties: [] })).toBe('clear');
  });

  test('con admin ajeno a la deuda: el que sale y el admin involucrado quedan bloqueados, el ajeno puede con aviso', () => {
    expect(exitBalancePolicy({ callerId: 'caro', leaverId: 'caro', activeAdmins: ['ana', 'beto'], counterparties: ['ana'] })).toBe('blocked');
    expect(exitBalancePolicy({ callerId: 'ana', leaverId: 'caro', activeAdmins: ['ana', 'beto'], counterparties: ['ana'] })).toBe('blocked');
    expect(exitBalancePolicy({ callerId: 'beto', leaverId: 'caro', activeAdmins: ['ana', 'beto'], counterparties: ['ana'] })).toBe('needs_warning');
  });

  test('sin ningún admin ajeno (ej. hogar de dos personas donde el otro es la contraparte): sale o saca con aviso', () => {
    expect(exitBalancePolicy({ callerId: 'beto', leaverId: 'beto', activeAdmins: ['ana'], counterparties: ['ana'] })).toBe('needs_warning');
    expect(exitBalancePolicy({ callerId: 'ana', leaverId: 'beto', activeAdmins: ['ana'], counterparties: ['ana'] })).toBe('needs_warning');
  });
});

describe('canEditRecord', () => {
  const members = [member('ana', { role: 'admin' }), member('beto')];

  test('con el autor en el hogar, vale la regla de canEditExpense', () => {
    expect(canEditRecord(members, 'ana', 'beto', 'common')).toBe(true);
    expect(canEditRecord(members, 'beto', 'ana', 'common')).toBe(false);
  });
  test('sin su autor entre los miembros, nadie', () => {
    expect(canEditRecord(members, 'ana', 'otro', 'common')).toBe(false);
  });
});
