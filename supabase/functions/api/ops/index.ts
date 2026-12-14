// Registro de operaciones y despacho: el cuerpo se valida contra el contrato antes de abrir la
// transacción. Una app vieja (operación o campo que ya no existe) recibe bad_input.
import { z } from 'zod';
import { contract, type Op, type Output } from '@/contract/index.ts';
import { DomainError } from '@/domain/errors.ts';
import type { Ctx } from '../db.ts';
import { setBudget } from './budget.ts';
import { archiveCategory, saveCategory } from './categories.ts';
import { reportError } from './diagnostics.ts';
import { createHousehold, currentPeriod, setPeriodRule, updateHousehold } from './household.ts';
import { acceptInvitation, createInvitation, invitations, revokeInvitation } from './invitations.ts';
import { archiveCard, archivePaymentMethod, saveCard, savePaymentMethod } from './methods.ts';
import { addUnconnectedMember, deactivateMember, enableFund, leaveHousehold, setHouseholdSplit, updateMember } from './members.ts';
import { cancelPayment, confirmPayment, registerPayment, rejectPayment, undoConfirmation, updatePayment } from './payments.ts';
import { setMyProfile } from './profile.ts';
import { deletePushToken, savePushToken } from './push.ts';
import { createPurchase, createRefund, deletePurchase, moveToNextStatement, updatePurchase } from './purchases.ts';
import { confirmOccurrence, deleteRecurring, saveRecurring, skipOccurrence, syncRecurring } from './recurring.ts';
import { confirmStatement, prepareStatements, setStatementDates } from './statements.ts';

type OpInput<O extends Op> = z.output<(typeof contract)[O]['input']>;

export const ops: { [O in Op]: (ctx: Ctx, input: OpInput<O>) => Promise<Output<O>> } = {
  setMyProfile,
  createHousehold,
  updateHousehold,
  setPeriodRule,
  currentPeriod,
  addUnconnectedMember,
  updateMember,
  setHouseholdSplit,
  deactivateMember,
  enableFund,
  leaveHousehold,
  createInvitation,
  revokeInvitation,
  acceptInvitation,
  invitations,
  savePaymentMethod,
  saveCard,
  archivePaymentMethod,
  archiveCard,
  prepareStatements,
  confirmStatement,
  setStatementDates,
  saveCategory,
  archiveCategory,
  setBudget,
  savePushToken,
  deletePushToken,
  registerPayment,
  updatePayment,
  cancelPayment,
  confirmPayment,
  rejectPayment,
  undoConfirmation,
  createPurchase,
  createRefund,
  updatePurchase,
  deletePurchase,
  moveToNextStatement,
  saveRecurring,
  deleteRecurring,
  confirmOccurrence,
  skipOccurrence,
  syncRecurring,
  reportError,
};

export type Call = { [O in Op]: { op: O; input: OpInput<O> } }[Op];

const body = z.strictObject({ op: z.string(), input: z.unknown() });
const isOp = (op: string): op is Op => Object.hasOwn(contract, op);

export function parseCall(raw: unknown): Call {
  const call = body.safeParse(raw);
  if (!call.success || !isOp(call.data.op)) throw new DomainError('bad_input');
  const input = contract[call.data.op].input.safeParse(call.data.input);
  if (!input.success) throw new DomainError('bad_input');
  return { op: call.data.op, input: input.data } as Call;
}

export function runCall(ctx: Ctx, call: Call): Promise<Output<Op>> {
  return (ops[call.op] as (ctx: Ctx, input: unknown) => Promise<Output<Op>>)(ctx, call.input);
}
