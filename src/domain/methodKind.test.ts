import { methodKind } from '@/domain/methodKind';

const rule = { kind: 'manual' } as const;
test.each([
  ['cash', { payerId: null, closing: null }],
  ['debit', { payerId: 'ana', closing: null }],
  ['credit', { payerId: 'ana', closing: rule }],
] as const)('%s', (kind, method) => expect(methodKind(method)).toBe(kind));
