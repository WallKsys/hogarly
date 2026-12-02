import { Text, View } from 'react-native';
import { es } from '@/i18n/es';

export default function Index() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Text>{es.appName}</Text>
    </View>
  );
}
