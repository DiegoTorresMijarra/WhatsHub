/**
 * Servidor local SIN Neon/Brevo: API real sobre PGlite en memoria + app compilada.
 *   npm --prefix app run build && npx tsx scripts/dev-server.mts
 * Solo desarrollo/E2E: expone /__dev/mail y /__dev/now.
 */
import { PGlite } from '@electric-sql/pglite';
import { execSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { createApp } from '../api/_lib/app';
import { createDb, type Db } from '../api/_lib/db';
import { seedParties } from '../api/_lib/seed';

const PORT = Number(process.env.PORT ?? 4300);
const ROOT = 'app/dist/app/browser';
const ADMINS = (process.env.ADMIN_EMAILS ?? 'admin@x.es').split(',');

// USE_DB=1 (o USE_NEON=1) → usa DATABASE_URL (Neon o Postgres local, ya migrada); si no, PGlite en memoria.
let db: Db;
if (process.env.USE_DB || process.env.USE_NEON) {
  db = createDb(process.env.DATABASE_URL!);
  console.log('Base de datos: DATABASE_URL');
} else {
  const pg = new PGlite();
  await pg.exec(readFileSync('db/schema.sql', 'utf8'));
  db = {
    async query(text, params = []) { return (await pg.query(text, params)).rows as any[]; },
    async batch(qs) { await pg.transaction(async (tx) => { for (const q of qs) await tx.query(q.text, q.params ?? []); }); },
  };
}
await seedParties(db, readFileSync(process.env.PARTIES_CSV ?? 'db/seed/parties.csv', 'utf8'));

let now = new Date();
// APP_COMMIT permite simular un despliegue nuevo (para probar el aviso de «recarga»).
const commit = process.env.APP_COMMIT || (() => {
  try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'dev'; }
})();
const mails: Record<string, string> = {};
const htmls: Record<string, string> = {};
const app = createApp({
  db, now: () => now, adminEmails: ADMINS, appUrl: `http://localhost:${PORT}`, secureCookie: false,
  version: { commit, env: 'local' },
  contactEmail: process.env.CONTACT_EMAIL || 'contacto@example.com',
  captcha: { siteKey: process.env.RECAPTCHA_SITE_KEY || null, secret: process.env.RECAPTCHA_SECRET_KEY || null },
  indexHtml: async () => readFileSync(join(ROOT, 'index.html'), 'utf8'),
  mailer: async (to, _s, text, html) => { mails[to] = text; if (html) htmls[to] = html; console.log(`[mail] ${to}\n${text}\n`); },
});

const types: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

createServer(async (req, res) => {
  const url = new URL(req.url!, `http://localhost:${PORT}`);
  if (url.pathname === '/__dev/mail') {
    const to = url.searchParams.get('to') ?? '';
    // ?html=1 → vista previa de la versión HTML del último correo
    if (url.searchParams.get('html')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(htmls[to] ?? ''); }
    else res.end(mails[to] ?? '');
    return;
  }
  if (url.pathname === '/__dev/now') { now = new Date(url.searchParams.get('iso') ?? Date.now()); res.end(now.toISOString()); return; }
  if (url.pathname.startsWith('/api/')) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v) headers.set(k, Array.isArray(v) ? v.join(',') : v);
    const body = chunks.length && req.method !== 'GET' ? Buffer.concat(chunks) : undefined;
    const r = await app(new Request(url, { method: req.method, headers, body }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  // Igual que el rewrite de Vercel: las invitaciones se sirven con metadatos Open Graph de la liga.
  const inv = url.pathname.match(/^\/join\/([^/]+)$/);
  if (inv && req.method === 'GET') {
    const r = await app(new Request(new URL(`/api/og/join/${inv[1]}`, url), { headers: { cookie: req.headers.cookie ?? '' } }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(await r.text());
    return;
  }
  let f = join(ROOT, url.pathname);
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(ROOT, 'index.html');
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' });
  createReadStream(f).pipe(res);
}).listen(PORT, () => console.log(`WhatsHub local en http://localhost:${PORT}  (admins: ${ADMINS.join(', ')})`));
