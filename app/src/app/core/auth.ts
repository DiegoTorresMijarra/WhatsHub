import { Injectable, inject, signal } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { Api, ApiError } from './api';

export interface User {
  id: string; email: string; displayName: string; nameConfirmed: boolean; votedPartyId: string | null; isAdmin: boolean;
}
const JOIN_KEY = 'wh_join';

@Injectable({ providedIn: 'root' })
export class Auth {
  private api = inject(Api);
  private router = inject(Router);
  user = signal<User | null>(null);
  private loaded = false;

  async load(): Promise<User | null> {
    if (!this.loaded) {
      try {
        this.user.set((await this.api.get<{ user: User }>('/me')).user);
        this.loaded = true;
      } catch (e) {
        // 401 = sin sesión. Cualquier otro fallo (API caída, red) no debe dejar la app en blanco:
        // se trata como "sin sesión" y se reintenta en la siguiente navegación.
        this.user.set(null);
        this.loaded = e instanceof ApiError && e.status === 401;
      }
    }
    return this.user();
  }

  /** `website` es el campo trampa (honeypot); `captchaToken`, el de reCAPTCHA si está activo. */
  requestLink(email: string, extra: { website?: string; captchaToken?: string | null } = {}) {
    return this.api.post('/auth/request', { email, ...extra });
  }

  async verify(payload: { token: string } | { email: string; code: string }) {
    const r = await this.api.post<{ user: User }>('/auth/verify', payload);
    this.user.set(r.user);
    this.loaded = true;
    await this.afterLogin();
  }

  /**
   * Tras el login: primero se pide el nombre (si no lo ha elegido nunca); después,
   * si había una invitación pendiente (enlace /join/CÓDIGO), se canjea. Si no, al inicio.
   */
  async afterLogin() {
    if (!this.user()?.nameConfirmed) {
      await this.router.navigate(['/bienvenida'], { replaceUrl: true });
      return;
    }
    const code = localStorage.getItem(JOIN_KEY);
    if (code) {
      // No se une automáticamente: se vuelve a la invitación para que confirme.
      localStorage.removeItem(JOIN_KEY);
      await this.router.navigate(['/join', code], { replaceUrl: true });
      return;
    }
    await this.router.navigate(['/inicio'], { replaceUrl: true });
  }

  setPendingJoin(code: string) { localStorage.setItem(JOIN_KEY, code); }

  async logout() {
    await this.api.post('/auth/logout');
    this.user.set(null);
    await this.router.navigate(['/login'], { replaceUrl: true });
  }
}

export const authGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const u = await inject(Auth).load();
  if (!u) return router.createUrlTree(['/login']);
  return u.nameConfirmed ? true : router.createUrlTree(['/bienvenida']);
};

/** Solo exige sesión (para la pantalla de elegir nombre). */
export const sessionGuard: CanActivateFn = async () => {
  const router = inject(Router);
  return (await inject(Auth).load()) ? true : router.createUrlTree(['/login']);
};

export const adminGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const u = await inject(Auth).load();
  return u?.isAdmin ? true : router.createUrlTree(['/inicio']);
};
