import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { Api, ApiError } from '../core/api';
import { IONIC } from '../core/ionic';
import { LeagueSummary } from '../core/models';

@Component({
  selector: 'page-leagues',
  imports: [FormsModule, RouterLink, ...IONIC],
  template: `
    <ion-header class="ion-no-border"><ion-toolbar><ion-title>Ligas</ion-title></ion-toolbar></ion-header>
    <ion-content [scrollEvents]="true">
      <ion-refresher slot="fixed" (ionRefresh)="refresh($event)"><ion-refresher-content /></ion-refresher>
      <div class="wh-page">
        <p class="wh-ink2 m-0 text-[15px] leading-relaxed">Tu porra puntúa en todas tus ligas. Crea una para tu grupo o únete con un código de invitación.</p>
        <div class="grid grid-cols-2 gap-2">
          <ion-button (click)="creating.set(!creating())" [fill]="creating() ? 'outline' : 'solid'"><ion-icon slot="start" name="add" />Crear liga</ion-button>
          <ion-button fill="outline" (click)="join()" aria-label="Unirme con código">Unirme<ion-icon slot="end" name="arrow-forward" /></ion-button>
        </div>

        @if (creating()) {
          <form class="wh-card wh-card-pad flex flex-col gap-4" (ngSubmit)="create()">
            <div>
              <div class="wh-eyebrow">Nueva liga</div>
              <h2 class="wh-h2 m-0 mt-1">Crea tu liga</h2>
            </div>
            <label class="flex flex-col gap-1.5">
              <span class="text-[13px] font-medium wh-ink2">Nombre</span>
              <input class="wh-input-plain" name="leagueName" maxlength="60" placeholder="Ej. Amigos del 29N" [(ngModel)]="newName" autofocus />
            </label>
            <div class="flex items-start gap-3 rounded-xl bg-[color:var(--wh-sunken)] px-4 py-3">
              <ion-icon [name]="newPublic ? 'globe-outline' : 'lock-closed-outline'" class="mt-0.5 shrink-0 text-lg wh-ink2" />
              <div class="min-w-0 flex-1">
                <div class="text-[14px] font-semibold">Porras públicas</div>
                <div class="wh-muted mt-0.5 text-[12px] leading-snug">
                  @if (newPublic) { Todos los miembros verán las porras de los demás desde ya, no solo tras el cierre. }
                  @else { Las porras se mantienen ocultas hasta el cierre (20:00 del 29N). }
                </div>
              </div>
              <ion-toggle name="leaguePublic" [(ngModel)]="newPublic" aria-label="Porras públicas" />
            </div>
            <div class="wh-muted -mt-1 text-[12px]">Como creador podrás cambiarlo después desde la página de la liga.</div>
            <div class="flex justify-end gap-2">
              <ion-button fill="clear" color="medium" (click)="creating.set(false)">Cancelar</ion-button>
              <ion-button type="submit" [disabled]="newName.trim().length < 2 || busy()">Crear liga</ion-button>
            </div>
          </form>
        }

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
              <div class="wh-row wh-row-link py-4" [routerLink]="['/ligas', l.id]">
                <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color:var(--wh-sunken)] wh-display text-lg">{{ l.name[0]?.toUpperCase() }}</div>
                <div class="min-w-0 flex-1">
                  <div class="truncate text-[15px] font-semibold">{{ l.name }}</div>
                  <div class="wh-muted text-[13px]">{{ l.memberCount }} {{ l.memberCount === 1 ? 'participante' : 'participantes' }}</div>
                </div>
                @if (l.publicPredictions) { <span class="wh-pill"><ion-icon name="globe-outline" />Pública</span> }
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
  creating = signal(false);
  busy = signal(false);
  newName = '';
  newPublic = false;

  ionViewWillEnter() { void this.load(); }

  async load() {
    try { this.leagues.set((await this.api.get<{ leagues: LeagueSummary[] }>('/leagues')).leagues); this.error.set(''); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
    finally { this.loading.set(false); }
  }
  async refresh(ev: any) { await this.load(); ev.target.complete(); }

  async create() {
    this.busy.set(true);
    await this.call(() => this.api.post<{ league: { id: string } }>('/leagues', { name: this.newName.trim(), publicPredictions: this.newPublic }));
    this.busy.set(false);
    if (!this.error()) { this.creating.set(false); this.newName = ''; this.newPublic = false; }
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
    const code = String(data.values.code ?? '').trim().toUpperCase();
    // Misma confirmación que el enlace de invitación (y el aviso si la liga es pública).
    if (code) await this.router.navigate(['/join', code]);
  }

  private async call(fn: () => Promise<{ league: { id: string } }>) {
    this.error.set('');
    try { const r = await fn(); await this.load(); await this.router.navigate(['/ligas', r.league.id]); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }
}
