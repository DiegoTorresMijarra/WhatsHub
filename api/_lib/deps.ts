import type { CaptchaConfig } from './captcha';
import type { Db } from './db';

export interface Deps {
  db: Db;
  now: () => Date;
  /** `html` es opcional: si llega, se envía junto al texto plano. */
  mailer: (to: string, subject: string, text: string, html?: string) => Promise<void>;
  adminEmails: string[];
  appUrl: string;
  secureCookie: boolean;
  /** index.html de la SPA (para inyectar metadatos Open Graph en los enlaces de invitación). */
  indexHtml?: () => Promise<string>;
  /** Versión desplegada (commit). Se anuncia en /version y en la cabecera x-app-version de cada respuesta. */
  version?: { commit: string; deploymentId?: string | null; env?: string | null };
  /** reCAPTCHA v3 opcional (sin claves no se exige). */
  captcha?: CaptchaConfig;
}

export interface BrevoOptions {
  apiKey: string | undefined;
  /** Remitente: debe ser un remitente/dominio validado en Brevo. */
  fromEmail: string;
  fromName: string;
  fetchImpl?: typeof fetch;
}

/** Envío transaccional con Brevo (https://developers.brevo.com/reference/sendtransacemail). */
export function brevoMailer({ apiKey, fromEmail, fromName, fetchImpl = fetch }: BrevoOptions) {
  return async (to: string, subject: string, text: string, html?: string) => {
    if (!apiKey) {
      // Sin clave (desarrollo): el email se imprime en consola en lugar de enviarse.
      console.log(`[mail dev] to=${to} subject=${subject}\n${text}`);
      return;
    }
    const r = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail }, to: [{ email: to }], subject, textContent: text,
        ...(html ? { htmlContent: html } : {}),
      }),
    });
    if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 200)}`);
  };
}
