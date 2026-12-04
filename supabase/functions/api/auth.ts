// Identidad de quien llama: el token lo verifica Supabase Auth (firma y vencimiento).
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { DomainError } from '@/domain/errors.ts';
import type { Claims } from './db.ts';

/** `supabase.auth.getClaims`, recibido por parámetro para probarlo sin Auth. */
export type GetClaims = (token: string) => Promise<{
  data: { claims: Record<string, unknown> } | null;
  error: unknown;
}>;

/**
 * Solo sirve una sesión de usuario: token inválido, vencido o de otro rol es `unauthenticated`.
 * Si Auth no se alcanza o falla, la sesión no venció: el error sigue como inesperado (500, al log).
 */
export async function verify(header: string | null, getClaims: GetClaims): Promise<Claims> {
  const token = header?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new DomainError('unauthenticated');
  const { data, error } = await getClaims(token);
  if (error) {
    const status = (error as { status?: unknown }).status;
    if (isAuthRetryableFetchError(error) || (typeof status === 'number' && status >= 500)) throw error;
    throw new DomainError('unauthenticated');
  }
  const claims = data?.claims;
  if (!claims || claims.role !== 'authenticated' || typeof claims.sub !== 'string' || !claims.sub) {
    throw new DomainError('unauthenticated');
  }
  return claims as Claims;
}
