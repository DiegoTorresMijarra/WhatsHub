import { Injectable, inject, signal } from '@angular/core';
import { Router, CanActivateFn } from '@angular/router';
import { Api, ApiError } from './api';

export interface User { id: string; email: string; displayName: string; isAdmin: boolean }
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

  requestLink(email: string) { return this.api.post('/auth/request', { email }); }

  async verify(payload: { token: string } | { email: string; code: string }) {
    const r = await this.api.post<{ user: User }>('/auth/verify', payload);
    this.user.set(r.user);
    this.loaded = true;
    await this.afterLogin();
  }

  /** Si había una invitación pendiente (enlace /join/CÓDIGO), se canjea tras el login. */
  async afterLogin() {
    const code = localStorage.getItem(JOIN_KEY);
    if (code) {
      localStorage.removeItem(JOIN_KEY);
      try {
        const r = await this.api.post<{ league: { id: string } }>('/leagues/join', { code });
        await this.router.navigate(['/liga', r.league.id], { replaceUrl: true });
        return;
      } catch { /* código inválido: seguimos al inicio */ }
    }
    await this.router.navigate(['/ligas'], { replaceUrl: true });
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
  return (await inject(Auth).load()) ? true : router.createUrlTree(['/login']);
};

export const adminGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const u = await inject(Auth).load();
  return u?.isAdmin ? true : router.createUrlTree(['/ligas']);
};
