import { Injectable, inject } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { ToastController } from '@ionic/angular';

/**
 * Actualizaciones de la PWA. Sin esto, la app instalada sigue con la versión vieja en caché
 * hasta que se cierra y se abre (a veces dos veces).
 * - Al arrancar: si hay versión nueva lista en los primeros segundos, se recarga sola (aún no has hecho nada).
 * - Después: aviso con botón «Actualizar» (no recargamos a mitad de rellenar la porra).
 * - Se comprueba al volver a la app y cada 15 minutos.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdates {
  private sw = inject(SwUpdate);
  private toasts = inject(ToastController);
  private readonly started = Date.now();
  private shown = false;

  init() {
    if (!this.sw.isEnabled) return;
    this.sw.versionUpdates.subscribe((e) => {
      if (e.type === 'VERSION_READY') void this.ready();
    });
    this.sw.unrecoverable.subscribe(() => location.reload());
    const check = () => this.sw.checkForUpdate().catch(() => false);
    void check();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check(); });
    setInterval(check, 15 * 60_000);
  }

  private async ready() {
    if (Date.now() - this.started < 8000) { location.reload(); return; }
    if (this.shown) return;
    this.shown = true;
    const t = await this.toasts.create({
      message: 'Hay una versión nueva de WhatsHub', position: 'bottom', cssClass: 'wh-update-toast',
      buttons: [{ text: 'Actualizar', handler: () => location.reload() }],
    });
    await t.present();
  }
}
