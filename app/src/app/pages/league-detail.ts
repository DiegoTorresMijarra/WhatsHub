import { madridTime } from '../core/format';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { Api, ApiError } from '../core/api';
import { IONIC } from '../core/ionic';
import { LeagueView } from '../core/models';

@Component({
  selector: 'page-league-detail',
  imports: [RouterLink, ...IONIC],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/ligas" text="" /></ion-buttons>
        <ion-title>{{ view()?.league?.name ?? 'Liga' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (view(); as v) {
        <div class="mx-auto flex max-w-xl flex-col gap-4">
          <ion-card class="m-0">
            <ion-card-content class="flex items-center justify-between gap-2">
              <div>
                <div class="text-xs opacity-70">Código de invitación</div>
                <div class="font-mono text-xl font-bold tracking-widest text-black">{{ v.league.inviteCode }}</div>
              </div>
              <ion-button fill="outline" (click)="share()"><ion-icon slot="icon-only" name="share-outline" /></ion-button>
            </ion-card-content>
          </ion-card>

          @if (!v.closed) {
            <div class="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <ion-icon name="lock-closed-outline" class="mt-0.5" />
              <span>Las porras se revelan al cierre ({{ time(v.closesAt) }}). Hasta entonces solo ves quién ha rellenado la suya.</span>
            </div>
          } @else if (v.resultsLoaded && !v.resultsLoaded.seats) {
            <div class="rounded-lg bg-slate-100 p-3 text-sm">Esperando los resultados oficiales para puntuar.</div>
          } @else if (v.resultsLoaded && !v.resultsLoaded.pact) {
            <div class="rounded-lg bg-slate-100 p-3 text-sm">Los puntos del pactómetro llegarán cuando se conozca el pacto.</div>
          }

          <ion-list lines="full" class="rounded-lg">
            @for (m of v.members; track m.userId) {
              <ion-item [button]="v.closed && m.hasPrediction" [detail]="v.closed && m.hasPrediction"
                        [routerLink]="v.closed && m.hasPrediction ? ['/liga', v.league.id, 'porra', m.userId] : null">
                @if (v.closed && m.position) { <span slot="start" class="w-6 text-center font-bold">{{ m.position }}</span> }
                <ion-label>
                  <h3>{{ m.displayName }}</h3>
                  @if (v.closed && m.hasPrediction) {
                    <p>Escaños {{ m.seats }} · Pacto {{ m.pact }}</p>
                  }
                </ion-label>
                @if (v.closed && m.hasPrediction) { <ion-badge slot="end">{{ m.total }}</ion-badge> }
                @else if (!m.hasPrediction) { <ion-note slot="end">Sin porra</ion-note> }
                @else { <ion-icon slot="end" name="checkmark-circle" color="success" /> }
              </ion-item>
            }
          </ion-list>

          <ion-button fill="clear" color="danger" size="small" (click)="leave()">Salir de la liga</ion-button>
        </div>
      } @else if (error()) { <p class="text-center text-red-600">{{ error() }}</p> }
      @else { <div class="py-8 text-center"><ion-spinner /></div> }
    </ion-content>
  `,
})
export class LeagueDetailPage implements OnInit {
  time = madridTime;
  private api = inject(Api);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private alerts = inject(AlertController);
  view = signal<LeagueView | null>(null);
  error = signal('');
  private id = this.route.snapshot.paramMap.get('id')!;

  async ngOnInit() {
    try { this.view.set(await this.api.get<LeagueView>(`/leagues/${this.id}`)); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }

  async share() {
    const v = this.view()!;
    const url = `${location.origin}/join/${v.league.inviteCode}`;
    const text = `Únete a mi liga "${v.league.name}" en WhatsHub`;
    try {
      if (navigator.share) await navigator.share({ title: 'WhatsHub', text, url });
      else { await navigator.clipboard.writeText(`${text}: ${url}`); (await this.alerts.create({ header: 'Enlace copiado', buttons: ['OK'] })).present(); }
    } catch { /* cancelado */ }
  }

  async leave() {
    const a = await this.alerts.create({
      header: '¿Salir de la liga?', message: 'Tu porra no se borra; solo dejas de aparecer aquí.',
      buttons: ['Cancelar', { text: 'Salir', role: 'confirm' }],
    });
    await a.present();
    if ((await a.onDidDismiss()).role !== 'confirm') return;
    await this.api.del(`/leagues/${this.id}/members/me`);
    await this.router.navigate(['/ligas'], { replaceUrl: true });
  }
}
