// La prueba de humo de api-smoke-lib.mjs contra el proyecto remoto enlazado (supabase/.temp/project-ref),
// con una cuenta descartable que se borra al final. Prueba el camino de los tokens ES256 del remoto.
//
// Necesita la clave anon (o publishable) y la service_role (o secret) del panel: Settings → API Keys.
// Se piden sin mostrarlas (mejor así: escritas en la línea de comandos quedan en el historial de
// la terminal); también se toman de SMOKE_ANON_KEY y SMOKE_SERVICE_KEY. No se imprimen ni se guardan. SMOKE_URL cambia el destino (para probar el script en local).
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { runSmoke } from './api-smoke-lib.mjs';

/** Pide los valores que falten, sin eco en la terminal. */
async function askHidden(questions) {
  if (!questions.length) return [];
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY ?? false });
  let muted = false;
  const write = rl._writeToOutput?.bind(rl);
  rl._writeToOutput = (text) => { if (!muted && write) write(text); };
  const answers = [];
  let closed = false;
  rl.once('close', () => { closed = true; });
  rl.on('SIGINT', () => { rl.close(); process.stdout.write('\n'); process.exit(130); });
  try {
    for (const question of questions) {
      if (closed) break;
      muted = false;
      process.stdout.write(question);
      muted = true;
      // Sin terminal ni entrada, `close` llega antes que la respuesta: queda vacía.
      answers.push((await new Promise((resolve) => { rl.once('close', () => resolve('')); rl.question('', resolve); })).trim());
      process.stdout.write('\n');
    }
  } finally {
    rl.close();
  }
  return answers;
}

if (process.env.SMOKE_URL) {
  console.error('################################################################');
  console.error(`## AVISO: SMOKE_URL está definida (${process.env.SMOKE_URL}). No es el remoto: solo para pruebas.`);
  console.error('################################################################');
}

const ref = readFileSync(new URL('../supabase/.temp/project-ref', import.meta.url), 'utf8').trim();
const url = process.env.SMOKE_URL ?? `https://${ref}.supabase.co`;
const missing = [
  ...(process.env.SMOKE_ANON_KEY ? [] : ['Clave anon o publishable (no se muestra): ']),
  ...(process.env.SMOKE_SERVICE_KEY ? [] : ['Clave service_role o secret (no se muestra): ']),
];
const asked = await askHidden(missing);
const anonKey = process.env.SMOKE_ANON_KEY ?? asked.shift();
const serviceKey = process.env.SMOKE_SERVICE_KEY ?? asked.shift();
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
