import { ApiError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

/**
 * Para los errores de cualquier consulta o escritura: si el servidor no reconoce la sesión, se
 * intenta renovar. Si ya no sirve, Supabase la cierra y `SessionProvider` lo informa como vencida.
 */
export function checkSessionIfRejected(error: unknown): void {
  const rejected = (error instanceof ApiError && error.key === 'unauthenticated')
    || (error as { code?: unknown } | null)?.code === 'PGRST301';
  if (rejected) void supabase.auth.refreshSession().catch(() => {});
}
