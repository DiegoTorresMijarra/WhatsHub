import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular';
import { Api, ApiError } from '../core/api';
import { Auth } from '../core/auth';
import { madridTime } from '../core/format';
import { IONIC } from '../core/ionic';
import { LeagueView } from '../core/models';
import { PartyStore } from '../core/party-store';
import { Avatar } from '../ui/avatar';
import { VoterChart } from '../ui/voter-chart';

@Component({
  selector: 'page-league-detail',
  imports: [Avatar, VoterChart, ...IONIC],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/ligas" text="" /></ion-buttons>
        <ion-title>{{ view()?.league?.name ?? 'Liga' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content [scrollEvents]="true">
      @if (view(); as v) {
        <div class="wh-page">
          <div class="wh-card flex items-center justify-between gap-3 px-5 py-4">
            <div class="min-w-0">
              <div class="wh-stat-label">Código de invitación</div>
              <div class="wh-code wh-num mt-1 text-[22px] font-semibold tracking-[0.18em]" data-invite>{{ v.league.inviteCode }}</div>
            </div>
            <div class="flex gap-1.5">
              <ion-button fill="outline" size="small" (click)="copy()" aria-label="Copiar enlace"><ion-icon slot="icon-only" name="copy-outline" /></ion-button>
              <ion-button size="small" (click)="share()"><ion-icon slot="start" name="share-outline" />Invitar</ion-button>
            </div>
          </div>

          @if (v.league.isOwner && !v.closed) {
            <div class="wh-card flex items-start gap-3 px-5 py-4" data-owner-public>
              <ion-icon [name]="v.league.publicPredictions ? 'globe-outline' : 'lock-closed-outline'" class="mt-0.5 shrink-0 text-lg wh-ink2" />
              <div class="min-w-0 flex-1">
                <div class="text-[15px] font-semibold">Porras públicas</div>
                <div class="wh-muted mt-0.5 text-[12px] leading-snug">
                  @if (v.league.publicPredictions) { Los miembros ven las porras de los demás desde ya. }
                  @else { Las porras están ocultas hasta el cierre. Como creador, puedes hacerlas públicas. }
                </div>
              </div>
              <ion-toggle [checked]="v.league.publicPredictions" [disabled]="savingPublic()" (ionChange)="setPublic($event)" aria-label="Porras públicas" />
            </div>
          }

          @if (!v.closed && v.league.publicPredictions) {
            <div class="wh-notice"><ion-icon name="globe-outline" /><span>Liga con <b>porras públicas</b>: toca un participante para ver su porra. La clasificación llega al cierre ({{ time(v.closesAt) }}).</span></div>
          } @else if (!v.closed) {
            <div class="wh-notice"><ion-icon name="lock-closed-outline" /><span>Las porras se revelan al cierre ({{ time(v.closesAt) }}). Hasta entonces solo ves quién ha rellenado la suya.</span></div>
          } @else if (v.resultsLoaded && !v.resultsLoaded.seats) {
            <div class="wh-notice"><ion-icon name="time-outline" />Esperando los resultados oficiales para puntuar.</div>
          } @else if (v.resultsLoaded && !v.resultsLoaded.pact) {
            <div class="wh-notice"><ion-icon name="time-outline" />Los puntos del pactómetro llegarán cuando se conozca el pacto.</div>
          }

          <section class="flex flex-col gap-3">
            <div class="flex items-baseline justify-between">
              <h2 class="wh-h2 m-0">{{ v.closed ? 'Clasificación' : 'Participantes' }}</h2>
              <span class="wh-muted text-[13px]">{{ done() }} de {{ v.members.length }} con porra</span>
            </div>
            <div class="wh-card overflow-hidden">
              @for (m of v.members; track m.userId) {
                <div class="wh-row" [class.wh-row-link]="canView(m.hasPrediction)" (click)="open(m.userId, canView(m.hasPrediction))"
                     [style.background]="m.userId === me() ? '#fbfaf6' : null">
                  @if (v.closed && m.position) {
                    <span class="wh-display wh-num w-7 shrink-0 text-center text-lg"
                          [style.color]="m.position === 1 ? 'var(--wh-accent)' : 'var(--wh-ink-2)'">{{ m.position }}</span>
                  }
                  <wh-avatar [name]="m.displayName" [party]="parties.byId(m.votedPartyId)" />
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-[15px] font-semibold">{{ m.displayName }}@if (m.userId === me()) { <span class="wh-muted font-normal"> · tú</span> }</div>
                    @if (v.closed && m.hasPrediction) {
                      <div class="wh-muted wh-num text-[12px]">{{ m.seats }} escaños + {{ m.pact }} pacto</div>
                    }
                  </div>
                  @if (v.closed && m.hasPrediction) {
                    <span class="wh-num text-[17px] font-semibold">{{ m.total }}</span>
                    <ion-icon name="chevron-forward" class="wh-muted" />
                  } @else if (!m.hasPrediction) {
                    <span class="wh-pill">Sin porra</span>
                  } @else if (v.league.publicPredictions) {
                    <span class="wh-pill wh-pill-ok"><ion-icon name="eye-outline" />Ver porra</span>
                    <ion-icon name="chevron-forward" class="wh-muted" />
                  } @else {
                    <span class="wh-pill wh-pill-ok"><ion-icon name="checkmark" />Lista</span>
                  }
                </div>
              }
            </div>
          </section>

          <wh-voter-chart [votes]="votes()" [parties]="parties.list()" />

          <ion-button fill="clear" color="danger" size="small" class="self-center" (click)="leave()">Salir de la liga</ion-button>
        </div>
      } @else if (error()) { <div class="wh-page"><div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ error() }}</div></div> }
      @else { <div class="py-16 text-center"><ion-spinner name="dots" /></div> }
    </ion-content>
  `,
})
export class LeagueDetailPage implements OnInit {
  time = madridTime;
  parties = inject(PartyStore);
  private api = inject(Api);
  private auth = inject(Auth);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private alerts = inject(AlertController);
  private toasts = inject(ToastController);
  view = signal<LeagueView | null>(null);
  savingPublic = signal(false);
  error = signal('');
  private id = this.route.snapshot.paramMap.get('id')!;
  me = () => this.auth.user()?.id;
  votes = () => this.view()?.members.map((m) => m.votedPartyId) ?? [];
  done = () => this.view()?.members.filter((m) => m.hasPrediction).length ?? 0;

  async ngOnInit() {
    void this.parties.load().catch(() => {});
    try { this.view.set(await this.api.get<LeagueView>(`/leagues/${this.id}`)); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }

  canView(has: boolean) { const v = this.view(); return !!v && has && (v.closed || v.league.publicPredictions); }

  /** Solo el creador: confirma y cambia la visibilidad de las porras de toda la liga. */
  async setPublic(ev: Event) {
    const toggle = ev.target as HTMLIonToggleElement;
    const next = toggle.checked;
    const v = this.view()!;
    const a = await this.alerts.create({
      header: next ? '¿Hacer públicas las porras?' : '¿Ocultar las porras?',
      message: next
        ? `Todos los miembros de «${v.league.name}» podrán ver la porra de los demás desde ahora, no solo tras el cierre. Se mostrará un aviso en la liga.`
        : 'Las porras de la liga volverán a estar ocultas hasta el cierre.',
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: next ? 'Hacer públicas' : 'Ocultar', role: 'confirm' }],
    });
    await a.present();
    if ((await a.onDidDismiss()).role !== 'confirm') { toggle.checked = !next; return; }
    this.savingPublic.set(true);
    try {
      await this.api.patch(`/leagues/${this.id}`, { publicPredictions: next });
      this.view.set(await this.api.get<LeagueView>(`/leagues/${this.id}`));
      (await this.toasts.create({ message: next ? 'Porras públicas activadas' : 'Porras ocultas hasta el cierre', duration: 1800, position: 'top', icon: 'checkmark-circle' })).present();
    } catch (e) {
      toggle.checked = !next;
      this.error.set(e instanceof ApiError ? e.message : 'Error de red');
    } finally { this.savingPublic.set(false); }
  }

  open(userId: string, can: boolean) { if (can) void this.router.navigate(['/ligas', this.id, 'porra', userId]); }

  private link() {
    const v = this.view()!;
    return { url: `${location.origin}/join/${v.league.inviteCode}`, text: `Únete a mi liga «${v.league.name}» en WhatsHub` };
  }
  async copy() {
    const { url, text } = this.link();
    try { await navigator.clipboard.writeText(`${text}: ${url}`); } catch { return; }
    (await this.toasts.create({ message: 'Enlace de invitación copiado', duration: 1800, position: 'top', icon: 'checkmark-circle' })).present();
  }
  async share() {
    const { url, text } = this.link();
    if (!navigator.share) return this.copy();
    try { await navigator.share({ title: 'WhatsHub', text, url }); } catch { /* cancelado */ }
  }

  async leave() {
    const a = await this.alerts.create({
      header: '¿Salir de la liga?', message: 'Tu porra no se borra; solo dejas de aparecer aquí.',
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Salir', role: 'confirm', cssClass: 'alert-danger' }],
    });
    await a.present();
    if ((await a.onDidDismiss()).role !== 'confirm') return;
    await this.api.del(`/leagues/${this.id}/members/me`);
    await this.router.navigate(['/ligas'], { replaceUrl: true });
  }
}
