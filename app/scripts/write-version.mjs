// Sella la versión de la app en tiempo de compilación (lo ejecuta `npm run build` vía prebuild).
// En Vercel usa VERCEL_GIT_COMMIT_SHA; en local, el commit de git; si no hay, "dev".
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

let commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.APP_COMMIT || '';
if (!commit) {
  try { commit = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { commit = 'dev'; }
}
const v = { commit, short: commit === 'dev' ? 'dev' : commit.slice(0, 7), builtAt: new Date().toISOString() };
writeFileSync(new URL('../src/app/core/version.generated.ts', import.meta.url),
  `// Generado por scripts/write-version.mjs. No editar.\nexport const BUILD: { commit: string; short: string; builtAt: string } = ${JSON.stringify(v, null, 2)};\n`);
console.log(`Versión de la app: ${v.short} (${v.builtAt})`);
