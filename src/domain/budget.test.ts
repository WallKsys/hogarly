import { budgetSummary, DEFAULT_THRESHOLDS, parseThresholds, type Spending } from './budget';

const item = (amountMinor: number, over: Partial<Spending> = {}): Spending => ({ amountMinor, currencyCode: 'ARS', scope: 'common', ...over });
const budget = (thresholds = DEFAULT_THRESHOLDS) => ({ amountMinor: 1000, currencyCode: 'ARS', thresholds });
const run = (spent: number, committed = 0, thresholds = DEFAULT_THRESHOLDS) => budgetSummary({
  budget: budget(thresholds), homeCurrency: 'ARS', spent: [item(spent)], pending: committed ? [item(committed)] : [],
});

test('debajo del primer umbral: verde, y los fijos se restan de lo que queda', () => {
  expect(run(620, 210)).toEqual({
    currencyCode: 'ARS', spentMinor: 620, committedMinor: 210, leftMinor: 170, overMinor: 0, willOverMinor: 0,
    spentShare: 0.62, committedShare: 0.21, tone: 'ok', others: [],
  });
});

test.each([[749, 'ok'], [750, 'warn'], [999, 'warn'], [1000, 'over']])('gastado %s de 1000 es %s', (spent, tone) => {
  expect(run(spent).tone).toBe(tone);
});

test('gastado justo el tope: no queda nada y todavía no se pasó', () => {
  expect(run(1000)).toMatchObject({ leftMinor: 0, overMinor: 0, willOverMinor: 0, spentShare: 1 });
});

test('pasado el tope dice por cuánto y la barra queda llena', () => {
  expect(run(1070, 100)).toMatchObject({ tone: 'over', overMinor: 70, willOverMinor: 0, leftMinor: 0, spentShare: 1, committedShare: 0 });
});

test('si los fijos lo van a pasar, lo avisa sin cambiar el color por ellos', () => {
  const got = run(800, 300);
  expect(got).toMatchObject({ tone: 'warn', willOverMinor: 100, leftMinor: 0, overMinor: 0, spentShare: 0.8 });
  expect(got.committedShare).toBeCloseTo(0.2);
});

test('más reintegros que gastos: barra vacía y queda más que el tope', () => {
  expect(run(-200)).toMatchObject({ tone: 'ok', spentMinor: -200, spentShare: 0, leftMinor: 1200 });
});

test('sin tope: solo lo gastado en la moneda del hogar', () => {
  expect(budgetSummary({ budget: null, homeCurrency: 'ARS', spent: [item(500)], pending: [item(100)] })).toEqual({
    currencyCode: 'ARS', spentMinor: 500, committedMinor: 0, leftMinor: 0, overMinor: 0, willOverMinor: 0,
    spentShare: 0, committedShare: 0, tone: 'ok', others: [],
  });
});

test('lo de otra moneda va aparte, por código, sin sumarse ni mostrar las que dan cero', () => {
  const got = budgetSummary({
    budget: budget(), homeCurrency: 'ARS', pending: [item(50, { currencyCode: 'USD' })],
    spent: [item(20, { currencyCode: 'USD' }), item(5, { currencyCode: 'BRL' }), item(7, { currencyCode: 'CLP' }), item(-7, { currencyCode: 'CLP' })],
  });
  expect(got).toMatchObject({ spentMinor: 0, committedMinor: 0, leftMinor: 1000, tone: 'ok' });
  expect(got.others).toEqual([{ currencyCode: 'BRL', spentMinor: 5 }, { currencyCode: 'USD', spentMinor: 20 }]);
});

test('el tope en otra moneda que la del hogar cuenta la suya', () => {
  const got = budgetSummary({
    budget: { amountMinor: 100, currencyCode: 'USD', thresholds: DEFAULT_THRESHOLDS }, homeCurrency: 'ARS',
    spent: [item(500), item(30, { currencyCode: 'USD' })], pending: [],
  });
  expect(got).toMatchObject({ currencyCode: 'USD', spentMinor: 30, leftMinor: 70 });
  expect(got.others).toEqual([{ currencyCode: 'ARS', spentMinor: 500 }]);
});

test('lo de algunas personas y lo personal no cuentan', () => {
  const got = budgetSummary({
    budget: budget(), homeCurrency: 'ARS', spent: [item(100), item(300, { scope: 'partial' }), item(400, { scope: 'personal' })],
    pending: [item(200, { scope: 'partial' })],
  });
  expect(got).toMatchObject({ spentMinor: 100, committedMinor: 0 });
});

test('el primer umbral es el del hogar, venga en el orden que venga', () => {
  expect(run(500, 0, [90, 50]).tone).toBe('warn');
  expect(run(499, 0, [90, 50]).tone).toBe('ok');
});

test('los porcentajes de aviso se escriben separados y quedan ordenados', () => {
  expect(parseThresholds('90, 75 100')).toEqual([75, 90, 100]);
  expect(parseThresholds('80.95')).toEqual([80, 95]);
  expect(parseThresholds('')).toBeNull();
  expect(parseThresholds('0, 50')).toBeNull();
  expect(parseThresholds('201')).toBeNull();
  expect(parseThresholds('50, 50')).toBeNull();
  expect(parseThresholds('10 20 30 40 50 60')).toBeNull();
  expect(parseThresholds('75%')).toEqual([75]);
  expect(parseThresholds('setenta')).toBeNull();
});
