// Lógica de despacho de avisos: encola resúmenes vencidos sin confirmar y envía la cola pendiente
// por la API de Expo Push, borrando tokens inválidos (DeviceNotRegistered).
import type postgres from 'postgres';
import { formatNotification, type OutboxPayload } from './format.ts';

export type Db = postgres.Sql | postgres.TransactionSql;

export type ExpoPushMessage = {
  to: string;
  sound?: 'default';
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

export type ExpoPushTicket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

export type SendExpoPush = (messages: ExpoPushMessage[]) => Promise<ExpoPushTicket[]>;

export type DispatchResult = {
  enqueuedStatements: number;
  processed: number;
  sent: number;
  removedTokens: number;
};

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH_SIZE = 100;

export async function sendViaExpo(messages: ExpoPushMessage[], accessToken?: string): Promise<ExpoPushTicket[]> {
  if (messages.length === 0) return [];
  const tickets: ExpoPushTicket[] = [];
  for (let i = 0; i < messages.length; i += EXPO_BATCH_SIZE) {
    const batch = messages.slice(i, i + EXPO_BATCH_SIZE);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(batch),
    });
    if (!res.ok) {
      throw new Error(`Expo Push API respondió ${res.status}`);
    }
    const json = (await res.json()) as { data?: ExpoPushTicket[] };
    tickets.push(...(json.data ?? []));
  }
  return tickets;
}

/**
 * Encola recordatorios para resúmenes en estado `estimated` cuya fecha de cierre ya llegó
 * (en la zona horaria del hogar). Avisa una vez por resumen a admins activos y al titular/asignado
 * del medio si tienen los avisos prendidos. Solo de día (9 a 21) en la zona de cada hogar.
 */
export async function enqueueDueStatements(sql: Db, now = new Date()): Promise<number> {
  const inserted = await sql<{ id: number }[]>`
    insert into private.notification_outbox (user_id, dedupe_key, payload)
    select distinct m.user_id,
           'statement:close:' || cs.id::text,
           jsonb_build_object(
             'type', 'statement_close',
             'statementId', cs.id,
             'methodName', pm.name,
             'closesOn', cs.closes_on::text,
             'route', '/(tabs)'
           )
      from public.card_statements cs
      join public.payment_methods pm on pm.id = cs.payment_method_id
      join public.households h on h.id = cs.household_id
      join public.household_members m on m.household_id = cs.household_id
     where cs.status = 'estimated'
       and pm.archived_at is null
       and cs.closes_on <= (${now}::timestamptz at time zone h.time_zone)::date
       and extract(hour from (${now}::timestamptz at time zone h.time_zone)) between 9 and 20
       and m.status = 'active'
       and m.user_id is not null
       and m.notifications_enabled = true
       and (m.role = 'admin' or m.id = pm.payer_member_id or m.id = pm.assigned_member_id)
    on conflict (user_id, dedupe_key) do nothing
    returning id`;
  return inserted.length;
}

type OutboxRow = {
  id: number;
  user_id: string;
  payload: OutboxPayload;
};

/**
 * Despacha hasta `limit` avisos pendientes de `private.notification_outbox`.
 * Respeta `notifications_enabled` actual, elimina tokens `DeviceNotRegistered` y marca `sent_at`.
 */
export async function dispatchOutbox(
  sql: Db,
  sendPush: SendExpoPush = sendViaExpo,
  options: { now?: Date; limit?: number; checkStatements?: boolean } = {},
): Promise<DispatchResult> {
  const now = options.now ?? new Date();
  const limit = options.limit ?? 100;
  const enqueuedStatements = options.checkStatements ? await enqueueDueStatements(sql, now) : 0;

  // Primero se toman (quedan marcados) y después se envían: otro despacho a la vez no los repite.
  const taken = await sql<OutboxRow[]>`
    update private.notification_outbox set sent_at = ${now}
     where id in (select id from private.notification_outbox
                   where sent_at is null order by id limit ${limit} for update skip locked)
    returning id, user_id, payload`;
  const rows = [...taken].sort((a, b) => Number(a.id) - Number(b.id));

  if (rows.length === 0) {
    return { enqueuedStatements, processed: 0, sent: 0, removedTokens: 0 };
  }

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const tokenRows = await sql<{ user_id: string; token: string }[]>`
    select pt.user_id, pt.token
      from public.push_tokens pt
     where pt.user_id = any(${userIds}::uuid[])
       and exists (
         select 1 from public.household_members m
          where m.user_id = pt.user_id
            and m.status = 'active'
            and m.notifications_enabled = true
       )`;

  const tokensByUser = new Map<string, string[]>();
  for (const row of tokenRows) {
    const list = tokensByUser.get(row.user_id) ?? [];
    list.push(row.token);
    tokensByUser.set(row.user_id, list);
  }

  const messages: ExpoPushMessage[] = [];
  for (const row of rows) {
    const tokens = tokensByUser.get(row.user_id);
    if (!tokens || tokens.length === 0) continue;
    const content = formatNotification(row.payload);
    for (const token of tokens) {
      messages.push({
        to: token,
        sound: 'default',
        title: content.title,
        body: content.body,
        data: content.data,
      });
    }
  }

  const deadTokens = new Set<string>();
  let sent = 0;

  if (messages.length > 0) {
    const tickets = await sendPush(messages).catch(async (e: unknown) => {
      // No salió nada: vuelven a la cola para el próximo despacho.
      await sql`update private.notification_outbox set sent_at = null where id = any(${rows.map((r) => r.id)}::bigint[])`;
      throw e;
    });
    for (let i = 0; i < tickets.length; i++) {
      const ticket = tickets[i];
      const msg = messages[i];
      if (!ticket || !msg) continue;
      if (ticket.status === 'ok') {
        sent += 1;
      } else if (ticket.details?.error === 'DeviceNotRegistered') {
        deadTokens.add(msg.to);
      }
    }
  }

  if (deadTokens.size > 0) {
    await sql`delete from public.push_tokens where token = any(${[...deadTokens]}::text[])`;
  }

  return {
    enqueuedStatements,
    processed: rows.length,
    sent,
    removedTokens: deadTokens.size,
  };
}
