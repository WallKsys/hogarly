// Prueba HTTP de la función `api` servida en local (`npm run api:serve` en otra terminal).
// La prueba en sí está en api-smoke-lib.mjs: la misma corre contra el remoto (api-smoke-remote.mjs).
import { execFileSync } from 'node:child_process';
import { runSmoke } from './api-smoke-lib.mjs';

const env = Object.fromEntries(execFileSync('npx', ['supabase', 'status', '-o', 'env'], { stdio: ['ignore', 'pipe', 'ignore'] })
  .toString().split('\n').filter((l) => l.includes('='))
  .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));

const failures = await runSmoke({ url: env.API_URL, anonKey: env.ANON_KEY, serviceKey: env.SERVICE_ROLE_KEY, label: 'local' });
if (failures) {
  console.error(`${failures} falla(s). ¿Está corriendo \`npm run api:serve\`?`);
  process.exit(1);
}
