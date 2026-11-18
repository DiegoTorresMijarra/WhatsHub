import { createDb } from './_lib/db';
import { createApp } from './_lib/app';
import { resendMailer } from './_lib/deps';

let app: ((req: Request) => Promise<Response>) | undefined;

function build() {
  const appUrl = process.env.APP_URL ?? 'http://localhost:4200';
  return createApp({
    db: createDb(process.env.DATABASE_URL!),
    now: () => new Date(),
    mailer: resendMailer(process.env.RESEND_API_KEY, process.env.MAIL_FROM ?? 'WhatsHub <onboarding@resend.dev>'),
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
