import { describe, expect, it, vi } from 'vitest';
import { brevoMailer } from '../_lib/deps';
import { magicLinkEmail } from '../_lib/emails';

describe('brevoMailer', () => {
  it('envía a la API de Brevo con api-key y el cuerpo esperado', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"messageId":"x"}', { status: 201 }));
    await brevoMailer({ apiKey: 'k', fromEmail: 'login@w.es', fromName: 'WhatsHub', fetchImpl: fetchImpl as any })('a@x.es', 'Asunto', 'Hola');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe('k');
    expect(JSON.parse(init.body as string)).toEqual({
      sender: { name: 'WhatsHub', email: 'login@w.es' }, to: [{ email: 'a@x.es' }], subject: 'Asunto', textContent: 'Hola',
    });
  });
  it('incluye htmlContent si hay versión HTML', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 201 }));
    await brevoMailer({ apiKey: 'k', fromEmail: 'l@w.es', fromName: 'W', fetchImpl: fetchImpl as any })('a@x.es', 'S', 't', '<p>h</p>');
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ textContent: 't', htmlContent: '<p>h</p>' });
  });
  it('añade «responder a» con el correo de contacto', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 201 }));
    await brevoMailer({ apiKey: 'k', fromEmail: 'l@w.es', fromName: 'WhatsHub', replyTo: 'hola@w.es', fetchImpl: fetchImpl as any })('a@x.es', 'S', 't');
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.replyTo).toEqual({ email: 'hola@w.es', name: 'WhatsHub' });
  });
  it('el correo de acceso muestra el contacto solo si existe', () => {
    const base = { link: 'https://w/a', code: '123456', ttlMin: 15, appUrl: 'https://w' };
    expect(magicLinkEmail(base).text).not.toMatch(/Escríbenos/);
    const m = magicLinkEmail({ ...base, contactEmail: 'hola@w.es' });
    expect(m.text).toMatch(/Escríbenos a hola@w\.es/);
    expect(m.html).toMatch(/mailto:hola@w\.es/);
  });
  it('sin clave imprime en consola y no llama a la red', async () => {
    const fetchImpl = vi.fn();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await brevoMailer({ apiKey: undefined, fromEmail: '', fromName: 'W', fetchImpl: fetchImpl as any })('a@x.es', 'S', 'cuerpo');
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(log.mock.calls[0][0]).toMatch(/a@x\.es/);
    log.mockRestore();
  });
  it('lanza si Brevo responde error (el login no debe fingir éxito)', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"message":"Sender not valid"}', { status: 400 }));
    await expect(brevoMailer({ apiKey: 'k', fromEmail: 'x@x.es', fromName: 'W', fetchImpl: fetchImpl as any })('a@x.es', 'S', 't')).rejects.toThrow(/Brevo 400/);
  });
});

describe('plantilla del enlace mágico', () => {
  const base = { link: 'https://w.es/auth/verify?token=abc', code: '123456', ttlMin: 15, appUrl: 'https://w.es' };
  it('asunto con código; texto y HTML con enlace y código', () => {
    const m = magicLinkEmail(base);
    expect(m.subject).toBe('123456 es tu código de acceso a WhatsHub');
    expect(m.text).toMatch(/código: 123456/);
    expect(m.text).toContain(base.link);
    expect(m.html).toContain(`href="${base.link}"`);
    expect(m.html).toContain('123 456');
    expect(m.html).toMatch(/15 minutos/);
  });
  it('saluda por el nombre y lo escapa', () => {
    const m = magicLinkEmail({ ...base, name: '<b>Ana</b>' });
    expect(m.html).toContain('Hola, &lt;b&gt;Ana&lt;/b&gt;');
    expect(m.html).not.toContain('<b>Ana</b>');
    expect(m.text).toMatch(/^Hola, <b>Ana<\/b>:/);
  });
});
