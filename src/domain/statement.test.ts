import cases from '../../shared-cases/statements.json';
import type { AnyDateRule } from '@/domain/dateRule';
import { nextStatement } from '@/domain/statement';

test.each(cases)('$name', ({ closing, due, lastClosesOn, lastDueOn, closesOn, dueOn }) =>
  expect(nextStatement(closing as AnyDateRule, due as AnyDateRule, lastClosesOn, lastDueOn)).toEqual({ closesOn, dueOn }));
