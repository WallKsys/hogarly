import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Hogarly',
  slug: 'hogarly',
  scheme: 'hogarly',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  platforms: ['android', 'ios'],
  android: {
    package: 'com.hogarly.app',
    // La sesión y, desde la fase 3, la cola de gastos viven en los datos de la app: un respaldo
    // en la nube permitiría restaurarlos en otro celular y entrar sin pasar por Google.
    allowBackup: false,
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
  },
  plugins: ['expo-router', 'expo-localization', '@react-native-community/datetimepicker'],
  extra: { eas: { projectId: '71aca218-c648-4766-b611-327fae53cb66' } },
  // Actualizaciones a distancia (docs/entornos.md). La app las busca al abrirse y las usa la vez siguiente.
  updates: { url: 'https://u.expo.dev/71aca218-c648-4766-b611-327fae53cb66' },
  runtimeVersion: { policy: 'fingerprint' },
};

export default config;
