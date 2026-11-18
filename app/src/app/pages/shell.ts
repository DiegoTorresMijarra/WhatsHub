import { Component } from '@angular/core';
import { IONIC } from '../core/ionic';

@Component({
  selector: 'page-shell',
  imports: [...IONIC],
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="ligas"><ion-icon name="people-outline" /><ion-label>Ligas</ion-label></ion-tab-button>
        <ion-tab-button tab="porra"><ion-icon name="list-outline" /><ion-label>Mi porra</ion-label></ion-tab-button>
        <ion-tab-button tab="ajustes"><ion-icon name="person-circle-outline" /><ion-label>Ajustes</ion-label></ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class ShellPage {}
