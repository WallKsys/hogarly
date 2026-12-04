// Lo poco de Deno que usa index.ts, para que `tsc` revise la función junto con el resto.
// En Deno manda la declaración real; este archivo no se importa.
declare namespace Deno {
  const env: { get(name: string): string | undefined };
  function serve(handler: (request: Request) => Response | Promise<Response>): unknown;
}
