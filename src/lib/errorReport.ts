// Lo que se rompe en la app se manda a `api`. El envío se pone desde `app/_layout.tsx`: así las
// pantallas de falla no dependen del cliente de Supabase. Informar nunca puede romper nada.
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import type { Input } from '@/contract';

type Send = (input: Input<'reportError'>) => Promise<unknown>;

const PER_OPENING = 5;

let send: Send | null = null;
const reported = new Set<string>();

export function setErrorSender(next: Send): void {
  send = next;
}

/** Para las pruebas: como recién abierta. */
export function resetReports(): void {
  send = null;
  reported.clear();
}

export function reportError(error: unknown, screen: string): void {
  try {
    const known = error instanceof Error ? error : null;
    const message = (known ? known.message || known.name : String(error) || 'sin mensaje').slice(0, 500);
    const key = `${screen}\n${message}`;
    // Una pantalla que falla en cada dibujo no puede dar una ráfaga.
    if (!send || reported.has(key) || reported.size >= PER_OPENING) return;
    reported.add(key);
    const appVersion = `${Constants.expoConfig?.version ?? ''} ${Updates.updateId?.slice(0, 8) ?? 'apk'}`;
    void send({ message, stack: (known?.stack ?? '').slice(0, 4000), screen: screen.slice(0, 100), appVersion }).catch(() => {});
  } catch {
    // Sin señal, sin sesión o una `api` vieja: se pierde.
  }
}

type Handler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtils = { getGlobalHandler: () => Handler; setGlobalHandler: (handler: Handler) => void };

/** Los errores de JavaScript que nadie atrapa. Sigue al manejador que había. */
export function installGlobalReporter(): void {
  const utils = (globalThis as { ErrorUtils?: ErrorUtils }).ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    reportError(error, 'global');
    previous(error, isFatal);
  });
}
