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

  constructor() { void this.status.refresh(); }

  onTab(tab: string) {
    const i = TABS.indexOf(tab as (typeof TABS)[number]);
    if (i >= 0) this.index.set(i);
    this.compact.set(false);
    this.lastY = 0;
  }

  onScroll(ev: Event) {
    const y = (ev as CustomEvent<{ scrollTop: number }>).detail?.scrollTop ?? 0;
    const dy = y - this.lastY;
    if (y < 24) this.compact.set(false);
    else if (dy > 6) this.compact.set(true);
    else if (dy < -6) this.compact.set(false);
    if (Math.abs(dy) > 6 || y < 24) this.lastY = y;
  }
}
