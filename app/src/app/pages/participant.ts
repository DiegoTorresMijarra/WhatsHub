import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Api, ApiError } from '../core/api';
import { IONIC } from '../core/ionic';
import { Party, Plan, Prediction, Score } from '../core/models';

@Component({
  selector: 'page-participant',
  imports: [...IONIC],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/ligas" text="" /></ion-buttons>
        <ion-title>{{ data()?.user?.displayName ?? 'Porra' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (data(); as d) {
        <div class="mx-auto flex max-w-xl flex-col gap-4">
          <ion-card class="m-0"><ion-card-content class="flex justify-around text-center">
            <div><div class="text-xs opacity-70">Escaños</div><div class="text-xl font-bold text-black">{{ d.score.seats }}</div></div>
            <div><div class="text-xs opacity-70">Pacto</div><div class="text-xl font-bold text-black">{{ d.score.pact }}</div></div>
            <div><div class="text-xs opacity-70">Total</div><div class="text-xl font-bold text-red-700">{{ d.score.total }}</div></div>
          </ion-card-content></ion-card>

          <section>
            <h2 class="mb-2 font-bold">Escaños</h2>
            <ion-list lines="full" class="rounded-lg">
              @for (p of parties(); track p.id) {
                <ion-item><ion-label>{{ p.shortName }}</ion-label><ion-note slot="end" class="text-base font-bold">{{ d.prediction.seats[p.id] ?? 0 }}</ion-note></ion-item>
              }
            </ion-list>
          </section>

          <section>
            <h2 class="mb-2 font-bold">Pactómetro</h2>
            <ion-list lines="full" class="rounded-lg">
              <ion-item><ion-label><p>Plan A</p><h3>{{ describe(d.prediction.planA) }}</h3></ion-label></ion-item>
              <ion-item><ion-label><p>Plan B</p><h3>{{ describe(d.prediction.planB) }}</h3></ion-label></ion-item>
            </ion-list>
          </section>
        </div>
      } @else if (error()) { <p class="text-center text-red-600">{{ error() }}</p> }
      @else { <div class="py-8 text-center"><ion-spinner /></div> }
    </ion-content>
  `,
})
export class ParticipantPage implements OnInit {
  private api = inject(Api);
  private route = inject(ActivatedRoute);
  data = signal<{ user: { displayName: string }; prediction: Prediction; score: Score } | null>(null);
  parties = signal<Party[]>([]);
  error = signal('');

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

  describe(plan: Plan): string {
    if (plan.kind === 'repeat') return 'Repetición electoral';
    const name = (id: string) => this.parties().find((p) => p.id === id)?.shortName ?? id;
    const others = [...new Set(plan.supporters)].filter((s) => s !== plan.candidate).map(name);
    return `${name(plan.candidate)} (investidura)${others.length ? ' + ' + others.join(', ') : ''}`;
  }
}
