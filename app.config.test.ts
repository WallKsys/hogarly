import config from './app.config';

test('los respaldos de Android no copian la sesión ni los datos de la app', () => {
  expect(config.android?.allowBackup).toBe(false);
});
