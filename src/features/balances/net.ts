import { es } from '@/i18n/es';

/**
 * El título y el número del bloque de Saldos, a partir de los pares que la persona ya ve.
 * `owedMinor` positivo es lo que debe la persona mirada; `subjectName` null es quien mira.
 */
export function netHeading(pairs: { owedMinor: number }[], subjectName: string | null): { title: string; minor: number | null } {
  const total = pairs.reduce((sum, p) => sum + p.owedMinor, 0);
  const t = es.balances.net;
  if (total < 0) return { title: subjectName === null ? t.owed : t.owedFor(subjectName), minor: -total };
  if (total > 0) return { title: subjectName === null ? t.owe : t.oweFor(subjectName), minor: total };
  // Con deudas que se compensan no están a mano: se deben, aunque en total dé cero.
  const crossed = pairs.some((p) => p.owedMinor !== 0);
  if (crossed) return { title: subjectName === null ? t.even : t.evenFor(subjectName), minor: null };
  return { title: subjectName === null ? t.settled : t.settledFor(subjectName), minor: null };
}
