// La prueba de humo de api-smoke-lib.mjs contra el proyecto remoto enlazado (supabase/.temp/project-ref),
// con una cuenta descartable que se borra al final. Prueba el camino de los tokens ES256 del remoto.
//
// Necesita la clave anon (o publishable) y la service_role (o secret) del panel: Settings → API Keys.
// Se piden sin mostrarlas (mejor así: escritas en la línea de comandos quedan en el historial de
// la terminal); también se toman de SMOKE_ANON_KEY y SMOKE_SERVICE_KEY. No se imprimen ni se guardan.
// SMOKE_URL cambia el destino (para probar el script en local).
import { readFileSync } from 'node:fs';
import { runSmoke } from './api-smoke-lib.mjs';

/** Una línea de la entrada cuando no es una terminal (pruebas): toda la entrada, por líneas. */
let piped;
const pipedLine = async () => {
  piped ??= (async () => {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    return Buffer.concat(chunks).toString().split('\n');
  })();
  return (await piped).shift() ?? '';
};

/**
 * Pide un valor sin eco. La pregunta la escribe esto mismo y queda a la vista; lo que se escribe
 * o se pega no se muestra (la terminal en modo crudo no hace eco). Ctrl+C sale.
 */
function askHidden(question) {
  process.stdout.write(question);
  if (!process.stdin.isTTY) return pipedLine().then((line) => { process.stdout.write('\n'); return line.trim(); });
  return new Promise((resolve) => {
    const stdin = process.stdin;
    let value = '';
    const finish = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write('\n');
      resolve(value.trim());
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') return finish();
        if (ch === '\u0003') { stdin.setRawMode(false); process.stdout.write('\n'); process.exit(130); }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ') value += ch;
      }
    };
    stdin.setEncoding('utf8');
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

if (process.env.SMOKE_URL) {
  console.error('################################################################');
  console.error(`## AVISO: SMOKE_URL está definida (${process.env.SMOKE_URL}). No es el remoto: solo para pruebas.`);
  console.error('################################################################');
}

const ref = readFileSync(new URL('../supabase/.temp/project-ref', import.meta.url), 'utf8').trim();
const url = process.env.SMOKE_URL ?? `https://${ref}.supabase.co`;
const anonKey = process.env.SMOKE_ANON_KEY || await askHidden('Clave anon o publishable (no se muestra): ');
const serviceKey = process.env.SMOKE_SERVICE_KEY || await askHidden('Clave service_role o secret (no se muestra): ');
if (!anonKey || !serviceKey) {
  console.error('Faltan las claves. Corré el script en una terminal, o pasalas en SMOKE_ANON_KEY y SMOKE_SERVICE_KEY.');
  process.exit(1);
}

const failures = await runSmoke({
  url, anonKey, serviceKey, label: process.env.SMOKE_URL ? url : `el remoto (${ref})`,
  expectAlg: process.env.SMOKE_URL ? undefined : 'ES256',
});
if (failures) {
  console.error(`${failures} falla(s). ¿Están aplicadas las migraciones, el secreto API_DB_URL y desplegada la función?`);
  process.exit(1);
}
