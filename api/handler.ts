import { createDb } from './_lib/db';
import { createApp } from './_lib/app';
import { brevoMailer } from './_lib/deps';

let app: ((req: Request) => Promise<Response>) | undefined;
let index: { html: string; at: number } | undefined;

/** index.html estático de la propia app (cacheado 5 min), para inyectar metadatos en /join/:código. */
async function indexHtml(appUrl: string): Promise<string> {
  if (index && Date.now() - index.at < 300_000) return index.html;
  const r = await fetch(`${appUrl.replace(/\/$/, '')}/index.html`, { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(`index.html ${r.status}`);
  index = { html: await r.text(), at: Date.now() };
  return index.html;
}

function build() {
  const appUrl = process.env.APP_URL ?? 'http://localhost:4200';
  return createApp({
    db: createDb(process.env.DATABASE_URL!),
    now: () => new Date(),
    mailer: brevoMailer({
      apiKey: process.env.BREVO_API_KEY,
      fromEmail: process.env.MAIL_FROM_EMAIL ?? '',
      fromName: process.env.MAIL_FROM_NAME ?? 'WhatsHub',
    }),
    adminEmails: (process.env.ADMIN_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    appUrl,
    secureCookie: appUrl.startsWith('https://'),
    indexHtml: () => indexHtml(appUrl),
  });
}

export default {
  fetch(req: Request): Promise<Response> {
    app ??= build();
    return app(req);
  },
};
