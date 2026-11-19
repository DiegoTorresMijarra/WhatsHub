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
      fromName: process.env.MAIL_FROM_NAME || 'WhatsHub',
      replyTo: process.env.CONTACT_EMAIL || null,
    }),
    contactEmail: process.env.CONTACT_EMAIL || null,
    adminEmails: (process.env.ADMIN_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    appUrl,
    secureCookie: appUrl.startsWith('https://'),
    indexHtml: () => indexHtml(appUrl),
    // reCAPTCHA v3: inactivo hasta que existan RECAPTCHA_SITE_KEY y RECAPTCHA_SECRET_KEY.
    captcha: {
      siteKey: process.env.RECAPTCHA_SITE_KEY || null,
      secret: process.env.RECAPTCHA_SECRET_KEY || null,
      minScore: process.env.RECAPTCHA_MIN_SCORE ? Number(process.env.RECAPTCHA_MIN_SCORE) : undefined,
    },
    // Variables de sistema de Vercel (mismo commit con el que se compiló la web de este despliegue).
    version: {
      commit: process.env.VERCEL_GIT_COMMIT_SHA || 'dev',
      deploymentId: process.env.VERCEL_DEPLOYMENT_ID ?? null,
      env: process.env.VERCEL_ENV ?? null,
    },
  });
}

export default {
  fetch(req: Request): Promise<Response> {
    app ??= build();
    return app(req);
  },
};
