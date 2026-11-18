import type { Db } from './db';

export interface Deps {
  db: Db;
  now: () => Date;
  mailer: (to: string, subject: string, text: string) => Promise<void>;
  adminEmails: string[];
  appUrl: string;
  secureCookie: boolean;
}

export function resendMailer(apiKey: string | undefined, from: string) {
  return async (to: string, subject: string, text: string) => {
    if (!apiKey) {
      console.log(`[mail dev] to=${to} subject=${subject}\n${text}`);
      return;
    }
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}`);
  };
}
