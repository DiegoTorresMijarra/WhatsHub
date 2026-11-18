import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToastController } from '@ionic/angular';
import { Api, ApiError } from '../core/api';
import { Auth, User } from '../core/auth';
import { IONIC } from '../core/ionic';
import { initials } from '../core/parties';

@Component({
  selector: 'page-settings',
  imports: [FormsModule, RouterLink, ...IONIC],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar><ion-title>Perfil</ion-title></ion-toolbar></ion-header>
    <ion-content>
      <div class="wh-page">
        <div class="flex items-center gap-4">
          <span class="wh-avatar h-14 w-14 text-lg">{{ ini(auth.user()?.displayName ?? '') }}</span>
          <div class="min-w-0">
            <div class="wh-h2 truncate">{{ auth.user()?.displayName }}</div>
            <div class="wh-muted truncate text-sm">{{ auth.user()?.email }}</div>
          </div>
        </div>

        <form class="wh-card wh-card-pad flex flex-col gap-3" (ngSubmit)="save()">
          <label class="flex flex-col gap-1.5">
            <span class="text-[13px] font-medium wh-ink2">Nombre visible</span>
            <input class="wh-input-plain" name="n" maxlength="40" [(ngModel)]="name" />
          </label>
          <span class="wh-muted text-xs">Así te ven los demás en las clasificaciones.</span>
          <ion-button type="submit" class="self-end" [disabled]="name.trim().length < 2 || name.trim() === auth.user()?.displayName">Guardar</ion-button>
          @if (error()) { <div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ error() }}</div> }
        </form>

        <div class="wh-card overflow-hidden">
          @if (auth.user()?.isAdmin) {
            <div class="wh-row wh-row-link py-4" routerLink="/admin">
              <ion-icon name="shield-checkmark-outline" class="text-xl wh-ink2" />
              <div class="flex-1">
                <div class="text-[15px] font-semibold">Panel de administración</div>
                <div class="wh-muted text-[13px]">Ligas, usuarios, estadísticas y resultados</div>
              </div>
              <ion-icon name="chevron-forward" class="wh-muted" />
            </div>
          }
          <div class="wh-row wh-row-link py-4" (click)="auth.logout()">
            <ion-icon name="log-out-outline" class="text-xl wh-ink2" />
            <div class="flex-1 text-[15px] font-semibold">Cerrar sesión</div>
          </div>
        </div>
      </div>
    </ion-content>
  `,
})
export class SettingsPage {
  auth = inject(Auth);
  ini = initials;
  private api = inject(Api);
  private toasts = inject(ToastController);
  name = this.auth.user()?.displayName ?? '';
  error = signal('');

  async save() {
    this.error.set('');
    try {
      const r = await this.api.patch<{ user: User }>('/me', { displayName: this.name });
      this.auth.user.set(r.user);
      this.name = r.user.displayName;
      (await this.toasts.create({ message: 'Nombre actualizado', duration: 1600, position: 'top', icon: 'checkmark-circle' })).present();
    } catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }
}
