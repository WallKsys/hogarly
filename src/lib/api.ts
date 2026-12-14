// Cliente de la función `api`: toda escritura de la app pasa por acá.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { contract, type Input, type Op, type Output } from '@/contract';
import { ERROR_KEYS, type ErrorKey } from '@/domain/errors';
import { es } from '@/i18n/es';
import { supabase } from '@/lib/supabase';

export class ApiError extends Error {
  constructor(readonly key: ErrorKey, readonly data: Record<string, unknown> = {}) {
    super(key);
    this.name = 'ApiError';
  }
}

type Reply = { ok: true; result: unknown } | { ok: false; error: { key: ErrorKey } & Record<string, unknown> };

const isReply = (body: unknown): body is Reply => {
  const reply = body as Partial<Reply> | null;
  if (typeof reply !== 'object' || reply === null) return false;
  if (reply.ok === true) return 'result' in reply;
  return reply.ok === false && (ERROR_KEYS as readonly unknown[]).includes((reply.error as { key?: unknown } | undefined)?.key);
};

export async function callApi<O extends Op>(op: O, input: Input<O>): Promise<Output<O>> {
  let body: unknown = null;
  let status = 0;
  // Sin respuesta HTTP no hubo señal: lo que se mandó puede haberse perdido y se puede reenviar.
  let answered = false;
  try {
    const { data, error } = await supabase.functions.invoke('api', { body: { op, input } });
    if (error instanceof FunctionsHttpError) {
      // Con un código de error, el cuerpo con la clave viene en la respuesta.
      answered = true;
      status = error.context.status;
      body = await error.context.json();
    } else if (!error) {
      answered = true;
      body = data;
    }
  } catch {
    // Sin red o una respuesta que no es JSON: queda como inesperado.
  }
  if (!isReply(body)) {
    if (status === 401) throw new ApiError('unauthenticated'); // la puerta de Supabase rechazó el token
    throw new ApiError('unexpected', answered ? {} : { noSignal: true });
  }
  if (!body.ok) {
    const { key, ...data } = body.error;
    throw new ApiError(key, data);
  }
  const result = contract[op].output.safeParse(body.result);
  if (!result.success) throw new ApiError('unexpected');
  return result.data as Output<O>;
}

/** La llamada no llegó a una respuesta del servidor (sin red o cortada): se puede reintentar. */
export const isNoSignal = (error: unknown): boolean => error instanceof ApiError && error.data.noSignal === true;

/** Sin red. Las lecturas de Supabase no lanzan `ApiError`: se reconocen por el mensaje de `fetch`. */
export const isOffline = (error: unknown): boolean =>
  isNoSignal(error) || /network request failed|failed to fetch/i.test(String((error as { message?: unknown } | null)?.message ?? ''));

/** El texto de un error para mostrar; si es una regla, el del motivo cuando lo tiene. */
export const errorText = (error: unknown): string | undefined => {
  if (!error) return undefined;
  if (!(error instanceof ApiError)) return es.errors.unexpected;
  if (isNoSignal(error)) return es.errors.noSignal;
  const reasons: Record<string, string> = es.errors.reasons;
  const reason = error.key === 'rule' ? reasons[String(error.data.reason)] : undefined;
  return reason ?? es.errors[error.key];
};
