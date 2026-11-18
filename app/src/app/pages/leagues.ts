import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { Api, ApiError } from '../core/api';
import { IONIC } from '../core/ionic';
import { LeagueSummary } from '../core/models';

@Component({
  selector: 'page-leagues',
  imports: [RouterLink, ...IONIC],
  template: `
    <ion-header><ion-toolbar><ion-title>Mis ligas</ion-title></ion-toolbar></ion-header>
    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" (ionRefresh)="refresh($event)"><ion-refresher-content /></ion-refresher>

      <div class="mx-auto flex max-w-xl flex-col gap-3">
        <div class="flex gap-2">
          <ion-button class="flex-1" (click)="create()"><ion-icon slot="start" name="add" />Crear liga</ion-button>
          <ion-button class="flex-1" fill="outline" (click)="join()">Unirme con código</ion-button>
        </div>

        @if (loading()) { <div class="py-8 text-center"><ion-spinner /></div> }
        @else if (leagues().length === 0) {
          <p class="py-8 text-center text-sm opacity-60">
            Aún no estás en ninguna liga.<br />Crea una o únete con un código de invitación.
          </p>
        }
        @for (l of leagues(); track l.id) {
          <ion-card class="m-0" [routerLink]="['/liga', l.id]">
            <ion-card-content class="flex items-center justify-between">
              <div>
                <div class="text-base font-semibold text-black">{{ l.name }}</div>
                <div class="text-xs opacity-70">{{ l.memberCount }} {{ l.memberCount === 1 ? 'participante' : 'participantes' }}</div>
              </div>
              @if (l.isOwner) { <ion-badge color="medium">Admin</ion-badge> }
            </ion-card-content>
          </ion-card>
        }
        @if (error()) { <p class="text-center text-sm text-red-600">{{ error() }}</p> }
      </div>
    </ion-content>
  `,
})
export class LeaguesPage implements OnInit {
  private api = inject(Api);
  private alerts = inject(AlertController);
  leagues = signal<LeagueSummary[]>([]);
  loading = signal(true);
  error = signal('');

  ngOnInit() { void this.load(); }

  async load() {
    try { this.leagues.set((await this.api.get<{ leagues: LeagueSummary[] }>('/leagues')).leagues); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
    finally { this.loading.set(false); }
  }
  async refresh(ev: any) { await this.load(); ev.target.complete(); }

  async create() {
    const a = await this.alerts.create({
      header: 'Nueva liga',
      inputs: [{ name: 'name', placeholder: 'Nombre de la liga', attributes: { maxlength: 60 } }],
      buttons: ['Cancelar', { text: 'Crear', role: 'confirm' }],
    });
    await a.present();
    const { role, data } = await a.onDidDismiss();
    if (role !== 'confirm') return;
    await this.call(() => this.api.post('/leagues', { name: data.values.name }));
  }

  async join() {
    const a = await this.alerts.create({
      header: 'Unirme a una liga',
      inputs: [{ name: 'code', placeholder: 'Código de invitación', attributes: { maxlength: 20, autocapitalize: 'characters' } }],
      buttons: ['Cancelar', { text: 'Unirme', role: 'confirm' }],
    });
    await a.present();
    const { role, data } = await a.onDidDismiss();
    if (role !== 'confirm') return;
    await this.call(() => this.api.post('/leagues/join', { code: data.values.code }));
  }

  private async call(fn: () => Promise<unknown>) {
    this.error.set('');
    try { await fn(); await this.load(); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }
}
