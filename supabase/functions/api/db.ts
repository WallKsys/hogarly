// Una transacción por llamada, como quien llama: el rol hogarly_api (sin saltear RLS) con la
// identidad verificada, que vale solo dentro de esa transacción.
import postgres from 'postgres';

/** Los datos del token ya verificados, enteros. */
export type Claims = { sub: string; role: 'authenticated' } & Record<string, unknown>;
/** Lo que recibe cada operación: la transacción y la hora del servidor. */
export type Ctx = { tx: postgres.TransactionSql; now: Date };

let sql: postgres.Sql | null = null;

/**
 * Cifrado hacia la base: lo que diga la URL (`sslmode`); si no dice nada, obligatorio salvo en la
 * máquina o en la red de Docker local (localhost, 127.0.0.1, o un nombre sin puntos como `db`).
 */
export function sslFor(url: string): { ssl?: 'require' } {
  const parsed = new URL(url);
  if (parsed.searchParams.has('sslmode') || parsed.searchParams.has('ssl')) return {};
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  const local = ['localhost', '127.0.0.1', '::1', 'host.docker.internal'].includes(host) || !host.includes('.');
  return local ? {} : { ssl: 'require' };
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
