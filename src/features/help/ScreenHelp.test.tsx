import { act, fireEvent, screen } from '@testing-library/react-native';
import { useSession } from '@/features/auth/SessionProvider';
import { ScreenHelp } from '@/features/help/ScreenHelp';
import { fetchSettlement } from '@/features/household/settlement';
import { fetchMembers } from '@/features/members/api';
import { es } from '@/i18n/es';
import { screenHelp } from '@/i18n/screenHelp';
import { renderScreen } from '@/test/renderScreen';
import { Field, Screen } from '@/ui/controls';
import { useState } from 'react';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/settlement', () => ({ ...jest.requireActual('@/features/household/settlement'), fetchSettlement: jest.fn() }));

const press = async (name: string) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
// Deja que las lecturas de rol y saldos lleguen.
const settle = async () => act(async () => { await jest.advanceTimersByTimeAsync(100); });
const household = (role: 'admin' | 'member') => ({
  name: 'Casa', basis: 'equal', splitVersion: 1, members: [{ id: 'm1', name: 'Ana', kind: 'person', userId: 'u1', role, guardianId: null, weight: 1 }],
}) as never;
const withOnly = (only: 'admin' | 'settlement') => screenHelp.configuracion.items.concat(screenHelp.saldos.items, screenHelp.analisis.items).filter((i) => i.only === only);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchMembers).mockResolvedValue(household('admin'));
  jest.mocked(fetchSettlement).mockResolvedValue(true);
});

test('toda entrada tiene título, intro y al menos un ítem', () => {
  for (const entry of Object.values(screenHelp)) {
    expect(entry.title).not.toBe('');
    expect(entry.intro).not.toBe('');
    expect(entry.items.length).toBeGreaterThan(0);
  }
});

test('abre y cierra la hoja con lo de esa pantalla, sin leer nada antes', async () => {
  await renderScreen(() => <ScreenHelp id="tope" />);
  expect(screen.queryByText(screenHelp.tope.intro)).toBeNull();
  expect(fetchMembers).not.toHaveBeenCalled();
  await press(es.info.screen);
  expect(screen.getByText(screenHelp.tope.intro)).toBeTruthy();
  for (const item of screenHelp.tope.items) expect(screen.getByText(item.text)).toBeTruthy();
  await press(es.nav.close);
  expect(screen.queryByText(screenHelp.tope.intro)).toBeNull();
});

test.each([
  ['quien administra con saldos ve todo', 'admin', true, true, true],
  ['quien no administra no ve lo de administrar', 'member', true, false, true],
  ['sin saldos no se habla de saldos', 'admin', false, true, false],
] as const)('%s', async (_name, role, settlement, seesAdmin, seesSettlement) => {
  jest.mocked(fetchMembers).mockResolvedValue(household(role));
  jest.mocked(fetchSettlement).mockResolvedValue(settlement);
  await renderScreen(() => <><ScreenHelp id="configuracion" /></>);
  await press(es.info.screen);
  await settle();
  const admin = withOnly('admin').filter((i) => screenHelp.configuracion.items.includes(i))[0]!;
  expect(screen.queryByText(admin.text) !== null).toBe(seesAdmin);
  await press(es.nav.close);
  await screen.unmount();

  await renderScreen(() => <ScreenHelp id="analisis" />);
  await press(es.info.screen);
  await settle();
  const debts = screenHelp.analisis.items.find((i) => i.only === 'settlement')!;
  expect(screen.queryByText(debts.text) !== null).toBe(seesSettlement);
});

test('lo escrito en un formulario sigue después de abrir y cerrar la ayuda', async () => {
  function Form() {
    const [text, setText] = useState('');
    return <Screen title="Carga" action={<ScreenHelp id="tope" />}><Field label="Nombre" value={text} onChangeText={setText} /></Screen>;
  }
  await renderScreen(Form);
  await act(async () => fireEvent.changeText(screen.getByLabelText('Nombre'), 'Heladera'));
  await press(es.info.screen);
  await press(es.nav.close);
  expect(screen.getByLabelText('Nombre').props.value).toBe('Heladera');
});
