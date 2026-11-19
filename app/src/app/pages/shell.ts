import { Component, inject, signal } from '@angular/core';
import { IONIC } from '../core/ionic';
import { PredictionStatus } from '../core/prediction-status';

const TABS = ['inicio', 'porra', 'ligas', 'ajustes'] as const;

/**
 * Barra de pestañas flotante tipo «cristal». Al hacer scroll hacia abajo se compacta (solo iconos)
 * y al subir o volver arriba recupera los textos, como en iOS.
 */
@Component({
  selector: 'page-shell',
  imports: [...IONIC],
  template: `
    <ion-tabs (ionTabsDidChange)="onTab($event.tab)" (ionScroll)="onScroll($event)">
      <ion-tab-bar slot="bottom" class="wh-glass-bar" [class.wh-compact]="compact()" [style.--wh-tab-i]="index()">
        <span class="wh-glass-pill" aria-hidden="true"></span>
        <!-- Animación continua invisible: obliga a Chrome Android a repintar el cristal durante el scroll -->
        <span class="wh-bar-keepalive" aria-hidden="true"></span>
        <ion-tab-button tab="inicio"><ion-icon name="home-outline" /><ion-label>Inicio</ion-label></ion-tab-button>
        <ion-tab-button tab="porra">
          <ion-icon name="document-text-outline" /><ion-label>Mi porra</ion-label>
          @if (status.pending()) { <ion-badge class="wh-tab-badge" data-porra-pending aria-label="Porra pendiente">!</ion-badge> }
        </ion-tab-button>
        <ion-tab-button tab="ligas"><ion-icon name="trophy-outline" /><ion-label>Ligas</ion-label></ion-tab-button>
        <ion-tab-button tab="ajustes"><ion-icon name="person-outline" /><ion-label>Perfil</ion-label></ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class ShellPage {
  status = inject(PredictionStatus);
  index = signal(0);
  compact = signal(false);
  private lastY = 0;
  private acc = 0;

  constructor() { void this.status.refresh(); }

  onTab(tab: string) {
    const i = TABS.indexOf(tab as (typeof TABS)[number]);
    if (i >= 0) this.index.set(i);
    this.compact.set(false);
    this.lastY = 0;
    this.acc = 0;
  }

  /** Compacta al bajar y expande al subir, con histéresis (24 px seguidos) para que no parpadee. */
  onScroll(ev: Event) {
    const y = (ev as CustomEvent<{ scrollTop: number }>).detail?.scrollTop ?? 0;
    const dy = y - this.lastY;
    this.lastY = y;
    if (y < 24) { this.acc = 0; this.compact.set(false); return; }
    this.acc = Math.sign(dy) === Math.sign(this.acc) ? this.acc + dy : dy;
    if (this.acc > 24) this.compact.set(true);
    else if (this.acc < -24) this.compact.set(false);
  }
}
