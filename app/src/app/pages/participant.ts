import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Api, ApiError } from '../core/api';
import { IONIC } from '../core/ionic';
import { Party, Prediction, Score } from '../core/models';
import { blockSeats, describePlan, partyColor } from '../core/parties';
import { Hemicycle } from '../ui/hemicycle';
import { Avatar } from '../ui/avatar';

@Component({
  selector: 'page-participant',
  imports: [Hemicycle, Avatar, ...IONIC],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/ligas" text="" /></ion-buttons>
        <ion-title>{{ data()?.user?.displayName ?? 'Porra' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content [scrollEvents]="true">
      @if (data(); as d) {
        <div class="wh-page">
          <div class="flex items-center gap-3">
            <wh-avatar [name]="d.user.displayName" [party]="party(d.user.votedPartyId)" [size]="48" />
            <div class="min-w-0">
              <div class="wh-h2 truncate">{{ d.user.displayName }}</div>
              @if (party(d.user.votedPartyId); as vp) { <div class="wh-muted text-[13px]">Votante orgulloso de {{ vp.shortName }}</div> }
            </div>
          </div>
          @if (!d.score) {
            <div class="wh-notice"><ion-icon name="globe-outline" />Porra visible porque la liga es pública. Los puntos llegarán tras el cierre.</div>
          } @else {
          <div class="wh-card grid grid-cols-3 divide-x divide-[color:var(--wh-line)] py-4 text-center">
            <div><div class="wh-stat-label">Escaños</div><div class="wh-stat-value mt-1.5">{{ d.score.seats }}</div></div>
            <div><div class="wh-stat-label">Pacto</div><div class="wh-stat-value mt-1.5">{{ d.score.pact }}</div></div>
            <div><div class="wh-stat-label">Total</div><div class="wh-stat-value mt-1.5" style="color: var(--wh-accent)">{{ d.score.total }}</div></div>
          </div>
          }

          <section class="wh-card wh-card-pad">
            <div class="wh-eyebrow mb-3">Reparto</div>
            <wh-hemicycle [seats]="d.prediction.seats" [parties]="parties()" [centerValue]="350" centerLabel="escaños" [legend]="false" />
            <div class="mt-4">
              @for (p of parties(); track p.id) {
                <div class="flex items-center gap-2.5 border-0 border-t border-solid border-[color:var(--wh-line)] py-2 text-sm first:border-t-0">
                  <span class="wh-dot" [style.background]="color(p)"></span>
                  <span class="flex-1">{{ p.shortName }}</span>
                  <span class="wh-num font-semibold">{{ d.prediction.seats[p.id] ?? 0 }}</span>
                </div>
              }
            </div>
          </section>

          <section class="wh-card overflow-hidden">
            <div class="wh-eyebrow px-5 pt-5 pb-2">Pactómetro</div>
            @for (row of plans(); track row.slot) {
              <div class="wh-row">
                <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold"
                      [style.background]="row.slot === 'A' ? 'var(--wh-ink)' : 'var(--wh-sunken)'"
                      [style.color]="row.slot === 'A' ? '#fff' : 'var(--wh-ink-2)'">{{ row.slot }}</span>
                <div class="min-w-0 flex-1">
                  <div class="text-[15px] font-semibold">{{ row.text.title }}</div>
                  <div class="wh-muted text-[13px]">{{ row.text.detail }}</div>
                </div>
                @if (row.seats) { <span class="wh-num text-sm font-semibold">{{ row.seats }}</span> }
              </div>
            }
          </section>
        </div>
      } @else if (error()) { <div class="wh-page"><div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ error() }}</div></div> }
      @else { <div class="py-16 text-center"><ion-spinner name="dots" /></div> }
    </ion-content>
  `,
})
export class ParticipantPage implements OnInit {
  color = partyColor;
  private api = inject(Api);
  private route = inject(ActivatedRoute);
  data = signal<{ user: { displayName: string; votedPartyId: string | null }; prediction: Prediction; score: Score | null } | null>(null);
  parties = signal<Party[]>([]);
  error = signal('');
  party = (id: string | null) => (id ? this.parties().find((p) => p.id === id) ?? null : null);
  plans = computed(() => {
    const d = this.data();
    if (!d) return [];
    return (['A', 'B'] as const).map((slot) => {
      const plan = slot === 'A' ? d.prediction.planA : d.prediction.planB;
      return { slot, text: describePlan(plan, this.parties()), seats: blockSeats(plan, d.prediction.seats) };
    });
  });

  async ngOnInit() {
    const { id, userId } = this.route.snapshot.params;
    try {
      const [d, p] = await Promise.all([
        this.api.get<any>(`/leagues/${id}/predictions/${userId}`),
        this.api.get<{ parties: Party[] }>('/parties'),
      ]);
      this.data.set(d);
      this.parties.set(p.parties);
    } catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }
}
