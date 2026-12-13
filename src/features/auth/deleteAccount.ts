// Invoca la Edge Function `delete-account` para borrar la cuenta del usuario autenticado.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { ERROR_KEYS, type ErrorKey } from '@/domain/errors';
import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

export async function deleteMyAccount(allowBalance = false): Promise<{ householdDeleted: boolean }> {
  let body: unknown = null;
  let status = 0;
  let answered = false;
  try {
    const { data, error } = await supabase.functions.invoke('delete-account', { body: { confirm: 'BORRAR', ...(allowBalance && { allowBalance: true }) } });
    if (error instanceof FunctionsHttpError) {
      answered = true;
      status = error.context.status;
      body = await error.context.json();
    } else if (!error) {
      answered = true;
      body = data;
    }
  } catch {
    // Sin señal o respuesta inesperada.
  }
  const reply = body as { ok?: boolean; result?: { householdDeleted?: boolean }; error?: { key?: unknown } } | null;
  if (!reply || typeof reply !== 'object' || typeof reply.ok !== 'boolean') {
    if (status === 401) throw new ApiError('unauthenticated');
    throw new ApiError('unexpected', answered ? {} : { noSignal: true });
  }
  if (!reply.ok) {
    const key = (ERROR_KEYS as readonly unknown[]).includes(reply.error?.key) ? (reply.error!.key as ErrorKey) : 'unexpected';
    throw new ApiError(key, reply.error);
  }
  return { householdDeleted: Boolean(reply.result?.householdDeleted) };
}
