// La cola de gastos sin señal: las reglas, sin tocar el almacenamiento ni la red. El guardado y el
// envío están en `storage.ts` y `store.ts`, al lado.
import { contract, type Input } from '@/contract';
import type { ErrorKey } from '@/domain/errors';

/** Cuántas veces se reintenta un error del servidor sin motivo antes de dejarlo en "No enviados". */
export const MAX_ATTEMPTS = 3;

export type Rejection = { key: ErrorKey; reason?: string };

/** `op` deja lugar a otras operaciones más adelante: hoy solo se encolan compras. */
export type OutboxItem = {
  id: string;
  queuedAt: string;
  attempts: number;
  /** El primer intento no tuvo señal: desde ahí se envía aceptando archivados. */
  offline: boolean;
  status: 'waiting' | 'rejected';
  rejection?: Rejection;
} & { op: 'createPurchase'; input: Input<'createPurchase'> };

export type SendFailure = { key: ErrorKey; noSignal: boolean; reason?: string };

type Entry = { op: 'createPurchase'; input: Input<'createPurchase'> };

export function enqueue(items: OutboxItem[], entry: Entry, now: string): OutboxItem[] {
  if (items.some((i) => i.id === entry.input.id)) return items;
  return [...items, { ...entry, id: entry.input.id, queuedAt: now, attempts: 0, offline: false, status: 'waiting' }];
}

export const nextWaiting = (items: OutboxItem[]): OutboxItem | undefined => items.find((i) => i.status === 'waiting');

/** Sin señal o sin sesión: se espera. Un error del servidor sin motivo se reintenta unas veces. El resto es definitivo. */
export function classify(failure: SendFailure, attempts: number): 'stop' | 'reject' {
  if (failure.noSignal || failure.key === 'unauthenticated') return 'stop';
  if (failure.key === 'unexpected') return attempts + 1 < MAX_ATTEMPTS ? 'stop' : 'reject';
  return 'reject';
}

const change = (items: OutboxItem[], id: string, apply: (item: OutboxItem) => OutboxItem) =>
  items.map((i) => (i.id === id ? apply(i) : i));

export const markOffline = (items: OutboxItem[], id: string) => change(items, id, (i) => ({ ...i, offline: true }));
export const markAttempt = (items: OutboxItem[], id: string) => change(items, id, (i) => ({ ...i, attempts: i.attempts + 1 }));
export const markRejected = (items: OutboxItem[], id: string, rejection: Rejection) =>
  change(items, id, (i) => ({ ...i, status: 'rejected', rejection }));
export const retry = (items: OutboxItem[], id: string) =>
  change(items, id, ({ rejection: _gone, ...i }) => ({ ...i, status: 'waiting', attempts: 0 }));
/** Enviado o descartado. */
export const remove = (items: OutboxItem[], id: string) => items.filter((i) => i.id !== id);

export function counts(items: OutboxItem[]): { waiting: number; rejected: number } {
  const rejected = items.filter((i) => i.status === 'rejected').length;
  return { waiting: items.length - rejected, rejected };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Lo guardado puede venir de otra versión de la app: lo desconocido se descarta y lo que ya no cumple el contrato queda rechazado. */
export function parseStored(raw: unknown): OutboxItem[] {
  if (!Array.isArray(raw)) return [];
  const items: OutboxItem[] = [];
  for (const entry of raw as unknown[]) {
    if (!isRecord(entry) || entry.op !== 'createPurchase' || typeof entry.id !== 'string') continue;
    const item = entry as unknown as OutboxItem;
    items.push(contract.createPurchase.input.safeParse(item.input).success
      ? item
      : { ...item, status: 'rejected', rejection: { key: 'bad_input' } });
  }
  return items;
}
