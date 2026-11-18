import { describe, expect, it, vi } from 'vitest';
import { brevoMailer } from '../_lib/deps';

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
