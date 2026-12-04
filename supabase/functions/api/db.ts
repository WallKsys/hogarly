// Una transacción por llamada, como quien llama: el rol hogarly_api (sin saltear RLS) con la
// identidad verificada, que vale solo dentro de esa transacción.
import postgres from 'postgres';
import { SUPABASE_ROOT_CA } from './supabaseCa.ts';

/** Los datos del token ya verificados, enteros. */
export type Claims = { sub: string; role: 'authenticated' } & Record<string, unknown>;
/** Lo que recibe cada operación: la transacción y la hora del servidor. */
export type Ctx = { tx: postgres.TransactionSql; now: Date };

let sql: postgres.Sql | null = null;

/** Cifrado con el certificado verificado contra la raíz de Supabase (y el nombre del host). */
export type VerifiedSsl = { ca: string; rejectUnauthorized: true };

/**
 * Local: la máquina o la red de Docker (localhost, 127.0.0.1, ::1, host.docker.internal, o un
 * nombre sin puntos como `db`). Una IPv6 literal como `[2600::1]` no cuenta: puede ser cualquiera.
 */
function isLocalHost(hostname: string): boolean {
  if (['localhost', '127.0.0.1', '[::1]', 'host.docker.internal'].includes(hostname)) return true;
  return !hostname.startsWith('[') && !hostname.includes('.');
}

/**
 * Cifrado hacia la base. Fuera de la máquina, siempre verificado contra la raíz de Supabase, diga lo
 * que diga `sslmode` en la URL (el `sslmode=require` del secreto, que solo cifra, sube a verificado:
 * lo que se pasa acá le gana a la URL). En local, sin cifrado salvo que la URL lo pida.
 */
export function sslFor(url: string): { ssl?: VerifiedSsl } {
  return isLocalHost(new URL(url).hostname) ? {} : { ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true } };
}

export function openDatabase(url: string): void {
  sql ??= postgres(url, { max: 3, prepare: false, onnotice: () => {}, ...sslFor(url) });
}

export async function closeDatabase(): Promise<void> {
  await sql?.end({ timeout: 5 });
  sql = null;
}

/** La identidad de la llamada, para `auth.uid()` y las políticas. Se olvida al terminar la transacción. */
export async function setIdentity(tx: postgres.TransactionSql, claims: Claims): Promise<void> {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
}

export function asUser<T>(claims: Claims, work: (ctx: Ctx) => Promise<T>): Promise<T> {
  if (!sql) throw new Error('Falta openDatabase');
  return sql.begin(async (tx) => {
    await setIdentity(tx, claims);
    return work({ tx, now: new Date() });
  }) as Promise<T>;
}
