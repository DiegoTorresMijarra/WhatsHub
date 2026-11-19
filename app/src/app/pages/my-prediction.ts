import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, IonContent, ToastController } from '@ionic/angular';
import { TOTAL_SEATS } from '@shared/scoring.config';
import { validatePrediction } from '@shared/validation';
import { Api, ApiError } from '../core/api';
import { madridTime } from '../core/format';
import { IONIC } from '../core/ionic';
import { Config, Party, Plan, Prediction } from '../core/models';
import { partyColor } from '../core/parties';
import { PredictionStatus } from '../core/prediction-status';
import { SeatTemplate, TEMPLATES } from '../core/templates';
import { Hemicycle } from '../ui/hemicycle';
import { SeatBar } from '../ui/seat-bar';
import { PlanEditor } from './plan-editor';

@Component({
  selector: 'page-my-prediction',
  imports: [PlanEditor, SeatBar, Hemicycle, ...IONIC],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>Mi porra</ion-title>
      </ion-toolbar>
      @if (!loading() && !loadError()) {
        <div class="border-b border-[color:var(--wh-line)] bg-[color:var(--wh-paper)] px-4 pb-3">
          <div class="mx-auto max-w-xl">
            <!-- Pasos -->
            <div class="mb-3 grid grid-cols-2 gap-2" role="tablist" aria-label="Pasos de la porra">
              @for (s of steps; track s.n) {
                <button type="button" role="tab" [attr.aria-selected]="stepN() === s.n" [attr.data-step]="s.n"
                        class="flex items-center gap-2 rounded-xl border-0 bg-transparent px-0 py-0 text-left disabled:opacity-40"
                        [disabled]="s.n === 2 && !seatsOk()" (click)="go(s.n)">
                  <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold"
                        [style.background]="stepN() === s.n ? 'var(--wh-ink)' : (s.n === 1 && seatsOk() ? 'var(--wh-ok-soft)' : 'var(--wh-sunken)')"
                        [style.color]="stepN() === s.n ? '#fff' : (s.n === 1 && seatsOk() ? 'var(--wh-ok)' : 'var(--wh-muted)')">
                    @if (s.n === 1 && seatsOk() && stepN() !== 1) { <ion-icon name="checkmark" /> } @else { {{ s.n }} }
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block text-[13px] font-semibold" [style.color]="stepN() === s.n ? 'var(--wh-ink)' : 'var(--wh-muted)'">{{ s.label }}</span>
                    <span class="mt-1 block h-[3px] rounded-full" [style.background]="stepN() >= s.n ? 'var(--wh-ink)' : 'var(--wh-line)'"></span>
                  </span>
                </button>
              }
            </div>
            @if (stepN() === 1) {
            <div class="mb-2 flex items-baseline justify-between">
              <span class="wh-muted text-[13px] font-medium">
                @if (diff() === 0) { Reparto completo }
                @else if (diff() > 0) { Faltan <b class="wh-num text-[color:var(--wh-ink)]">{{ diff() }}</b> escaños }
                @else { Sobran <b class="wh-num text-[color:var(--wh-bad)]">{{ -diff() }}</b> escaños }
              </span>
              <span class="wh-num text-[15px] font-semibold" [style.color]="diff() === 0 ? 'var(--wh-ok)' : diff() < 0 ? 'var(--wh-bad)' : 'var(--wh-ink)'">
                {{ total() }}<span class="wh-muted font-normal"> / {{ TOTAL }}</span>
              </span>
            </div>
            <wh-seat-bar [seats]="seats()" [parties]="parties()" />
            }
          </div>
        </div>
      }
    </ion-header>
    <ion-content [scrollEvents]="true">
      @if (loading()) { <div class="py-16 text-center"><ion-spinner name="dots" /></div> }
      @else if (loadError()) { <div class="wh-page"><div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ loadError() }}</div></div> }
      @else {
        <div class="wh-page">
          @if (locked()) {
            <div class="wh-notice"><ion-icon name="lock-closed-outline" />La porra está cerrada. Ya no se puede editar.</div>
          } @else {
            <div class="wh-notice"><ion-icon name="information-circle-outline" /><span>Editable hasta el <b>{{ time(config()?.closesAt) }}</b>. Vale para todas tus ligas.</span></div>
          }

          @if (stepN() === 1) {
          <section class="flex flex-col gap-3">
            <div>
              <div class="wh-eyebrow">Paso 1 de 2</div>
              <h2 class="wh-h2 m-0 mt-1">Reparto de escaños</h2>
              <p class="wh-ink2 m-0 mt-1 text-sm leading-relaxed">Reparte los 350 escaños del Congreso. Parte de una plantilla y ajústala.</p>
            </div>

            @if (!locked()) {
              <div class="flex flex-wrap gap-2" data-templates>
                @for (t of templates; track t.id) {
                  <button type="button" class="wh-chip" [attr.data-template]="t.id" (click)="applyTemplate(t)" [title]="t.hint">
                    <ion-icon name="copy-outline" />{{ t.label }}
                  </button>
                }
                @if (total() > 0) {
                  <button type="button" class="wh-chip" data-template="clear" (click)="clear()"><ion-icon name="refresh-outline" />Vaciar</button>
                }
              </div>
            }

            <div class="wh-card wh-card-pad flex flex-col gap-2">
              <wh-hemicycle [seats]="seats()" [parties]="parties()" [editable]="!locked()" [legend]="false"
                            [centerValue]="total()" centerLabel="de 350" [poolAfter]="lastTouched()" (seatsChange)="setAll($event)" />
              <p class="wh-muted m-0 text-center text-[12px] leading-snug">
                @if (locked()) { }
                @else if (total() === 0) { Elige una plantilla, o pulsa <b>+</b> en un partido y arrastra su borde sobre los escaños grises. }
                @else if (diff() > 0) { Arrastra el borde de un partido sobre los escaños grises para dárselos, o entre dos partidos para pasarlos de uno a otro. }
                @else { Arrastra sobre el hemiciclo para mover la frontera entre dos partidos vecinos. Afina abajo con − y +. }
              </p>
            </div>

            <div class="wh-card overflow-hidden">
              @for (p of parties(); track p.id) {
                <div class="wh-row py-3">
                  <span class="wh-dot" [style.background]="color(p)"></span>
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-[15px] font-semibold">{{ p.shortName }}</div>
                    <div class="wh-muted truncate text-[12px]">{{ subtitle(p) }}</div>
                  </div>
                  <div class="flex items-center rounded-xl border border-[color:var(--wh-line-strong)] bg-white">
                    <button type="button" class="flex h-9 w-9 items-center justify-center bg-transparent text-[color:var(--wh-ink-2)] disabled:opacity-30"
                            [disabled]="locked() || !(seats()[p.id] ?? 0)" (click)="step(p.id, -1)" [attr.aria-label]="'Quitar escaño a ' + p.shortName">
                      <ion-icon name="remove-outline" />
                    </button>
                    <input type="number" inputmode="numeric" min="0" [max]="TOTAL" [disabled]="locked()"
                           class="wh-num h-9 w-12 border-x border-y-0 border-solid border-[color:var(--wh-line)] bg-transparent text-center text-[15px] font-semibold text-[color:var(--wh-ink)] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                           [value]="seats()[p.id] ?? 0" (input)="setSeats(p.id, $any($event.target).value)" (focus)="$any($event.target).select()"
                           [attr.aria-label]="'Escaños de ' + p.shortName" />
                    <button type="button" class="flex h-9 w-9 items-center justify-center bg-transparent text-[color:var(--wh-ink-2)] disabled:opacity-30"
                            [disabled]="locked()" (click)="step(p.id, 1)" [attr.aria-label]="'Añadir escaño a ' + p.shortName">
                      <ion-icon name="add-outline" />
                    </button>
                  </div>
                </div>
              }
            </div>
          </section>

          } @else {
          <section class="flex flex-col gap-3">
            <div>
              <div class="wh-eyebrow">Paso 2 de 2</div>
              <h2 class="wh-h2 m-0 mt-1">Pactómetro</h2>
              <p class="wh-ink2 m-0 mt-1 text-sm leading-relaxed">¿Quién gobernará? El Plan A puntúa entero y el Plan B la mitad. Deben ser alternativas distintas: ningún bloque puede contener al otro.</p>
            </div>
            <plan-editor which="A" [plan]="planA()" [parties]="parties()" [seats]="seats()" [disabled]="locked()" (planChange)="planA.set($event)" />
            <plan-editor which="B" [plan]="planB()" [parties]="parties()" [seats]="seats()" [disabled]="locked()" (planChange)="planB.set($event)" />
          </section>
          }

          @if (stepN() === 2 && errors().length && touched()) {
            <div class="wh-notice wh-notice-warn">
              <ion-icon name="alert-circle-outline" />
              <ul class="m-0 list-none p-0">@for (e of errors(); track e) { <li>{{ e }}</li> }</ul>
            </div>
          }
          @if (msg()) { <div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ msg() }}</div> }
        </div>
      }
    </ion-content>
    @if (!loading() && !loadError() && !locked()) {
      <ion-footer class="ion-no-border">
        <div class="border-t border-[color:var(--wh-line)] bg-[color:var(--wh-paper)] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)]">
          <div class="mx-auto flex max-w-xl items-center gap-3">
            @if (stepN() === 1) {
              <div class="min-w-0 flex-1 text-[13px] leading-tight">
                @if (seatsOk()) { <span style="color: var(--wh-ok)" class="font-medium">Reparto completo</span> }
                @else if (diff() > 0) { <span class="wh-muted">Faltan {{ diff() }} escaños por repartir</span> }
                @else { <span class="wh-muted">Sobran {{ -diff() }} escaños</span> }
              </div>
              <ion-button data-next [disabled]="!seatsOk()" (click)="go(2)">Siguiente<ion-icon slot="end" name="arrow-forward" /></ion-button>
            } @else {
              <div class="flex w-full flex-col gap-2">
                <div class="text-[13px] leading-tight">
                  @if (errors().length) { <span class="wh-muted">{{ errors()[0] }}</span> }
                  @else { <span style="color: var(--wh-ok)" class="font-medium">Lista para guardar</span> }
                </div>
                <div class="flex items-center gap-3">
                  <ion-button fill="outline" data-back (click)="go(1)"><ion-icon slot="start" name="chevron-back" />Escaños</ion-button>
                  <ion-button class="flex-1" [disabled]="errors().length > 0 || saving()" (click)="save()">
                    @if (saving()) { <ion-spinner name="dots" /> } @else { Guardar porra }
                  </ion-button>
                </div>
              </div>
            }
          </div>
        </div>
      </ion-footer>
    }
  `,
})
export class MyPredictionPage {
  time = madridTime;
  color = partyColor;
  private api = inject(Api);
  private router = inject(Router);
  private toasts = inject(ToastController);
  private alerts = inject(AlertController);
  private status = inject(PredictionStatus);
  private content = viewChild(IonContent);
  TOTAL = TOTAL_SEATS;
  templates = TEMPLATES;
  steps = [{ n: 1 as const, label: 'Escaños' }, { n: 2 as const, label: 'Pactómetro' }];
  stepN = signal<1 | 2>(1);

  subtitle(p: Party): string {
    const who = p.isOther ? 'Resto de partidos' : (p.candidate ?? (p.name !== p.shortName ? p.name : ''));
    const cis = p.cisPct ? `CIS ${p.cisPct.toLocaleString('es-ES')} %` : '';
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
  msg = signal('');

  locked = computed(() => !!this.config()?.closed);
  total = computed(() => this.parties().reduce((s, p) => s + (this.seats()[p.id] ?? 0), 0));
  diff = computed(() => TOTAL_SEATS - this.total());
  seatsOk = computed(() => this.diff() === 0);
  errors = computed(() => validatePrediction(this.current(), this.parties()));
  /** Solo mostramos la lista de errores si ya se ha empezado a rellenar. */
  touched = computed(() => this.total() > 0);
  private current = (): Prediction => ({ seats: this.seats(), planA: this.planA(), planB: this.planB() });

  ionViewWillEnter() { this.stepN.set(1); void this.load(); }

  async load() {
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
      this.loadError.set('');
    } catch (e) { this.loadError.set(e instanceof ApiError ? e.message : 'Error de red'); }
    finally { this.loading.set(false); }
  }

  /** Último partido tocado con − / + / teclado: los escaños libres se pintan a su lado para poder arrastrarlos. */
  lastTouched = signal<string | null>(null);

  setSeats(id: string, raw: string) {
    this.lastTouched.set(id);
    const n = Math.max(0, Math.min(TOTAL_SEATS, Math.floor(Number(raw) || 0)));
    this.seats.update((s) => ({ ...s, [id]: n }));
    this.msg.set('');
  }
  step(id: string, d: number) { this.setSeats(id, String((this.seats()[id] ?? 0) + d)); }
  setAll(seats: Record<string, number>) { this.seats.set(seats); this.msg.set(''); }

  go(n: 1 | 2) {
    if (n === 2 && !this.seatsOk()) return;
    this.stepN.set(n);
    void this.content()?.scrollToTop(250);
  }

  async applyTemplate(t: SeatTemplate) {
    const apply = () => this.setAll(t.seats(this.parties()));
    if (this.total() === 0) return apply();
    const a = await this.alerts.create({
      header: t.label, message: 'Se sustituirá tu reparto actual por esta plantilla.',
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Usar plantilla', handler: apply }],
    });
    await a.present();
  }
  clear() { this.lastTouched.set(null); this.setAll(Object.fromEntries(this.parties().map((p) => [p.id, 0]))); }

  async save() {
    this.saving.set(true);
    this.msg.set('');
    try {
      await this.api.put('/prediction', this.current());
      this.status.set(true);
      (await this.toasts.create({ message: 'Porra guardada · vale para todas tus ligas', duration: 2200, position: 'top', icon: 'checkmark-circle' })).present();
      await this.router.navigate(['/inicio']);
    } catch (e) {
      this.msg.set(e instanceof ApiError ? (e.errors[0] ?? e.message) : 'Error de red');
    } finally { this.saving.set(false); }
  }
}
