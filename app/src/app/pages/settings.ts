import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api';
import { Auth } from '../core/auth';
import { IONIC } from '../core/ionic';

@Component({
  selector: 'page-settings',
  imports: [FormsModule, RouterLink, ...IONIC],
  template: `
    <ion-header><ion-toolbar><ion-title>Ajustes</ion-title></ion-toolbar></ion-header>
    <ion-content class="ion-padding">
      <div class="mx-auto flex max-w-xl flex-col gap-3">
        <ion-item lines="full"><ion-label><p>Email</p><h3>{{ auth.user()?.email }}</h3></ion-label></ion-item>
        <form class="flex items-end gap-2" (ngSubmit)="save()">
          <ion-item lines="full" class="flex-1">
            <ion-input label="Nombre visible" labelPlacement="floating" name="n" maxlength="40" [(ngModel)]="name" />
          </ion-item>
          <ion-button type="submit" [disabled]="!name.trim()">Guardar</ion-button>
        </form>
        @if (msg()) { <p class="text-sm">{{ msg() }}</p> }
        @if (auth.user()?.isAdmin) {
          <ion-button fill="outline" routerLink="/admin"><ion-icon slot="start" name="shield-checkmark-outline" />Resultados oficiales</ion-button>
        }
        <ion-button color="medium" fill="outline" (click)="auth.logout()"><ion-icon slot="start" name="log-out-outline" />Cerrar sesión</ion-button>
      </div>
    </ion-content>
  `,
})
export class SettingsPage {
  auth = inject(Auth);
  private api = inject(Api);
  name = this.auth.user()?.displayName ?? '';
  msg = signal('');

  async save() {
    try {
      const r = await this.api.patch<{ user: any }>('/me', { displayName: this.name });
      this.auth.user.set(r.user);
      this.msg.set('Guardado ✔');
    } catch (e) { this.msg.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }
}
