import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { createApp } from '../_lib/app';
import type { CaptchaConfig } from '../_lib/captcha';
import type { Db } from '../_lib/db';
import { seedParties } from '../_lib/seed';

export const CLOSES = new Date('2026-11-29T19:00:00Z');

export async function setup(opts: { now?: Date; admins?: string[]; captcha?: CaptchaConfig } = {}) {
  const pg = new PGlite();
  await pg.exec(readFileSync('db/schema.sql', 'utf8'));
  const db: Db = {
    async query(text, params = []) { return (await pg.query(text, params)).rows as any[]; },
    async batch(qs) { await pg.transaction(async (tx) => { for (const q of qs) await tx.query(q.text, q.params ?? []); }); },
  };
  await seedParties(db, readFileSync('api/test/parties.fixture.csv', 'utf8'));
  const state = { now: opts.now ?? new Date('2026-11-20T10:00:00Z') };
  const mails: { to: string; text: string }[] = [];
  const app = createApp({
    db, now: () => state.now, adminEmails: opts.admins ?? ['admin@x.es'],
    appUrl: 'http://localhost:4200', secureCookie: false, captcha: opts.captcha,
    mailer: async (to, _s, text) => { mails.push({ to, text }); },
  });
  const call = async (method: string, path: string, opts: { body?: unknown; raw?: string; cookie?: string } = {}) => {
    const res = await app(new Request(`http://localhost/api${path}`, {
      method,
      headers: { ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.raw === undefined ? { 'content-type': 'application/json' } : {}) },
      body: opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    }));
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  };
  /** Login completo por enlace mágico; devuelve la cookie. */
  const login = async (email: string) => {
    await call('POST', '/auth/request', { body: { email } });
    const token = mails.filter((m) => m.to === email).at(-1)!.text.match(/token=([\w-]+)/)![1];
    const r = await call('POST', '/auth/verify', { body: { token } });
    return r.headers.get('set-cookie')!.split(';')[0];
  };
  return { call, login, mails, state, db };
}

export const goodPrediction = {
  seats: { psoe: 140, pp: 110, vox: 60, otros: 40 },
  planA: { kind: 'government', candidate: 'psoe', supporters: ['vox'] },
  planB: { kind: 'repeat' },
};
