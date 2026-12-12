import { render, screen } from '@testing-library/react-native';
import { es } from '@/i18n/es';
import { AppVersion } from '@/ui/AppVersion';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.1.0' } } }));
jest.mock('expo-updates', () => ({ __esModule: true, createdAt: null, isEmbeddedLaunch: true }));
const updates = jest.requireMock('expo-updates') as { createdAt: Date | null; isEmbeddedLaunch: boolean };

const at = new Date(2026, 11, 12, 18, 10);
const when = at.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });

test.each([
  ['con lo que trajo el APK', at, true, es.settings.versionApk('0.1.0', when)],
  ['con una actualización a distancia', at, false, es.settings.versionUpdate('0.1.0', when)],
  ['en desarrollo, sin fecha', null, true, es.settings.versionOnly('0.1.0')],
])('dice qué versión corre: %s', async (_, createdAt, embedded, text) => {
  updates.createdAt = createdAt;
  updates.isEmbeddedLaunch = embedded;
  await render(<AppVersion />);
  expect(screen.getByText(text)).toBeTruthy();
});
