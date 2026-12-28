import { palettes } from '@/ui/theme';

/** Contraste WCAG entre dos colores `#rrggbb`. */
function ratio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

test.each(['light', 'dark'] as const)('en %s todo texto se lee sobre su fondo', (mode) => {
  const c = palettes[mode];
  const pairs = [[c.text, c.bg], [c.text, c.card], [c.muted, c.bg], [c.muted, c.card], [c.onAccent, c.accent],
    [c.accent, c.soft], [c.accent, c.card], [c.accent, c.bg], [c.positive, c.card], [c.error, c.bg], [c.error, c.card],
    [c.onHero, c.hero], [c.onHero, c.heroWarn], [c.onHero, c.heroOver]];
  for (const [fg, bg] of pairs) expect({ fg, bg, ok: ratio(fg!, bg!) >= 4.5 }).toEqual({ fg, bg, ok: true });
});

// El dueño lo probó en el celular: el blanco "quema los ojos".
test('en claro, ni el fondo ni las tarjetas son casi blancos', () => {
  for (const color of [palettes.light.bg, palettes.light.card]) {
    const brightest = Math.max(...[1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)));
    expect({ color, soft: brightest <= 235 }).toEqual({ color, soft: true });
  }
});

test('cada grupo de íconos tiene tinte claro y oscuro', () => {
  const { ICON_GROUPS } = require('@/ui/categoryIconSet') as typeof import('@/ui/categoryIconSet');
  for (const mode of ['light', 'dark'] as const) {
    for (const group of ICON_GROUPS) expect({ mode, group, tint: /^#[0-9a-f]{6}$/i.test(palettes[mode].tints[group]) }).toEqual({ mode, group, tint: true });
  }
});
