import { existsSync } from 'node:fs';
import { join } from 'node:path';
import config from '../../app.config';
import { palettes } from './theme';

const green = palettes.light.hero;

const splash = () => {
  const plugin = config.plugins?.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen');
  return (plugin as [string, { backgroundColor: string; image: string; dark?: { backgroundColor: string } }])[1];
};

test('el ícono de Android va sobre el verde de la app', () => {
  expect(config.android?.adaptiveIcon?.backgroundColor).toBe(green);
});

// En oscuro la pantalla de inicio era blanca: un destello al abrir la app.
test('la pantalla de inicio es del mismo verde en claro y en oscuro', () => {
  expect(splash().backgroundColor).toBe(green);
  expect(splash().dark?.backgroundColor).toBe(green);
});

test('las imágenes de marca que pide la configuración existen', () => {
  const images = [
    config.icon,
    config.android?.adaptiveIcon?.foregroundImage,
    config.android?.adaptiveIcon?.monochromeImage,
    splash().image,
  ];
  for (const image of images) expect({ image, exists: existsSync(join(__dirname, '../..', image!)) }).toEqual({ image, exists: true });
});
