import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { Api, ApiError } from '../core/api';
import { IONIC } from '../core/ionic';
import { LeagueSummary } from '../core/models';

@Component({
  selector: 'page-leagues',
  imports: [RouterLink, ...IONIC],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar><ion-title>Ligas</ion-title></ion-toolbar></ion-header>
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refresh($event)"><ion-refresher-content /></ion-refresher>
      <div class="wh-page">
        <p class="wh-ink2 m-0 text-[15px] leading-relaxed">Tu porra puntúa en todas tus ligas. Crea una para tu grupo o únete con un código de invitación.</p>
        <div class="grid grid-cols-2 gap-2">
          <ion-button (click)="create()"><ion-icon slot="start" name="add" />Crear liga</ion-button>
          <ion-button fill="outline" (click)="join()">Unirme con código</ion-button>
        </div>

        @if (error()) { <div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ error() }}</div> }

        @if (loading()) { <div class="py-12 text-center"><ion-spinner name="dots" /></div> }
        @else if (leagues().length === 0) {
          <div class="wh-card wh-card-pad flex flex-col items-center gap-2 py-10 text-center">
            <ion-icon name="trophy-outline" class="text-3xl wh-muted" />
            <div class="text-[15px] font-semibold">Aún no estás en ninguna liga</div>
            <div class="wh-muted text-sm">Crea una o pide el código a quien la haya creado.</div>
          </div>
        } @else {
          <div class="wh-card overflow-hidden">
            @for (l of leagues(); track l.id) {
              <div class="wh-row wh-row-link py-4" [routerLink]="['/liga', l.id]">
                <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color:var(--wh-sunken)] wh-display text-lg">{{ l.name[0]?.toUpperCase() }}</div>
                <div class="min-w-0 flex-1">
                  <div class="truncate text-[15px] font-semibold">{{ l.name }}</div>
                  <div class="wh-muted text-[13px]">{{ l.memberCount }} {{ l.memberCount === 1 ? 'participante' : 'participantes' }}</div>
                </div>
                @if (l.isOwner) { <span class="wh-pill">Creador</span> }
                <ion-icon name="chevron-forward" class="wh-muted" />
              </div>
            }
          </div>
        }
      </div>
    </ion-content>
  `,
})
export class LeaguesPage {
  private api = inject(Api);
  private alerts = inject(AlertController);
  private router = inject(Router);
  leagues = signal<LeagueSummary[]>([]);
  loading = signal(true);
  error = signal('');

  ionViewWillEnter() { void this.load(); }

  async load() {
    try { this.leagues.set((await this.api.get<{ leagues: LeagueSummary[] }>('/leagues')).leagues); this.error.set(''); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
    finally { this.loading.set(false); }
  }
  async refresh(ev: any) { await this.load(); ev.target.complete(); }

  async create() {
    const a = await this.alerts.create({
      header: 'Nueva liga',
      message: 'Ponle un nombre que reconozca tu grupo.',
      inputs: [{ name: 'name', placeholder: 'Nombre de la liga', attributes: { maxlength: 60 } }],
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Crear', role: 'confirm' }],
    });
    await a.present();
    const { role, data } = await a.onDidDismiss();
    if (role !== 'confirm') return;
    await this.call(() => this.api.post<{ league: { id: string } }>('/leagues', { name: data.values.name }));
  }

  async join() {
    const a = await this.alerts.create({
      header: 'Unirme a una liga',
      inputs: [{ name: 'code', placeholder: 'Código de invitación', attributes: { maxlength: 20, autocapitalize: 'characters' } }],
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Unirme', role: 'confirm' }],
    });
    await a.present();
    const { role, data } = await a.onDidDismiss();
    if (role !== 'confirm') return;
    await this.call(() => this.api.post<{ league: { id: string } }>('/leagues/join', { code: data.values.code }));
  }

  private async call(fn: () => Promise<{ league: { id: string } }>) {
    this.error.set('');
    try { const r = await fn(); await this.load(); await this.router.navigate(['/liga', r.league.id]); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }
}
