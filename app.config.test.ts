import config from './app.config';

test('los respaldos de Android no copian la sesión ni los datos de la app', () => {
  expect(config.android?.allowBackup).toBe(false);
});

test('las actualizaciones a distancia llegan al APK de prueba y solo si es compatible con lo instalado', () => {
  expect(config.updates?.url).toBe(`https://u.expo.dev/${config.extra?.eas.projectId}`);
  // Si cambia algo nativo, la versión cambia sola y el APK viejo no recibe lo que no puede correr.
  expect(config.runtimeVersion).toEqual({ policy: 'fingerprint' });
  expect(require('./eas.json').build.preview.channel).toBe('preview');
});
