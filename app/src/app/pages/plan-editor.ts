import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAJORITY } from '../core/constants';
import { IONIC } from '../core/ionic';
import { Party, Plan } from '../core/models';
import { blockSeats, partyColor } from '../core/parties';

@Component({
  selector: 'plan-editor',
  imports: [FormsModule, ...IONIC],
  template: `
    <div class="wh-card overflow-hidden">
      <div class="flex items-center gap-3 px-5 pt-4 pb-3">
        <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold"
              [style.background]="which() === 'A' ? 'var(--wh-ink)' : 'var(--wh-sunken)'"
              [style.color]="which() === 'A' ? '#fff' : 'var(--wh-ink-2)'">{{ which() }}</span>
        <div class="flex-1">
          <div class="text-[15px] font-semibold">Plan {{ which() }}</div>
          <div class="wh-muted text-[12px]">{{ which() === 'A' ? 'Tu apuesta principal · 100 % de los puntos' : 'Alternativa · 50 % de los puntos' }}</div>
        </div>
      </div>

      <div class="flex flex-col gap-4 px-5 pb-5">
        <ion-segment [value]="plan().kind" [disabled]="disabled()" (ionChange)="setKind($any($event).detail.value)">
          <ion-segment-button value="government"><ion-label>Gobierno</ion-label></ion-segment-button>
          <ion-segment-button value="repeat"><ion-label>Repetición</ion-label></ion-segment-button>
        </ion-segment>

        @if (gov(); as g) {
          <div class="flex flex-col gap-2">
            <span class="wh-stat-label">Candidato a la investidura</span>
            <div class="flex flex-wrap gap-2">
              @for (p of eligible(); track p.id) {
                <button type="button" data-cand class="wh-chip" [class.wh-chip-on]="g.candidate === p.id" [disabled]="disabled()" (click)="setCandidate(p.id)">
                  <span class="wh-dot h-2 w-2" [style.background]="color(p)"></span>{{ p.shortName }}
                </button>
              }
            </div>
          </div>

          @if (g.candidate) {
            <div class="flex flex-col gap-2">
              <span class="wh-stat-label">Apoyos</span>
              <div class="flex flex-wrap gap-2">
                @for (p of eligible(); track p.id) {
                  @if (p.id !== g.candidate) {
                    <button type="button" data-sup class="wh-chip" [class.wh-chip-on]="isSupport(p.id)" [disabled]="disabled()" (click)="toggle(p.id)">
                      <span class="wh-dot h-2 w-2" [style.background]="color(p)"></span>{{ p.shortName }}
                    </button>
                  }
                }
              </div>
            </div>
            <div class="flex items-center justify-between rounded-xl bg-[color:var(--wh-sunken)] px-4 py-2.5 text-[13px]">
              <span class="wh-ink2">Escaños del bloque según tu reparto</span>
              <span class="wh-num shrink-0 whitespace-nowrap font-semibold" [style.color]="block() >= MAJORITY ? 'var(--wh-ok)' : 'var(--wh-ink)'">
                {{ block() }} <span class="wh-muted font-normal">/ {{ MAJORITY }}</span>
              </span>
            </div>
          }
        } @else {
          <p class="wh-ink2 m-0 text-sm">Nadie logra la investidura y se repiten las elecciones.</p>
        }
      </div>
    </div>
  `,
})
export class PlanEditor {
  readonly MAJORITY = MAJORITY;
  color = partyColor;
  which = input.required<'A' | 'B'>();
  plan = input.required<Plan>();
  parties = input.required<Party[]>();
  seats = input<Record<string, number>>({});
  disabled = input(false);
  planChange = output<Plan>();

  eligible = computed(() => this.parties().filter((p) => !p.isOther));
  gov = computed(() => { const p = this.plan(); return p.kind === 'government' ? p : null; });
  block = computed(() => blockSeats(this.plan(), this.seats()));

  isSupport(id: string) {
    const g = this.gov();
    return !!g && (g.candidate === id || g.supporters.includes(id));
  }
  setKind(kind: 'government' | 'repeat') {
    if (kind === this.plan().kind) return;
    this.planChange.emit(kind === 'repeat' ? { kind } : { kind, candidate: '', supporters: [] });
  }
  setCandidate(candidate: string) {
    const g = this.gov(); if (!g || this.disabled()) return;
    this.planChange.emit({ ...g, candidate, supporters: g.supporters.filter((s) => s !== candidate) });
  }
  toggle(id: string) {
    const g = this.gov(); if (!g || id === g.candidate || this.disabled()) return;
    const supporters = g.supporters.includes(id) ? g.supporters.filter((s) => s !== id) : [...g.supporters, id];
    this.planChange.emit({ ...g, supporters });
  }
}
