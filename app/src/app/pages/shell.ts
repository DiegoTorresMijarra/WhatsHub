import { Component, inject } from '@angular/core';
import { IONIC } from '../core/ionic';
import { PredictionStatus } from '../core/prediction-status';

/**
 * Contenedor de las pestañas. El menú inferior no está aquí sino en <wh-tab-nav> (fuera de <ion-app>),
 * para que quede fijo a la ventana en Chrome Android.
 */
@Component({
  selector: 'page-shell',
  imports: [...IONIC],
  template: `<ion-tabs></ion-tabs>`,
})
export class ShellPage {
  constructor() { void inject(PredictionStatus).refresh(); }
}
