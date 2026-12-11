// Fijos: guardar, confirmar, saltear y sincronizar.
import { DomainError } from '@/domain/errors.ts';
import type { Ctx } from '../db.ts';

// Las operaciones se completan en las tareas siguientes de la entrega 3.
export const saveRecurring = (_ctx: Ctx, _input: unknown): never => { throw new DomainError('not_found'); };
export const confirmOccurrence = (_ctx: Ctx, _input: unknown): never => { throw new DomainError('not_found'); };
export const skipOccurrence = (_ctx: Ctx, _input: unknown): never => { throw new DomainError('not_found'); };
export const syncRecurring = (_ctx: Ctx, _input: unknown): never => { throw new DomainError('not_found'); };
