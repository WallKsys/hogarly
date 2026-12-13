// Formateo puro de cada aviso de `private.notification_outbox` al mensaje push (título, texto y ruta).
import { currencyExponent } from '@/domain/currencies.ts';

export type OutboxPayload =
  | {
      type: 'common_expense';
      transactionId: string;
      actorName: string;
      label: string;
      amountMinor: number;
      currencyCode: string;
      spentMinor?: number | null;
      budgetMinor?: number | null;
      pct?: number | null;
      thresholds?: number[] | null;
      route?: string;
    }
  | {
      type: 'budget';
      threshold: number;
      cycleId: string;
      currencyCode: string;
      spentMinor: number;
      budgetMinor: number;
      route?: string;
    }
  | {
      type: 'payment_pending';
      paymentId: string;
      fromName: string;
      amountMinor: number;
      currencyCode: string;
      route?: string;
    }
  | {
      type: 'payment_confirmed';
      paymentId: string;
      resolverName: string;
      amountMinor: number;
      currencyCode: string;
      route?: string;
    }
  | {
      type: 'payment_rejected';
      paymentId: string;
      resolverName: string;
      amountMinor: number;
      currencyCode: string;
      rejectionNote?: string | null;
      route?: string;
    }
  | {
      type: 'statement_close';
      statementId: string;
      methodName: string;
      closesOn: string;
      route?: string;
    };

export type PushContent = {
  title: string;
  body: string;
  data: { type: OutboxPayload['type']; route: string };
};

export function formatMoney(minor: number, currencyCode: string): string {
  const exp = currencyExponent(currencyCode) ?? 2;
  const factor = 10 ** exp;
  const value = Math.abs(minor) / factor;
  const hasDecimals = exp > 0 && Math.abs(minor) % factor !== 0;
  const formatted = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: hasDecimals ? exp : 0,
    maximumFractionDigits: exp,
  }).format(value);
  const sign = minor < 0 ? '-' : '';
  return `${sign}${currencyCode} ${formatted}`;
}

export function formatNotification(payload: OutboxPayload): PushContent {
  switch (payload.type) {
    case 'common_expense': {
      const amount = formatMoney(payload.amountMinor, payload.currencyCode);
      const pct = payload.pct;
      const route = payload.route ?? '/(tabs)';
      if (pct == null || payload.budgetMinor == null || payload.spentMinor == null) {
        return {
          title: 'Nuevo gasto común',
          body: `${payload.actorName} cargó ${payload.label} por ${amount}.`,
          data: { type: 'common_expense', route },
        };
      }
      const spent = formatMoney(payload.spentMinor, payload.currencyCode);
      const budget = formatMoney(payload.budgetMinor, payload.currencyCode);
      if (pct >= 100) {
        const over = pct - 100;
        const body = over === 0
          ? `Con ${payload.label} (${amount}) llegaron al 100% del tope (${spent} de ${budget}).`
          : `Con ${payload.label} (${amount}) se pasaron un ${over}% del tope (${spent} de ${budget}).`;
        return {
          title: over === 0 ? 'Tope del hogar alcanzado' : 'Tope del hogar superado',
          body,
          data: { type: 'common_expense', route },
        };
      }
      // Los avisos previos son los umbrales del hogar por debajo de 100: el último es el «muy cerca».
      const warnings = (payload.thresholds ?? []).filter((t) => t < 100).sort((a, b) => a - b);
      const reached = warnings.filter((t) => pct >= t).length;
      if (reached > 1 && reached === warnings.length) {
        return {
          title: 'Cuidado, estás muy cerca del tope',
          body: `Con ${payload.label} (${amount}) llegaron al ${pct}% del tope de ${budget}.`,
          data: { type: 'common_expense', route },
        };
      }
      if (reached > 0) {
        return {
          title: 'Te estás acercando al tope del mes',
          body: `${payload.actorName} cargó ${payload.label} por ${amount}. Ya van por el ${pct}% del tope (${spent} de ${budget}).`,
          data: { type: 'common_expense', route },
        };
      }
      return {
        title: 'Nuevo gasto común',
        body: `${payload.actorName} cargó ${payload.label} por ${amount}. Llevan ${pct}% del tope.`,
        data: { type: 'common_expense', route },
      };
    }
    case 'budget': {
      const reached = payload.threshold >= 100
        ? `Superaste el tope de ${formatMoney(payload.budgetMinor, payload.currencyCode)}`
        : `Llegaste al ${payload.threshold}% del tope (${formatMoney(payload.spentMinor, payload.currencyCode)} de ${formatMoney(payload.budgetMinor, payload.currencyCode)})`;
      return {
        title: payload.threshold >= 100 ? 'Tope del hogar alcanzado' : `Tope del hogar al ${payload.threshold}%`,
        body: reached,
        data: { type: 'budget', route: payload.route ?? '/(tabs)' },
      };
    }
    case 'payment_pending':
      return {
        title: 'Pago por confirmar',
        body: `${payload.fromName} registró un pago de ${formatMoney(payload.amountMinor, payload.currencyCode)}`,
        data: { type: 'payment_pending', route: payload.route ?? '/(tabs)/saldos' },
      };
    case 'payment_confirmed':
      return {
        title: 'Pago confirmado',
        body: `${payload.resolverName} confirmó tu pago de ${formatMoney(payload.amountMinor, payload.currencyCode)}`,
        data: { type: 'payment_confirmed', route: payload.route ?? '/(tabs)/saldos' },
      };
    case 'payment_rejected': {
      const note = payload.rejectionNote?.trim();
      const base = `${payload.resolverName} rechazó tu pago de ${formatMoney(payload.amountMinor, payload.currencyCode)}`;
      return {
        title: 'Pago rechazado',
        body: note ? `${base}: ${note}` : base,
        data: { type: 'payment_rejected', route: payload.route ?? '/(tabs)/saldos' },
      };
    }
    case 'statement_close':
      return {
        title: 'Confirmar cierre de resumen',
        body: `Confirmá la fecha de cierre de ${payload.methodName}`,
        data: { type: 'statement_close', route: payload.route ?? '/(tabs)' },
      };
  }
}
