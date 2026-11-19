import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { AppUpdates } from './core/updates';
import { TabNav } from './ui/tab-nav';

@Component({
  selector: 'app-root',
  imports: [IonApp, IonRouterOutlet, TabNav],
  template: `<ion-app><ion-router-outlet /></ion-app><wh-tab-nav />`,
})
export class App {
  constructor() { inject(AppUpdates).init(); }
}
