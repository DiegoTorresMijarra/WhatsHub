import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MAJORITY } from '../core/constants';
import { Api, ApiError } from '../core/api';
import { Auth } from '../core/auth';
import { countdown, madridTime, shortTime } from '../core/format';
import { PredictionStatus } from '../core/prediction-status';
import { IONIC } from '../core/ionic';
import { Config, LeagueSummary, Party, Plan, Prediction } from '../core/models';
import { blockSeats, describePlan } from '../core/parties';
import { Hemicycle } from '../ui/hemicycle';
import { Avatar } from '../ui/avatar';

@Component({
  selector: 'page-home',
  imports: [RouterLink, Hemicycle, Avatar, ...IONIC],
  template: `
    <ion-content [scrollEvents]="true">
      <ion-refresher slot="fixed" (ionRefresh)="refresh($event)"><ion-refresher-content /></ion-refresher>
      <div class="wh-page pt-[calc(env(safe-area-inset-top)+28px)]">
        <header class="flex items-end justify-between gap-3">
          <div class="min-w-0">
            <div class="wh-eyebrow">Porra 29 N · Generales 2026</div>
            <h1 class="wh-h1 mt-1.5 mb-0 truncate">Hola, {{ firstName() }}</h1>
          </div>
          <a routerLink="/ajustes" class="mb-1" aria-label="Perfil">
            <wh-avatar [name]="auth.user()?.displayName ?? ''" [party]="myParty()" [size]="44" />
          </a>
        </header>

        @if (loading()) { <div class="py-16 text-center"><ion-spinner name="dots" /></div> }
        @else if (error()) { <div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ error() }}</div> }
        @else {
          <!-- Estado del cierre -->
          @if (config(); as c) {
            <div class="wh-card flex items-center gap-4 px-5 py-4">
              <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                   [style.background]="c.closed ? 'var(--wh-sunken)' : 'var(--wh-accent-soft)'"
                   [style.color]="c.closed ? 'var(--wh-ink-2)' : 'var(--wh-accent)'">
                <ion-icon [name]="c.closed ? 'lock-closed-outline' : 'time-outline'" class="text-xl" />
              </div>
              <div class="min-w-0 flex-1">
                @if (c.closed) {
                  <div class="text-[15px] font-semibold">Porra cerrada</div>
                  <div class="wh-muted text-[13px]">Consulta la clasificación en tus ligas.</div>
                } @else {
                  <div class="text-[15px] font-semibold">Cierra en <span class="wh-num">{{ left() }}</span></div>
                  <div class="wh-muted text-[13px]">{{ time(c.closesAt) }}</div>
                }
              </div>
            </div>
          }

          <!-- Resumen de mi porra -->
          @if (prediction(); as p) {
            <section class="wh-card overflow-hidden">
              <div class="flex items-start justify-between gap-3 px-5 pt-5">
                <div>
                  <div class="wh-eyebrow">Tu porra</div>
                  <h2 class="wh-h2 m-0 mt-1">Así queda el Congreso</h2>
                </div>
                <span class="wh-pill wh-pill-ok mt-0.5"><ion-icon name="checkmark" />Guardada</span>
              </div>
              <div class="px-5 pt-4 pb-5">
                <wh-hemicycle [seats]="p.seats" [parties]="parties()" [centerValue]="350" centerLabel="escaños" />
              </div>
              <div class="wh-rule">
                @for (row of plans(); track row.slot) {
                  <div class="wh-row">
                    <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold"
                          [style.background]="row.slot === 'A' ? 'var(--wh-ink)' : 'var(--wh-sunken)'"
                          [style.color]="row.slot === 'A' ? '#fff' : 'var(--wh-ink-2)'">{{ row.slot }}</span>
                    <div class="min-w-0 flex-1">
                      <div class="truncate text-[15px] font-semibold">{{ row.text.title }}</div>
                      <div class="wh-muted truncate text-[13px]">{{ row.text.detail }}</div>
                    </div>
                    @if (row.plan.kind === 'government') {
                      <div class="text-right">
                        <div class="wh-num text-[15px] font-semibold">{{ row.seats }}</div>
                        <div class="text-[11px] font-medium" [style.color]="row.seats >= MAJORITY ? 'var(--wh-ok)' : 'var(--wh-muted)'">
                          {{ row.seats >= MAJORITY ? 'mayoría' : 'sin mayoría' }}
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
              <div class="wh-rule flex items-center justify-between gap-3 bg-[#faf9f6] px-5 py-3">
                <span class="wh-muted text-xs">Actualizada {{ short(updatedAt()) }}</span>
                @if (!config()?.closed) {
                  <ion-button size="small" fill="outline" routerLink="/porra"><ion-icon slot="start" name="create-outline" />Editar</ion-button>
                }
              </div>
            </section>
          } @else {
            <section class="wh-card wh-card-pad flex flex-col items-start gap-3">
              <div class="wh-eyebrow">Tu porra</div>
              <h2 class="wh-h2 m-0">Aún no has hecho tu porra</h2>
              <p class="wh-ink2 m-0 text-[15px] leading-relaxed">Reparte los 350 escaños y elige tu Plan A y Plan B de gobierno. Vale para todas tus ligas.</p>
              @if (!config()?.closed) {
                <ion-button routerLink="/porra" class="mt-1">Hacer mi porra<ion-icon slot="end" name="arrow-forward" /></ion-button>
              }
            </section>
          }

          <!-- Mis ligas -->
          <section class="wh-card overflow-hidden">
            <div class="flex items-center justify-between px-5 pt-5 pb-3">
              <div><div class="wh-eyebrow">Tus ligas</div></div>
              <a routerLink="/ligas" class="text-[13px] font-semibold text-[color:var(--wh-ink)] no-underline">Ver todas</a>
            </div>
            @for (l of leagues().slice(0, 4); track l.id) {
              <div class="wh-row wh-row-link wh-rule" [routerLink]="['/ligas', l.id]">
                <div class="min-w-0 flex-1">
                  <div class="truncate text-[15px] font-semibold">{{ l.name }}</div>
                  <div class="wh-muted text-[13px]">{{ l.memberCount }} {{ l.memberCount === 1 ? 'participante' : 'participantes' }}</div>
                </div>
                <ion-icon name="chevron-forward" class="wh-muted" />
              </div>
            } @empty {
              <div class="wh-rule px-5 py-4 text-sm wh-ink2">
                Todavía no estás en ninguna liga. <a routerLink="/ligas" class="font-semibold text-[color:var(--wh-ink)]">Crea una o únete</a>.
              </div>
            }
          </section>
        }
      </div>
    </ion-content>
  `,
})
export class HomePage {
  private api = inject(Api);
  auth = inject(Auth);
  readonly MAJORITY = MAJORITY;
  time = madridTime;
  short = shortTime;

  loading = signal(true);
  error = signal('');
  config = signal<Config | null>(null);
  parties = signal<Party[]>([]);
  prediction = signal<Prediction | null>(null);
  updatedAt = signal<string | null>(null);
  leagues = signal<LeagueSummary[]>([]);
  now = signal(Date.now());
  private timer?: ReturnType<typeof setInterval>;

  myParty = computed(() => this.parties().find((p) => p.id === this.auth.user()?.votedPartyId) ?? null);
  firstName = computed(() => (this.auth.user()?.displayName ?? '').split(' ')[0]);
  left = computed(() => countdown(this.config()?.closesAt ?? '', this.now()));
  plans = computed(() => {
    const p = this.prediction();
    if (!p) return [];
    return (['A', 'B'] as const).map((slot) => {
      const plan: Plan = slot === 'A' ? p.planA : p.planB;
      return { slot, plan, text: describePlan(plan, this.parties()), seats: blockSeats(plan, p.seats) };
    });
  });

  /** Ionic mantiene vivas las pestañas: recargamos al volver (p. ej. tras guardar la porra). */
  ionViewWillEnter() {
    void this.load();
    this.timer = setInterval(() => this.now.set(Date.now()), 30_000);
  }
  ionViewDidLeave() { clearInterval(this.timer); }

  private status = inject(PredictionStatus);

  async load() {
    try {
      const [c, p, pr, l] = await Promise.all([
        this.api.get<Config>('/config'),
        this.api.get<{ parties: Party[] }>('/parties'),
        this.api.get<{ prediction: Prediction | null; updatedAt: string | null }>('/prediction'),
        this.api.get<{ leagues: LeagueSummary[] }>('/leagues'),
      ]);
      this.config.set(c);
      this.parties.set(p.parties);
      this.prediction.set(pr.prediction);
      this.status.set(!!pr.prediction);
      this.updatedAt.set(pr.updatedAt);
      this.leagues.set(l.leagues);
      this.error.set('');
    } catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
    finally { this.loading.set(false); }
  }
  async refresh(ev: any) { await this.load(); ev.target.complete(); }
}
