import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IONIC } from '../core/ionic';
import { Party, Plan } from '../core/models';

@Component({
  selector: 'plan-editor',
  imports: [FormsModule, ...IONIC],
  template: `
    <ion-card class="m-0">
      <ion-card-content class="flex flex-col gap-3">
        <div class="flex items-center justify-between">
          <span class="text-lg font-bold text-black">{{ label() }}</span>
          <span class="text-xs opacity-60">{{ label() === 'Plan A' ? 'Puntúa 100 %' : 'Puntúa 50 %' }}</span>
        </div>

        <ion-segment [value]="plan().kind" [disabled]="disabled()" (ionChange)="setKind($any($event).detail.value)">
          <ion-segment-button value="government"><ion-label>Gobierno</ion-label></ion-segment-button>
          <ion-segment-button value="repeat"><ion-label>Repetición</ion-label></ion-segment-button>
        </ion-segment>

        @if (gov(); as g) {
          <ion-select label="Candidato a la investidura" labelPlacement="stacked" interface="action-sheet"
                      [value]="g.candidate" [disabled]="disabled()" placeholder="Elige candidato"
                      (ionChange)="setCandidate($any($event).detail.value)">
            @for (p of eligible(); track p.id) {
              <ion-select-option [value]="p.id">{{ p.shortName }}{{ p.candidate ? ' · ' + p.candidate : '' }}</ion-select-option>
            }
          </ion-select>

          <div class="text-xs opacity-70">Partidos que lo apoyan</div>
          <div class="flex flex-wrap gap-2">
            @for (p of eligible(); track p.id) {
              <button type="button" [disabled]="disabled() || p.id === g.candidate"
                      class="rounded-full border px-3 py-1 text-sm transition"
                      [class.bg-red-700]="isSupport(p.id)" [class.text-white]="isSupport(p.id)"
                      [class.border-red-700]="isSupport(p.id)" [class.opacity-60]="disabled()"
                      (click)="toggle(p.id)">
                {{ p.shortName }}{{ p.id === g.candidate ? ' ★' : '' }}
              </button>
            }
          </div>
        } @else {
          <p class="text-sm opacity-70">Se repiten las elecciones: ningún pacto de gobierno.</p>
        }
      </ion-card-content>
    </ion-card>
  `,
})
export class PlanEditor {
  label = input.required<string>();
  plan = input.required<Plan>();
  parties = input.required<Party[]>();
  disabled = input(false);
  planChange = output<Plan>();

  eligible = computed(() => this.parties().filter((p) => !p.isOther));
  gov = computed(() => { const p = this.plan(); return p.kind === 'government' ? p : null; });

  isSupport(id: string) {
    const g = this.gov();
    return !!g && (g.candidate === id || g.supporters.includes(id));
  }
  setKind(kind: 'government' | 'repeat') {
    if (kind === this.plan().kind) return;
    this.planChange.emit(kind === 'repeat' ? { kind } : { kind, candidate: '', supporters: [] });
  }
  setCandidate(candidate: string) {
    const g = this.gov(); if (!g) return;
    this.planChange.emit({ ...g, candidate, supporters: g.supporters.filter((s) => s !== candidate) });
  }
  toggle(id: string) {
    const g = this.gov(); if (!g || id === g.candidate) return;
    const supporters = g.supporters.includes(id) ? g.supporters.filter((s) => s !== id) : [...g.supporters, id];
    this.planChange.emit({ ...g, supporters });
  }
}
