/**
 * Google reCAPTCHA v3 (invisible). Opcional: sin RECAPTCHA_SECRET_KEY no se exige ni se carga nada.
 * https://developers.google.com/recaptcha/docs/verify
 */
export interface CaptchaConfig {
  /** Clave pública (la usa la web; se anuncia en /config). */
  siteKey?: string | null;
  /** Clave secreta (solo servidor). Sin ella, la verificación se omite. */
  secret?: string | null;
  /** Puntuación mínima aceptada (0..1). Por defecto 0,5. */
  minScore?: number;
  fetchImpl?: typeof fetch;
}

export type CaptchaResult = 'ok' | 'skipped' | 'failed' | 'unavailable';

export async function verifyCaptcha(cfg: CaptchaConfig | undefined, token: unknown, action: string, ip?: string | null): Promise<CaptchaResult> {
  if (!cfg?.secret) return 'skipped';
  if (typeof token !== 'string' || !token || token.length > 4000) return 'failed';
  const body = new URLSearchParams({ secret: cfg.secret, response: token });
  if (ip) body.set('remoteip', ip);
  try {
    const r = await (cfg.fetchImpl ?? fetch)('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST', body, signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return 'unavailable';
    const v = (await r.json()) as { success?: boolean; score?: number; action?: string };
    if (!v.success) return 'failed';
    if (v.action && v.action !== action) return 'failed';
    if (typeof v.score === 'number' && v.score < (cfg.minScore ?? 0.5)) return 'failed';
    return 'ok';
  } catch { return 'unavailable'; }
}
