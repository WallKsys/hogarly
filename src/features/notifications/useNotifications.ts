// Engancha el registro del token push y la navegación al tocar un aviso desde la raíz de la app.
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { configureNotificationHandler, registerPushToken } from './push';
import { notificationRoute } from './routes';

type Options = {
  userId: string | null;
  enabled: boolean;
  canNavigate: boolean;
};

export function useNotifications({ userId, enabled, canNavigate }: Options): void {
  const router = useRouter();
  const registeredForRef = useRef<string | null>(null);
  const handledResponseRef = useRef<string | null>(null);

  useEffect(() => {
    configureNotificationHandler();
  }, []);

  // Registra el token una vez por usuario cuando tiene hogar y los avisos prendidos.
  useEffect(() => {
    if (!userId || !enabled || !canNavigate) {
      if (!userId) registeredForRef.current = null;
      return;
    }
    if (registeredForRef.current === userId) return;
    registeredForRef.current = userId;
    void registerPushToken();
  }, [userId, enabled, canNavigate]);

  // Al tocar un aviso (app abierta, en segundo plano o arranque en frío), navega a su ruta.
  useEffect(() => {
    if (!canNavigate) return;

    function handle(response: Notifications.NotificationResponse | null) {
      if (!response) return;
      const id = response.notification.request.identifier;
      if (handledResponseRef.current === id) return;
      const target = notificationRoute(response.notification.request.content.data);
      if (!target) return;
      handledResponseRef.current = id;
      router.push(target);
    }

    void Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, [canNavigate, router]);
}
