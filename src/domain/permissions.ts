// Roles y permisos dentro del hogar. Los usa la función para decidir y la app para mostrar lo que
// se puede hacer. Los imports llevan la extensión porque Deno también carga este archivo.
import type { RuleReason } from './errors.ts';
import type { Scope } from './expenseSplit.ts';

/** Un miembro activo del hogar. */
export type Member = {
  id: string;
  name: string;
  kind: 'person' | 'fund';
  /** `null`: no usa la app. */
  userId: string | null;
  role: 'admin' | 'member';
  guardianId: string | null;
  /** Como en la base: 1 o 0 en partes iguales; 0 a 100 en porcentajes. */
  weight: number;
};

/** Por quiénes puede hacerse cargo de un medio: todos si administra; si no, él y quienes tiene a cargo. */
export function payersFor(me: Member, all: Member[]): Member[] {
  if (me.role === 'admin') return all;
  return all.filter((m) => m.id === me.id || (m.userId === null && m.guardianId === me.id));
}

/** Si puede crear, editar, fechar y archivar un medio que paga esa persona (`null`: nadie, como el efectivo). */
export function canManage(payerId: string | null, me: Member, all: Member[]): boolean {
  return me.role === 'admin' || payersFor(me, all).some((m) => m.id === payerId);
}

/** Lo que frena una salida. Son motivos de `rule`: la función devuelve el primero. */
export type ExitBlocker = Extract<RuleReason, 'last_admin' | 'has_wards'>;

const admins = (all: Member[]) => all.filter((m) => m.role === 'admin');

export function canDropRole(member: Member, all: Member[]): boolean {
  return member.role === 'admin' && admins(all).length > 1;
}

/** Lo que falta resolver antes de que alguien salga (`all`: los miembros activos). */
export function exitBlockers(member: Member, all: Member[]): ExitBlocker[] {
  const blockers: ExitBlocker[] = [];
  if (member.role === 'admin' && !canDropRole(member, all)) blockers.push('last_admin');
  if (all.some((m) => m.guardianId === member.id)) blockers.push('has_wards');
  return blockers;
}

/**
 * Quién responde por alguien sin la app o por el fondo: una persona registrada. Por los pagos de
 * quien sale, además, un administrador.
 */
export function canBeGuardian(guardian: Member, { admin }: { admin: boolean }): boolean {
  return guardian.kind === 'person' && guardian.userId !== null && (!admin || guardian.role === 'admin');
}

/**
 * Quién edita o borra un gasto: quien lo cargó; un administrador, también lo común y lo que
 * cargó alguien sin usuario. Que lo vea lo decide la base (RLS).
 */
export function canEditExpense(me: Member, createdBy: Member, scope: Scope): boolean {
  return me.id === createdBy.id || (me.role === 'admin' && (scope === 'common' || createdBy.userId === null));
}

/** `canEditExpense` a partir de los miembros del hogar. Sin el autor entre ellos, no. */
export function canEditRecord(members: Member[], callerId: string, createdById: string, scope: Scope): boolean {
  const caller = members.find((m) => m.id === callerId)!;
  const author = members.find((m) => m.id === createdById);
  return author !== undefined && canEditExpense(caller, author, scope);
}

export type ExitBalancePolicy = 'clear' | 'needs_warning' | 'blocked';

/**
 * Regla de salida con saldos o pagos pendientes (diseño 5.1):
 * - Sin deudas ni pagos pendientes -> 'clear'.
 * - Si hay un administrador ajeno a esas deudas: solo un administrador ajeno puede sacarlo (con
 *   aviso); quien sale u otro administrador involucrado queda bloqueado.
 * - Si no hay ningún administrador ajeno (ej. hogar de dos personas): sale o saca con aviso.
 */
export function exitBalancePolicy(input: {
  callerId: string;
  leaverId: string;
  activeAdmins: string[];
  counterparties: string[];
}): ExitBalancePolicy {
  if (input.counterparties.length === 0) return 'clear';
  const involved = new Set(input.counterparties);
  const neutralAdmins = input.activeAdmins.filter((id) => id !== input.leaverId && !involved.has(id));
  if (neutralAdmins.length === 0) return 'needs_warning';
  return neutralAdmins.includes(input.callerId) ? 'needs_warning' : 'blocked';
}
