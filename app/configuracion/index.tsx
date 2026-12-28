import { useRouter } from 'expo-router';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { DefaultCurrencyRow } from '@/features/household/DefaultCurrencyRow';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { AppVersion } from '@/ui/AppVersion';
import { Circle, Group, Row, Screen } from '@/ui/controls';
import type { IconGroup } from '@/ui/categoryIconSet';
import { Icon, type IconName } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { ThemeToggle } from '@/ui/ThemeToggle';
import { ScreenHelp } from '@/features/help/ScreenHelp';
import { TourRow } from '@/features/help/TourGate';

export default function Settings() {
  const router = useRouter();
  const { isAdmin } = useMembers();
  const { colors } = useTheme();
  const entry = (icon: IconName, label: string, href: Parameters<typeof router.push>[0], tint: IconGroup) => (
    <Row key={label} label={label} leading={<Circle tint={tint}><Icon name={icon} color={colors.accent} /></Circle>} onPress={() => router.push(href)} />
  );
  return (
    <Screen back title={es.settings.title} action={<><ThemeToggle /><ScreenHelp id="configuracion" /></>}>
      <Group title={es.settings.account}>
        {entry('account-circle-outline', es.settings.profile, '/configuracion/perfil', 'ropa')}
        {entry('logout-variant', es.leave.title, '/configuracion/salir', 'transporte')}
      </Group>
      <Group title={es.settings.household}>
        {entry('account-group-outline', es.members.title, '/configuracion/miembros', 'comida')}
        {isAdmin && entry('chart-pie', es.split.title, '/configuracion/reparto', 'trabajo')}
        {isAdmin && entry('email-plus-outline', es.invitations.title, '/configuracion/invitaciones', 'viajes')}
        {isAdmin && entry('calendar-month-outline', es.settings.period, '/configuracion/periodo', 'ocio')}
        {isAdmin && <DefaultCurrencyRow />}
        {isAdmin && entry('speedometer', es.budget.title, '/configuracion/tope', 'servicios')}
        {entry('credit-card-outline', es.methods.title, '/configuracion/medios', 'trabajo')}
        {entry('shape-outline', es.categories.title, '/configuracion/categorias', 'ocio')}
      </Group>
      <Group title={es.help.title}>
        {entry('help-circle-outline', es.help.how, '/configuracion/ayuda', 'salud')}
        <TourRow key="tour" />
        {entry('information-outline', es.about.title, '/configuracion/acerca', 'hogar')}
      </Group>
      <SignOutButton />
      <AppVersion />
    </Screen>
  );
}
