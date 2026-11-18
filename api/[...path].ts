import { createDb } from './_lib/db';
import { createApp } from './_lib/app';
import { brevoMailer } from './_lib/deps';

let app: ((req: Request) => Promise<Response>) | undefined;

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
  });
}

export default {
  fetch(req: Request): Promise<Response> {
    app ??= build();
    return app(req);
  },
};
