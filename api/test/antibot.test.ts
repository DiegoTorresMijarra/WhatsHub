import { describe, expect, it } from 'vitest';
import { setup } from './helpers';

const fakeGoogle = (reply: object | 'down') => (async (_url: unknown, init?: RequestInit) => {
  if (reply === 'down') throw new Error('sin red');
  const p = new URLSearchParams(String(init?.body));
  return new Response(JSON.stringify(p.get('response') === 'bueno' ? reply : { success: false }), { status: 200 });
}) as typeof fetch;

describe('honeypot en el acceso', () => {
  it('si el campo trampa llega relleno, responde ok pero no envía correo', async () => {
    const { call, mails } = await setup();
    const r = await call('POST', '/auth/request', { body: { email: 'a@x.es', website: 'http://spam' } });
    expect(r.status).toBe(200);
    expect(mails).toHaveLength(0);
  });
  it('vacío no molesta', async () => {
    const { call, mails } = await setup();
    expect((await call('POST', '/auth/request', { body: { email: 'a@x.es', website: '' } })).status).toBe(200);
    expect(mails).toHaveLength(1);
  });
});

describe('reCAPTCHA (opcional)', () => {
  it('sin claves: no se exige y /config no anuncia clave', async () => {
    const { call, mails } = await setup();
    expect((await call('GET', '/config')).body.captchaSiteKey).toBeNull();
    expect((await call('GET', '/config')).body.contactEmail).toBeNull();
    expect((await call('POST', '/auth/request', { body: { email: 'a@x.es' } })).status).toBe(200);
    expect(mails).toHaveLength(1);
  });
  it('con claves: anuncia la pública y exige token válido', async () => {
    const captcha = { siteKey: 'pub', secret: 'sec', fetchImpl: fakeGoogle({ success: true, score: 0.9, action: 'login' }) };
    const { call, mails } = await setup({ captcha });
    expect((await call('GET', '/config')).body.captchaSiteKey).toBe('pub');
    expect((await call('POST', '/auth/request', { body: { email: 'a@x.es' } })).status).toBe(400);
    expect((await call('POST', '/auth/request', { body: { email: 'a@x.es', captchaToken: 'malo' } })).status).toBe(400);
    expect((await call('POST', '/auth/request', { body: { email: 'a@x.es', captchaToken: 'bueno' } })).status).toBe(200);
    expect(mails).toHaveLength(1);
  });
  it('puntuación baja o acción distinta → rechazo; Google caído → 503', async () => {
    const low = await setup({ captcha: { siteKey: 'p', secret: 's', fetchImpl: fakeGoogle({ success: true, score: 0.1, action: 'login' }) } });
    expect((await low.call('POST', '/auth/request', { body: { email: 'a@x.es', captchaToken: 'bueno' } })).status).toBe(400);
    const act = await setup({ captcha: { siteKey: 'p', secret: 's', fetchImpl: fakeGoogle({ success: true, score: 0.9, action: 'otra' }) } });
    expect((await act.call('POST', '/auth/request', { body: { email: 'a@x.es', captchaToken: 'bueno' } })).status).toBe(400);
    const down = await setup({ captcha: { siteKey: 'p', secret: 's', fetchImpl: fakeGoogle('down') } });
    expect((await down.call('POST', '/auth/request', { body: { email: 'a@x.es', captchaToken: 'bueno' } })).status).toBe(503);
  });
});
