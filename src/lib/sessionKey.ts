/**
 * Dónde queda guardada la sesión en el celular. Es el nombre que el SDK de Supabase usa por defecto, fijado
 * acá para que no dependa de su versión: con la app sin señal se lee a mano (`SessionProvider`).
 */
export const sessionStorageKey = (url: string): string => `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
