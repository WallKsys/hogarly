import { useQuery } from '@tanstack/react-query';
import { router, Tabs } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchSettlement, settlementKey } from '@/features/household/settlement';
import { es } from '@/i18n/es';
import { Icon, type IconName } from '@/ui/Icon';
import { makeStyles, useTheme } from '@/ui/theme';

const icon = (name: IconName) => ({ color }: { color: unknown }) => <Icon name={name} color={color as string} />;

/** El botón destacado: cargar no es una pestaña, abre la carga. */
function LoadButton() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={es.nav.load} onPress={() => router.push('/carga')} style={styles.slot}>
      <View style={styles.pill}>
        <Icon name="plus" size={20} color={colors.onAccent} />
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.label}>{es.nav.load}</Text>
      </View>
    </Pressable>
  );
}

export default function TabsLayout() {
  const { userId } = useSession();
  const { colors } = useTheme();
  // Saldos solo si el hogar divide gastos. Mientras no se sabe, no se ofrece.
  const settlement = useQuery({ queryKey: settlementKey(userId), queryFn: fetchSettlement });
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.accent,
      tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line },
    }}
    >
      <Tabs.Screen name="index" options={{ title: es.home.tab, tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="gastos" options={{ title: es.expenses.tab, tabBarIcon: icon('format-list-bulleted') }} />
      <Tabs.Screen name="saldos" options={{ title: es.balances.tab, tabBarIcon: icon('swap-horizontal'), href: settlement.data === true ? undefined : null }} />
      <Tabs.Screen name="nuevo" options={{ title: es.nav.load, tabBarButton: () => <LoadButton /> }} />
    </Tabs>
  );
}

const useStyles = makeStyles((c) => ({
  slot: { flex: 1.3, alignItems: 'center', justifyContent: 'center' },
  pill: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.accent },
  label: { fontSize: 14, fontWeight: '700', color: c.onAccent },
}));
