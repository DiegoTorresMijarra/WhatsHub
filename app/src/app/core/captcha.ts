import { Injectable, inject } from '@angular/core';
import { Api } from './api';
import { Config } from './models';

declare global {
  interface Window { grecaptcha?: { ready(cb: () => void): void; execute(key: string, o: { action: string }): Promise<string> } }
}

/**
 * reCAPTCHA v3 invisible. Solo se carga si el servidor anuncia una clave (`/config.captchaSiteKey`);
 * sin clave no se descarga nada y `token()` devuelve null.
 */
@Injectable({ providedIn: 'root' })
export class Captcha {
  private api = inject(Api);
  private key?: Promise<string | null>;
  private cfg?: Promise<Config | null>;
  private script?: Promise<void>;

  siteKey(): Promise<string | null> {
    this.key ??= this.config().then((c) => c?.captchaSiteKey ?? null);
    return this.key;
  }

  /** /config se pide una vez y se comparte (captcha y correo de contacto del login). */
  private config(): Promise<Config | null> {
    this.cfg ??= this.api.get<Config>('/config').catch(() => { this.cfg = undefined; this.key = undefined; return null; });
    return this.cfg;
  }

  contactEmail(): Promise<string | null> {
    return this.config().then((c) => c?.contactEmail ?? null);
  }

  /** Precarga el script (al abrir el login) para que el envío sea instantáneo. */
  async prepare(): Promise<boolean> {
    const key = await this.siteKey();
    if (!key) return false;
    this.script ??= new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(key)}`;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { this.script = undefined; reject(new Error('captcha')); };
      document.head.appendChild(s);
    });
    await this.script;
    return true;
  }

  async token(action: string): Promise<string | null> {
    const key = await this.siteKey();
    if (!key) return null;
    try {
      await this.prepare();
      const g = window.grecaptcha!;
      await new Promise<void>((r) => g.ready(r));
      return await g.execute(key, { action });
    } catch { return null; } // el servidor decidirá (rechaza si el captcha es obligatorio)
  }
}
