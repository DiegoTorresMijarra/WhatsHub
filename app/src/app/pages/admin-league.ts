import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Api, ApiError } from '../core/api';
import { shortTime } from '../core/format';
import { IONIC } from '../core/ionic';
import { Score } from '../core/models';
import { PartyStore } from '../core/party-store';
import { Avatar } from '../ui/avatar';

interface View {
  league: { id: string; name: string; inviteCode: string; createdAt: string; publicPredictions: boolean };
  closed: boolean;
  members: {
    userId: string; email: string; displayName: string; votedPartyId: string | null; isOwner: boolean; joinedAt: string;
    predictionUpdatedAt: string | null; score?: Score;
  }[];
}

@Component({
  selector: 'page-admin-league',
  imports: [Avatar, ...IONIC],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/ajustes/admin" text="" /></ion-buttons>
        <ion-title>{{ v()?.league?.name ?? 'Liga' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content [scrollEvents]="true">
      @if (v(); as d) {
        <div class="wh-page-wide max-w-3xl">
          <div class="wh-card grid grid-cols-3 divide-x divide-[color:var(--wh-line)] py-4 text-center">
            <div><div class="wh-stat-label">Código</div><div class="wh-code mt-2 text-[17px] font-semibold tracking-widest">{{ d.league.inviteCode }}</div></div>
            <div><div class="wh-stat-label">Participantes</div><div class="wh-stat-value mt-1.5">{{ d.members.length }}</div></div>
            <div><div class="wh-stat-label">Con porra</div><div class="wh-stat-value mt-1.5">{{ withPred() }}</div></div>
          </div>
          <div class="wh-muted text-[13px]">Creada el {{ short(d.league.createdAt) }} · porras {{ d.league.publicPredictions ? 'públicas' : 'privadas hasta el cierre' }}. {{ d.closed ? 'Porra cerrada: se muestran las puntuaciones.' : 'Antes del cierre no se muestra el contenido de las porras.' }}</div>
          <div class="wh-card overflow-hidden">
            @for (m of d.members; track m.userId) {
              <div class="wh-row py-3.5">
                <wh-avatar [name]="m.displayName" [party]="parties.byId(m.votedPartyId)" />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <span class="truncate text-[15px] font-semibold">{{ m.displayName }}</span>
                    @if (m.isOwner) { <span class="wh-pill">Creador</span> }
                  </div>
                  <div class="wh-muted truncate text-[12px]">{{ m.email }} · se unió {{ short(m.joinedAt) }}</div>
                </div>
                @if (m.score) {
                  <div class="text-right"><div class="wh-num text-[15px] font-semibold">{{ m.score.total }}</div><div class="wh-muted wh-num text-[11px]">{{ m.score.seats }} + {{ m.score.pact }}</div></div>
                } @else if (m.predictionUpdatedAt) {
                  <div class="text-right"><span class="wh-pill wh-pill-ok">Con porra</span><div class="wh-muted mt-1 text-[11px]">{{ short(m.predictionUpdatedAt) }}</div></div>
                } @else { <span class="wh-pill">Sin porra</span> }
              </div>
            }
          </div>
        </div>
      } @else if (error()) { <div class="wh-page"><div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ error() }}</div></div> }
      @else { <div class="py-16 text-center"><ion-spinner name="dots" /></div> }
    </ion-content>
  `,
})
export class AdminLeaguePage implements OnInit {
  private api = inject(Api);
  private route = inject(ActivatedRoute);
  parties = inject(PartyStore);
  short = shortTime;
  v = signal<View | null>(null);
  error = signal('');
  withPred = () => this.v()?.members.filter((m) => m.predictionUpdatedAt).length ?? 0;

  async ngOnInit() {
    void this.parties.load().catch(() => {});
    try { this.v.set(await this.api.get<View>(`/admin/leagues/${this.route.snapshot.paramMap.get('id')}`)); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }
}
