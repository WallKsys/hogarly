// Compras: crear, editar, borrar y mover de resumen. Provisorio: lo reemplazan las tareas 5 y 6.
import { DomainError } from '@/domain/errors.ts';
import type { Ctx } from '../db.ts';

const pending = (): never => { throw new DomainError('bad_input'); };

export const createPurchase = (_ctx: Ctx, _input: unknown): Promise<never> => Promise.resolve(pending());
export const updatePurchase = (_ctx: Ctx, _input: unknown): Promise<never> => Promise.resolve(pending());
export const deletePurchase = (_ctx: Ctx, _input: unknown): Promise<never> => Promise.resolve(pending());
export const moveToNextStatement = (_ctx: Ctx, _input: unknown): Promise<never> => Promise.resolve(pending());
