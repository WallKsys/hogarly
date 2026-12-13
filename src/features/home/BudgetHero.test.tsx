import { screen } from '@testing-library/react-native';
import { budgetSummary, DEFAULT_THRESHOLDS, type Spending } from '@/domain/budget';
import { BudgetHero } from '@/features/home/BudgetHero';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';
import { Screen } from '@/ui/controls';
import { palettes } from '@/ui/theme';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const item = (amountMinor: number, over: Partial<Spending> = {}): Spending => ({ amountMinor, currencyCode: 'ARS', scope: 'common', ...over });
const show = (spent: Spending[], pending: Spending[] = [], total: number | null = 100000) => {
  const summary = budgetSummary({
    budget: total === null ? null : { amountMinor: total, currencyCode: 'ARS', thresholds: DEFAULT_THRESHOLDS },
    homeCurrency: 'ARS', spent, pending,
  });
  const hero = <BudgetHero title="Casa" summary={summary} totalMinor={total} periodEnd="2026-12-24" action={null} />;
  return renderScreen(() => <Screen tab hero={hero} tone={summary.tone}>{null}</Screen>);
};
const colorOf = (id: string) => screen.getByTestId(id).props.style;
const background = (id: string) => Object.assign({}, ...[colorOf(id)].flat(Infinity).filter(Boolean)).backgroundColor;
const isColor = (id: string, key: 'hero' | 'heroWarn' | 'heroOver') => expect([palettes.light[key], palettes.dark[key]]).toContain(background(id));

test('lo que queda, hasta cuándo, gastado, tope y fijos, con la barra', async () => {
  await show([item(62000)], [item(21000)]);
  expect(await screen.findByText('ARS 170,00')).toBeTruthy();
  expect(screen.getByText(es.home.leftUntil('24 dic'))).toBeTruthy();
  expect(screen.getByText(es.home.spentOf('ARS 620,00'))).toBeTruthy();
  expect(screen.getByText(es.home.budgetOf('ARS 1.000,00'))).toBeTruthy();
  expect(screen.getByText(es.home.committed('ARS 210,00'))).toBeTruthy();
  expect(screen.getByLabelText(es.home.barLabel(62, 21))).toBeTruthy();
  isColor('hero', 'hero');
  isColor('pantalla', 'hero');
});

test.each([
  ['cerca del tope', 80000, 'heroWarn'], ['pasado', 107000, 'heroOver'],
] as const)('%s cambia el color del bloque y de arriba de la pantalla', async (_, spent, color) => {
  await show([item(spent)]);
  await screen.findByText('Casa');
  isColor('hero', color);
  isColor('pantalla', color);
});

test('pasado el tope dice por cuánto', async () => {
  await show([item(107000)]);
  expect(await screen.findByText('ARS 70,00')).toBeTruthy();
  expect(screen.getByText(es.home.over)).toBeTruthy();
  expect(screen.queryByText(es.home.leftUntil('24 dic'))).toBeNull();
});

test('si los fijos lo van a pasar, lo avisa', async () => {
  await show([item(80000)], [item(30000)]);
  expect(await screen.findByText('ARS 100,00')).toBeTruthy();
  expect(screen.getByText(es.home.willOver)).toBeTruthy();
});

test('sin tope: lo gastado, sin barra ni fijos', async () => {
  await show([item(50000)], [item(100)], null);
  expect(await screen.findByText('ARS 500,00')).toBeTruthy();
  expect(screen.getByText(es.home.spent)).toBeTruthy();
  expect(screen.queryByLabelText(/del tope/)).toBeNull();
  expect(screen.queryByText(/Tope|Fijos/)).toBeNull();
});

test('cada otra moneda va en su renglón, sin sumarse', async () => {
  await show([item(1000), item(2000, { currencyCode: 'USD' })]);
  expect(await screen.findByText(es.home.otherSpent('USD 20,00'))).toBeTruthy();
  expect(screen.getByText(es.home.spentOf('ARS 10,00'))).toBeTruthy();
});

test('un importe enorme se achica en vez de cortarse', async () => {
  await show([item(0)], [], 987654321098);
  const figure = await screen.findByText('ARS 9.876.543.210,98');
  expect(figure.props).toMatchObject({ adjustsFontSizeToFit: true, numberOfLines: 1, maxFontSizeMultiplier: 1.3 });
});

test.each([
  [62000, '62 % del tope gastado'], [74900, '74 % del tope gastado'], [100000, '100 % del tope gastado'],
  [107000, 'Tope superado · 107 % gastado'], [-5000, '0 % del tope gastado'],
])('gastado %s centavos de 100000 dice "%s"', async (spent, shown) => {
  await show([item(spent)]);
  expect(await screen.findByText(shown)).toBeTruthy();
});

test('sin tope no hay porcentaje', async () => {
  await show([item(50000)], [], null);
  await screen.findByText('ARS 500,00');
  expect(screen.queryByText(/%/)).toBeNull();
});
