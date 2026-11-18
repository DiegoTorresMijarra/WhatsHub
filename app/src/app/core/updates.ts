import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { ToastController } from '@ionic/angular';
import { BUILD } from './version.generated';

const RELOADED_KEY = 'wh_reloaded_for';

/**
 * Control de versión de la app frente a la desplegada.
 *
 * - La API anuncia el commit desplegado en la cabecera `x-app-version` de cada respuesta (y en /api/version).
 *   `Api` llama a `observe()` con ella: si no coincide con el commit con el que se compiló esta app,
 *   hay una versión nueva y hay que recargar.
 * - El service worker (PWA) también avisa cuando ha descargado la versión nueva (VERSION_READY).
 * - Recién abierta la app se recarga sola (aún no has hecho nada); si no, aviso con «Recargar»
 *   (no recargamos a mitad de rellenar la porra).
 * - Antes de recargar se activa la versión nueva en el service worker; si no, la recarga
 *   serviría otra vez la versión vieja de la caché.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdates {
  private sw = inject(SwUpdate);
  private toasts = inject(ToastController);
  private readonly started = Date.now();
  private notified = false;

  /** Versión de esta app (compilada) y la última que ha anunciado el servidor. */
  readonly client = BUILD;
  readonly server = signal<string | null>(null);
  readonly outdated = signal(false);

  init() {
    if (this.sw.isEnabled) {
      this.sw.versionUpdates.subscribe((e) => { if (e.type === 'VERSION_READY') this.flag('sw'); });
      this.sw.unrecoverable.subscribe(() => location.reload());
    }
    const check = () => {
      void this.fetchServerVersion();
      if (this.sw.isEnabled) void this.sw.checkForUpdate().catch(() => false);
    };
    check();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 15 * 60_000);
  }

  /** Lo llama `Api` con la cabecera x-app-version de cada respuesta. */
  observe(serverCommit: string | null) {
    if (!serverCommit) return;
    this.server.set(serverCommit);
    if (serverCommit === 'dev' || this.client.commit === 'dev') return; // sin versión real: no se compara
    if (serverCommit !== this.client.commit) this.flag('api');
    else sessionStorage.removeItem(RELOADED_KEY);
  }

  async fetchServerVersion() {
    try {
      const r = await fetch('/api/version', { cache: 'no-store' });
      this.observe(r.headers.get('x-app-version') ?? (await r.json()).commit ?? null);
    } catch { /* sin red: ya se comprobará */ }
  }

  /** Activa la versión nueva del service worker (si la hay) y recarga. */
  async reload() {
    if (this.sw.isEnabled) {
      try { if (await this.sw.checkForUpdate()) await this.sw.activateUpdate(); } catch { /* recargamos igualmente */ }
    }
    location.reload();
  }

  private flag(_source: 'api' | 'sw') {
    this.outdated.set(true);
    if (this.notified) return;
    // Recién abierta: recarga directa. Solo una vez por versión, para no entrar en bucle si el
    // despliegue aún está a medias (web nueva y API vieja o al revés).
    const target = this.server() ?? 'sw';
    let already = false;
    try { already = sessionStorage.getItem(RELOADED_KEY) === target; } catch { /* sin storage */ }
    if (Date.now() - this.started < 8000 && !already) {
      try { sessionStorage.setItem(RELOADED_KEY, target); } catch { /* sin storage */ }
      void this.reload();
      return;
    }
    this.notified = true;
    void this.toast();
  }

  private async toast() {
    const t = await this.toasts.create({
      header: 'Versión nueva disponible', message: 'Recarga para usarla.',
      position: 'top', icon: 'refresh-outline', cssClass: 'wh-update-toast', layout: 'baseline',
      buttons: [{ text: 'Recargar', role: 'confirm', handler: () => { void this.reload(); } }],
    });
    await t.present();
  }
}
