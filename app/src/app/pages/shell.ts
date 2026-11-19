import { Component, inject } from '@angular/core';
import { IONIC } from '../core/ionic';
import { PredictionStatus } from '../core/prediction-status';

@Component({
  selector: 'page-shell',
  imports: [...IONIC],
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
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
  constructor() { void this.status.refresh(); }
}
