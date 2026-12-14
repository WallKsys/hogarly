import { z } from 'zod';

export const diagnostics = {
  /** Algo se rompió en la app. Sin datos de gastos. */
  reportError: {
    input: z.strictObject({
      message: z.string().min(1).max(500),
      stack: z.string().max(4000),
      screen: z.string().min(1).max(100),
      appVersion: z.string().max(60),
    }),
    output: z.null(),
  },
};
