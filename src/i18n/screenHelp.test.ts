// Frases que la revisión encontró falsas: la ayuda no promete lo que la app no hace.
import { es } from '@/i18n/es';
import { screenHelp, type ScreenId } from '@/i18n/screenHelp';

const textOf = (id: ScreenId) => screenHelp[id].items.map((i) => `${i.label}: ${i.text}`).join(' ');
const labels = (id: ScreenId) => screenHelp[id].items.map((i) => i.label);

test('salir no exige siempre saldos en cero: a veces se sale con un aviso', () => {
  for (const id of ['configuracion', 'salir'] as const) {
    expect(textOf(id)).not.toContain('tienen que estar en cero');
    expect(textOf(id)).toContain('con un aviso');
  }
});

test('el próximo cierre se pide solo si las fechas son a mano', () => {
  expect(textOf('medio-nuevo')).not.toContain('La primera vez se pide el próximo cierre');
  expect(labels('medio-nuevo')).toContain(es.methods.firstPeriod);
});

test('agregar una categoría al cargar es de quien administra', () => {
  expect(screenHelp['cargar-gasto'].items.filter((i) => i.text.includes(es.categories.new))).toEqual([expect.objectContaining({ only: 'admin' })]);
});

test('donde se habla de editar, confirmar o borrar, dice quién puede', () => {
  for (const id of ['gastos', 'gasto', 'fijo'] as const) expect(labels(id)).toContain('Quién puede');
});

test('cada cosa se nombra como está en la pantalla', () => {
  expect(labels('saldos')).toContain(es.payments.title);
  expect(labels('saldos')).not.toContain('Pagos por confirmar');
  expect(labels('cargar-gasto')).toContain(es.expenses.paidWith);
  expect(labels('crear-hogar')).toContain(es.onboarding.visibility);
});

test('una adicional de débito no tiene resumen', () => {
  expect(screenHelp.tarjeta.intro).toMatch(/en las de crédito/i);
});

test('cada ayuda dice cuándo pasa lo que describe', () => {
  expect(textOf('medio-nuevo')).toContain('diez días después del cierre');
  expect(screenHelp['medio-datos'].intro).toContain('que todavía no cerraron');
  expect(textOf('medios')).toContain('alguien a tu cargo');
  expect(screenHelp.resumen.intro).toContain('hasta que las confirmes');
  expect(textOf('inicio')).toContain('mientras no haya tope');
  expect(textOf('analisis')).toContain('solo en Común');
});
