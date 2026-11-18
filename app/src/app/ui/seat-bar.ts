import { Component, computed, input } from '@angular/core';
import { TOTAL_SEATS } from '@shared/scoring.config';
import { Party } from '../core/models';
import { bySpectrum, partyColor } from '../core/parties';

/** Barra apilada del reparto (orden ideológico) con marca de mayoría absoluta. */
@Component({
  selector: 'wh-seat-bar',
  template: `
    <div class="relative">
      <div class="flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-[color:var(--wh-sunken)]">
        @for (s of segments(); track s.id) {
          <div class="h-full first:rounded-l-full last:rounded-r-full transition-[width] duration-300"
               [style.width.%]="s.pct" [style.background]="s.color" [title]="s.name + ' · ' + s.seats"></div>
        }
      </div>
      @if (majority()) {
        <div class="absolute -top-1 h-4 w-px bg-[color:var(--wh-ink)] opacity-60" style="left: 50%" title="Mayoría absoluta: 176"></div>
      }
    </div>
  `,
})
export class SeatBar {
  seats = input.required<Record<string, number>>();
  parties = input.required<Party[]>();
  majority = input(true);
  segments = computed(() => {
    const total = Math.max(TOTAL_SEATS, Object.values(this.seats()).reduce((s, n) => s + (n || 0), 0));
    return bySpectrum(this.parties())
      .map((p) => ({ id: p.id, name: p.shortName, color: partyColor(p), seats: this.seats()[p.id] ?? 0 }))
      .filter((s) => s.seats > 0)
      .map((s) => ({ ...s, pct: (s.seats / total) * 100 }));
  });
}
