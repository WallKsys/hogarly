import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { es } from '@/i18n/es';
import { Help } from '@/ui/controls';

/** Qué versión corre este celular y desde cuándo: sirve para saber si una actualización a distancia ya llegó. */
export function AppVersion() {
  const version = Constants.expoConfig?.version ?? '';
  const when = Updates.createdAt?.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
  return <Help>{!when ? es.settings.versionOnly(version) : Updates.isEmbeddedLaunch ? es.settings.versionApk(version, when) : es.settings.versionUpdate(version, when)}</Help>;
}
