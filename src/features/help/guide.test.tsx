import { fireEvent, screen } from '@testing-library/react-native';
import Configuracion from '../../../app/configuracion';
import Lista from '../../../app/configuracion/ayuda';
import Tema from '../../../app/configuracion/ayuda/[tema]';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchMembers } from '@/features/members/api';
import { es } from '@/i18n/es';
import { guide } from '@/i18n/guide';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/api', () => ({ signOut: jest.fn() }));
jest.mock('@/features/outbox/OutboxProvider', () => ({ ...jest.requireActual('@/features/outbox/OutboxProvider'), useOutbox: () => ({ waiting: 0, rejected: 0, wipe: async () => {} }) }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));

const routes = { 'configuracion/ayuda/index': Lista, 'configuracion/ayuda/[tema]': Tema };
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const asRole = (role: 'admin' | 'member') => jest.mocked(fetchMembers).mockResolvedValue({
  name: 'Casa', basis: 'equal', splitVersion: 1,
  members: [{ id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role, guardianId: null, weight: 1 }],
});
const topic = (id: string) => guide.find((t) => t.id === id)!;
const textOf = (id: string) => topic(id).paragraphs.join(' ');

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  asRole('admin');
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-02', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
});

test.each(['admin', 'member'] as const)('"Cómo funciona" está en Ayuda, también para %s', async (role) => {
  asRole(role);
  await renderScreen(Configuracion, routes);
  expect(await screen.findByRole('header', { name: es.help.title })).toBeTruthy();
  expect(screen.getByRole('button', { name: es.tour.again })).toBeTruthy();
  await press(es.help.how);
  expect(screen).toHavePathname('/configuracion/ayuda');
});

test('"Acerca de Hogarly" está al lado', async () => {
  await renderScreen(Configuracion, { ...routes, 'configuracion/acerca': () => null });
  await press(es.about.title);
  expect(screen).toHavePathname('/configuracion/acerca');
});

test('la lista tiene los trece temas en orden, y cada uno abre sus párrafos', async () => {
  await renderScreen(Lista, routes);
  expect(guide.map((t) => t.id)).toEqual([
    'alcance', 'reparto', 'privacidad', 'saldos', 'tarjetas', 'periodos', 'fijos', 'tope', 'monedas', 'reintegros', 'sin-senal', 'miembros', 'avisos',
  ]);
  const shown = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string).filter((l) => l !== es.nav.back);
  expect(shown).toEqual(guide.map((t) => t.title));
  await press(topic('tope').title);
  expect(screen).toHavePathname('/configuracion/ayuda/tope');
  expect(screen.getByRole('header', { name: topic('tope').title })).toBeTruthy();
  for (const paragraph of topic('tope').paragraphs) expect(screen.getByText(paragraph)).toBeTruthy();
});

test('un tema que no existe muestra la lista', async () => {
  await renderScreen(Lista, routes, '/configuracion/ayuda/nada');
  expect(await screen.findByRole('button', { name: topic('tope').title })).toBeTruthy();
});

test('cada tema es corto y se lee de a partes', () => {
  for (const t of guide) {
    expect(t.paragraphs.length).toBeGreaterThanOrEqual(2);
    for (const paragraph of t.paragraphs) expect(paragraph.length).toBeLessThanOrEqual(320);
  }
});

test('la guía dice lo que la app hace hoy', () => {
  expect(textOf('tope')).toMatch(/75 %/);
  expect(textOf('tope')).toContain('común');
  expect(textOf('reparto')).toContain('sumar 100');
  expect(textOf('reparto')).toContain('Lo ya cargado no cambia');
  expect(textOf('saldos')).toContain('cuando quien cobra confirma');
  expect(textOf('miembros')).toContain('los saldos tienen que estar en cero');
  expect(textOf('avisos')).toContain('cada gasto común');
  expect(textOf('avisos')).toContain('Mi perfil');
});

test('dónde cae la plata: un cierre corregido mueve las compras, y con tarjeta manda el resumen', () => {
  expect(guide.flatMap((t) => t.paragraphs).join(' ')).not.toContain('las compras ya cargadas no cambian de resumen');
  expect(textOf('tarjetas')).toContain('Corregir un cierre mueve las compras que quedan entre la fecha anterior y la nueva, con sus cuotas.');
  expect(textOf('periodos')).toContain('Con tarjeta de crédito, en cambio, cuenta en el período de su resumen');
});

test('quién ve un privado incluye a quien responde por alguien sin la app', () => {
  expect(textOf('privacidad')).toContain('quien responde por esa persona');
});

test('dice que los saldos se pueden apagar', () => {
  expect(textOf('saldos')).toContain('apagar los saldos en Reparto');
});

test('el color es del bloque de Inicio, y para salir no se puede tener gente a cargo', () => {
  expect(textOf('tope')).toContain('El bloque de Inicio se pone ámbar');
  expect(textOf('miembros')).toContain('si respondés por alguien');
});

test('el ámbar empieza en el primer porcentaje de aviso, y un medio puede proponer a quien lo usa', () => {
  expect(textOf('tope')).toContain('primer porcentaje de aviso');
  expect(textOf('alcance')).toContain('el de quien lo usa');
});
