import { madridTime } from '../core/format';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { TOTAL_SEATS } from '@shared/scoring.config';
import { validatePrediction } from '@shared/validation';
import { Api, ApiError } from '../core/api';
import { IONIC } from '../core/ionic';
import { Config, Party, Plan, Prediction } from '../core/models';
import { PlanEditor } from './plan-editor';

@Component({
  selector: 'page-my-prediction',
  imports: [PlanEditor, ...IONIC],
  template: `
    <ion-header><ion-toolbar><ion-title>Mi porra</ion-title></ion-toolbar></ion-header>
    <ion-content>
      @if (loading()) { <div class="py-8 text-center"><ion-spinner /></div> }
      @else if (loadError()) { <p class="p-4 text-center text-red-600">{{ loadError() }}</p> }
      @else {
        <div class="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur">
          <div class="mx-auto flex max-w-xl items-center justify-between">
            <span class="text-sm">Escaños</span>
            <span class="text-lg font-bold" [class.text-green-700]="total() === TOTAL" [class.text-red-700]="total() !== TOTAL">
              {{ total() }} / {{ TOTAL }}
            </span>
          </div>
        </div>

        <div class="mx-auto flex max-w-xl flex-col gap-4 p-4">
          @if (config()?.closed) {
            <div class="rounded-lg bg-slate-100 p-3 text-sm"><ion-icon name="lock-closed-outline" /> La porra está cerrada. Ya no se puede editar.</div>
          } @else {
            <div class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Editable hasta el cierre: <b>{{ time(config()?.closesAt) }}</b>. Se aplica a todas tus ligas.
            </div>
          }

          <section>
            <h2 class="mb-2 text-lg font-bold">1. Escaños</h2>
            <ion-list lines="full" class="rounded-lg">
              @for (p of parties(); track p.id) {
                <ion-item>
                  <ion-label>
                    <h3>{{ p.shortName }}</h3>
                    <p>{{ subtitle(p) }}</p>
                  </ion-label>
                  <div slot="end" class="flex items-center gap-1">
                    <ion-button fill="clear" size="small" [disabled]="locked()" (click)="step(p.id, -1)"><ion-icon slot="icon-only" name="remove-circle-outline" /></ion-button>
                    <input type="number" inputmode="numeric" min="0" [max]="TOTAL" [disabled]="locked()"
                           class="w-14 rounded border border-slate-300 py-1 text-center text-base"
                           [value]="seats()[p.id] ?? 0" (input)="setSeats(p.id, $any($event.target).value)" />
                    <ion-button fill="clear" size="small" [disabled]="locked()" (click)="step(p.id, 1)"><ion-icon slot="icon-only" name="add-circle-outline" /></ion-button>
                  </div>
                </ion-item>
              }
            </ion-list>
          </section>

          <section class="flex flex-col gap-3">
            <h2 class="text-lg font-bold">2. Pactómetro</h2>
            <plan-editor label="Plan A" [plan]="planA()" [parties]="parties()" [disabled]="locked()" (planChange)="planA.set($event)" />
            <plan-editor label="Plan B" [plan]="planB()" [parties]="parties()" [disabled]="locked()" (planChange)="planB.set($event)" />
          </section>

          @if (errors().length) {
            <ul class="list-disc rounded-lg bg-red-50 p-3 pl-6 text-sm text-red-800">
              @for (e of errors(); track e) { <li>{{ e }}</li> }
            </ul>
          }
          @if (msg()) { <p class="text-center text-sm" [class.text-green-700]="saved()" [class.text-red-700]="!saved()">{{ msg() }}</p> }
        </div>

      }
    </ion-content>
    @if (!loading() && !loadError() && !locked()) {
      <ion-footer>
        <ion-toolbar>
          <div class="mx-auto max-w-xl px-3 py-2">
            <ion-button expand="block" [disabled]="errors().length > 0 || saving()" (click)="save()">
              @if (saving()) { <ion-spinner name="dots" /> } @else { Guardar porra }
            </ion-button>
          </div>
        </ion-toolbar>
      </ion-footer>
    }
  `,
})
export class MyPredictionPage implements OnInit {
  time = madridTime;
  private api = inject(Api);
  TOTAL = TOTAL_SEATS;

  subtitle(p: Party): string {
    const who = p.isOther ? 'Resto de partidos' : (p.candidate ?? (p.name !== p.shortName ? p.name : ''));
    const cis = p.cisPct ? `CIS ${p.cisPct}%` : '';
    return [who, cis].filter(Boolean).join(' · ');
  }

  parties = signal<Party[]>([]);
  config = signal<Config | null>(null);
  seats = signal<Record<string, number>>({});
  planA = signal<Plan>({ kind: 'government', candidate: '', supporters: [] });
  planB = signal<Plan>({ kind: 'repeat' });
  loading = signal(true);
  loadError = signal('');
  saving = signal(false);
  saved = signal(false);
  msg = signal('');

  locked = computed(() => !!this.config()?.closed);
  total = computed(() => this.parties().reduce((s, p) => s + (this.seats()[p.id] ?? 0), 0));
  errors = computed(() => validatePrediction(this.current(), this.parties()));
  private current = (): Prediction => ({ seats: this.seats(), planA: this.planA(), planB: this.planB() });

  async ngOnInit() {
    try {
      const [p, c, pr] = await Promise.all([
        this.api.get<{ parties: Party[] }>('/parties'),
        this.api.get<Config>('/config'),
        this.api.get<{ prediction: Prediction | null }>('/prediction'),
      ]);
      this.parties.set(p.parties);
      this.config.set(c);
      this.seats.set(Object.fromEntries(p.parties.map((x) => [x.id, pr.prediction?.seats[x.id] ?? 0])));
      if (pr.prediction) { this.planA.set(pr.prediction.planA); this.planB.set(pr.prediction.planB); }
    } catch (e) { this.loadError.set(e instanceof ApiError ? e.message : 'Error de red'); }
    finally { this.loading.set(false); }
  }

  setSeats(id: string, raw: string) {
    const n = Math.max(0, Math.min(TOTAL_SEATS, Math.floor(Number(raw) || 0)));
    this.seats.update((s) => ({ ...s, [id]: n }));
    this.msg.set('');
  }
  step(id: string, d: number) { this.setSeats(id, String((this.seats()[id] ?? 0) + d)); }

  async save() {
    this.saving.set(true);
    this.msg.set('');
    try {
      await this.api.put('/prediction', this.current());
      this.saved.set(true);
      this.msg.set('Porra guardada ✔ (vale para todas tus ligas)');
    } catch (e) {
      this.saved.set(false);
      this.msg.set(e instanceof ApiError ? (e.errors[0] ?? e.message) : 'Error de red');
    } finally { this.saving.set(false); }
  }
}
