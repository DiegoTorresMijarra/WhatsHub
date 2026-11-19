import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToastController } from '@ionic/angular';
import { Api, ApiError } from '../core/api';
import { Auth, User } from '../core/auth';
import { IONIC } from '../core/ionic';
import { Config, Party } from '../core/models';
import { partyColor } from '../core/parties';
import { PartyStore } from '../core/party-store';
import { Avatar } from '../ui/avatar';
import { AppUpdates } from '../core/updates';
import { shortTime } from '../core/format';

@Component({
  selector: 'page-settings',
  imports: [FormsModule, RouterLink, Avatar, ...IONIC],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar><ion-title>Perfil</ion-title></ion-toolbar></ion-header>
    <ion-content [scrollEvents]="true">
      <div class="wh-page">
        <div class="flex items-center gap-4">
          <wh-avatar class="ml-1.5" [name]="auth.user()?.displayName ?? ''" [party]="myParty()" [size]="64" />
          <div class="min-w-0">
            <div class="wh-h2 truncate">{{ auth.user()?.displayName }}</div>
            <div class="wh-muted truncate text-sm">{{ auth.user()?.email }}</div>
            @if (myParty(); as p) {
              <span class="mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white" [style.background]="color(p)">
                Vota {{ p.shortName }}
              </span>
            }
          </div>
        </div>

        <!-- Votante orgulloso -->
        <section class="wh-card wh-card-pad flex flex-col gap-4">
          <div>
            <div class="wh-eyebrow">Votante orgulloso</div>
            <h2 class="wh-h2 m-0 mt-1">¿A quién vas a votar?</h2>
            <p class="wh-ink2 m-0 mt-1.5 text-sm leading-relaxed">
              Tu avatar llevará los colores de tu partido y su banderita. Es opcional: lo verán los miembros de tus ligas y puedes quitarlo cuando quieras.
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            @for (p of eligible(); track p.id) {
              <button type="button" class="wh-chip" [attr.data-party]="p.id" [disabled]="saving()"
                      [style.background]="auth.user()?.votedPartyId === p.id ? color(p) : null"
                      [style.border-color]="auth.user()?.votedPartyId === p.id ? color(p) : null"
                      [style.color]="auth.user()?.votedPartyId === p.id ? '#fff' : null"
                      [style.font-weight]="auth.user()?.votedPartyId === p.id ? 600 : null"
                      (click)="vote(p.id)">
                @if (auth.user()?.votedPartyId === p.id) { <ion-icon name="checkmark" /> }
                @else { <span class="wh-dot h-2 w-2" [style.background]="color(p)"></span> }
                {{ p.shortName }}
              </button>
            }
          </div>
          @if (auth.user()?.votedPartyId) {
            <ion-button fill="clear" size="small" color="medium" class="self-start" [disabled]="saving()" (click)="vote(null)">Prefiero no mostrarlo</ion-button>
          }
        </section>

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
            <div class="wh-row wh-row-link py-4" routerLink="/ajustes/admin">
              <ion-icon name="shield-checkmark-outline" class="text-xl wh-ink2" />
              <div class="flex-1">
                <div class="text-[15px] font-semibold">Panel de administración</div>
                <div class="wh-muted text-[13px]">Ligas, usuarios, estadísticas y resultados</div>
              </div>
              <ion-icon name="chevron-forward" class="wh-muted" />
            </div>
          }
          @if (contact()) {
            <a class="wh-row wh-row-link py-4 text-inherit no-underline" [href]="'mailto:' + contact() + '?subject=WhatsHub'" data-contact>
              <ion-icon name="mail-outline" class="text-xl wh-ink2" />
              <div class="min-w-0 flex-1">
                <div class="text-[15px] font-semibold">Contacto</div>
                <div class="wh-muted truncate text-[13px]">Dudas, ideas o problemas · {{ contact() }}</div>
              </div>
              <ion-icon name="chevron-forward" class="wh-muted" />
            </a>
          }
          <div class="wh-row wh-row-link py-4" (click)="auth.logout()">
            <ion-icon name="log-out-outline" class="text-xl wh-ink2" />
            <div class="flex-1 text-[15px] font-semibold">Cerrar sesión</div>
          </div>
        </div>

        <div class="wh-muted flex flex-col items-center gap-1 text-center text-xs" data-version>
          <span>WhatsHub · versión <span class="wh-code">{{ updates.client.short }}</span> · {{ short(updates.client.builtAt) }}</span>
          @if (updates.outdated()) {
            <button type="button" class="bg-transparent text-xs font-semibold text-[color:var(--wh-accent)]" (click)="updates.reload()">
              Hay una versión nueva · Recargar
            </button>
          }
        </div>
      </div>
    </ion-content>
  `,
})
export class SettingsPage {
  auth = inject(Auth);
  updates = inject(AppUpdates);
  short = shortTime;
  parties = inject(PartyStore);
  color = partyColor;
  private api = inject(Api);
  private toasts = inject(ToastController);
  name = this.auth.user()?.displayName ?? '';
  error = signal('');
  saving = signal(false);

  eligible = computed(() => this.parties.list().filter((p: Party) => !p.isOther));
  myParty = computed(() => this.parties.byId(this.auth.user()?.votedPartyId));

  contact = signal<string | null>(null);
  ionViewWillEnter() {
    void this.parties.load().catch(() => this.error.set('No se pudieron cargar los partidos'));
    void this.api.get<Config>('/config').then((c) => this.contact.set(c.contactEmail ?? null), () => {});
  }

  async vote(id: string | null) {
    if (id === this.auth.user()?.votedPartyId) return;
    this.saving.set(true);
    try {
      const r = await this.api.patch<{ user: User }>('/me', { votedPartyId: id });
      this.auth.user.set(r.user);
      const p = this.parties.byId(id);
      (await this.toasts.create({ message: p ? `Votante orgulloso de ${p.shortName}` : 'Ya no se muestra tu partido', duration: 1600, position: 'top', icon: 'checkmark-circle' })).present();
    } catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
    finally { this.saving.set(false); }
  }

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
