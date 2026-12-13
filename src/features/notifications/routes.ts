// Rutas válidas a las que puede llevar tocar un aviso push (coinciden con `send-notifications/format.ts`).
const ALLOWED_ROUTES = ['/(tabs)', '/(tabs)/saldos'] as const;

export type NotificationRoute = (typeof ALLOWED_ROUTES)[number];

export function notificationRoute(data: unknown): NotificationRoute | null {
  if (!data || typeof data !== 'object') return null;
  const route = (data as { route?: unknown }).route;
  if (typeof route !== 'string') return null;
  return (ALLOWED_ROUTES as readonly string[]).includes(route) ? (route as NotificationRoute) : null;
}
