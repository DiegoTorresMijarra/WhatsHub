import { Component, computed, input, signal } from '@angular/core';
import { TOTAL_SEATS } from '@shared/scoring.config';
import { Party } from '../core/models';
import { bySpectrum, partyColor } from '../core/parties';

interface Dot { x: number; y: number; a: number }

/** Geometría fija del hemiciclo de 350 escaños (se calcula una vez). */
const ROWS = 10, R0 = 0.42, W = 200, H = 108, CX = 100, CY = 102, SCALE = 96;
const DOTS: Dot[] = (() => {
  const radii = Array.from({ length: ROWS }, (_, r) => R0 + (r * (1 - R0)) / (ROWS - 1));
  const sum = radii.reduce((s, r) => s + r, 0);
  const per = radii.map((r) => Math.round((TOTAL_SEATS * r) / sum));
  per[ROWS - 1] += TOTAL_SEATS - per.reduce((s, n) => s + n, 0);
  const out: Dot[] = [];
  radii.forEach((rad, r) => {
    for (let i = 0; i < per[r]; i++) {
      const a = Math.PI * (1 - i / (per[r] - 1));
      out.push({ x: CX + SCALE * rad * Math.cos(a), y: CY - SCALE * rad * Math.sin(a), a });
    }
  });
  return out.sort((p, q) => q.a - p.a || Math.hypot(p.x - CX, p.y - CY) - Math.hypot(q.x - CX, q.y - CY));
})();
const FREE = '__free';
const FREE_COLOR = '#e2ded5';
const DIM_COLOR = '#e4e1da';
/** Color atenuado: gris como «máscara» por encima, dejando ver un poco el color del partido. */
function dimmed(hex: string, amount = 0.26): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return DIM_COLOR;
  const [a, b] = [p(hex), p(DIM_COLOR)];
  return '#' + a.map((v, i) => Math.round(v * amount + b[i] * (1 - amount)).toString(16).padStart(2, '0')).join('');
}
const DOT_R = ((SCALE * (1 - R0)) / (ROWS - 1)) * 0.36;

/** Hemiciclo de 350 escaños coloreado por partido (izquierda → derecha). */
@Component({
  selector: 'wh-hemicycle',
  template: `
    <figure class="m-0">
      <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="block w-full select-none" role="img" [attr.aria-label]="aria()">
        @for (g of groups(); track g.id) {
          <g [attr.fill]="dim(g.id) ? g.dimColor : g.color" class="wh-hemi-group" [class.cursor-pointer]="g.id !== FREE_ID"
             (click)="toggle(g.id)">
            <title>{{ g.name }} · {{ g.seats }} escaños</title>
            @for (d of g.dots; track $index) { <circle [attr.cx]="d.x" [attr.cy]="d.y" [attr.r]="R" /> }
          </g>
        }
        <text [attr.x]="CX" [attr.y]="CY - 12" text-anchor="middle" class="wh-display" style="font-size: 20px; fill: var(--wh-ink)">{{ sel() ? sel()!.seats : centerValue() }}</text>
        <text [attr.x]="CX" [attr.y]="CY - 1" text-anchor="middle" style="font-size: 6px; letter-spacing: .14em; fill: var(--wh-muted); font-weight: 600">{{ (sel() ? sel()!.name : centerLabel()).toUpperCase() }}</text>
      </svg>
      @if (legend() && !empty()) {
        <figcaption class="mt-4 flex flex-wrap justify-center gap-1.5 text-[13px]">
          @for (g of legendItems(); track g.id) {
            <button type="button" class="wh-legend-item" [class.wh-legend-on]="selected() === g.id" [class.wh-legend-off]="selected() && selected() !== g.id"
                    [attr.aria-pressed]="selected() === g.id" [attr.data-legend]="g.id" (click)="toggle(g.id)">
              <span class="wh-dot h-2 w-2" [style.background]="selected() && selected() !== g.id ? g.dimColor : g.color"></span>{{ g.name }}
              <span class="wh-num">{{ g.seats }}</span>
            </button>
          }
        </figcaption>
      }
    </figure>
  `,
})
export class Hemicycle {
  seats = input.required<Record<string, number>>();
  parties = input.required<Party[]>();
  centerValue = input<string | number>('');
  centerLabel = input('');
  legend = input(true);

  readonly W = W; readonly H = H; readonly CX = CX; readonly CY = CY; readonly R = DOT_R; readonly all = DOTS;
  readonly FREE_ID = FREE;
  /** Partido resaltado al tocarlo (en el hemiciclo o en la leyenda): el resto pasa a gris. */
  selected = signal<string | null>(null);
  sel = computed(() => this.groups().find((g) => g.id === this.selected() && g.seats > 0) ?? null);
  toggle(id: string) {
    if (id === FREE) return;
    this.selected.update((cur) => (cur === id ? null : id));
  }

  empty = computed(() => Object.values(this.seats()).every((n) => !n));
  /**
   * Grupos en orden izquierda → derecha. Los escaños sin asignar se pintan en gris al final («Sin asignar»).
   */
  groups = computed(() => {
    const ordered = bySpectrum(this.parties());
    const assigned = ordered.reduce((s, p) => s + Math.max(0, this.seats()[p.id] ?? 0), 0);
    const free = Math.max(0, TOTAL_SEATS - assigned);
    type G = { id: string; name: string; color: string; seats: number };
    const list: G[] = ordered.map((p) => ({ id: p.id, name: p.shortName, color: partyColor(p), seats: this.seats()[p.id] ?? 0 }));
    if (free > 0) list.push({ id: FREE, name: 'Sin asignar', color: FREE_COLOR, seats: free });
    let i = 0;
    return list.map((g) => {
      const n = Math.max(0, Math.min(g.seats, DOTS.length - i));
      const dots = DOTS.slice(i, i + n);
      i += n;
      return { ...g, dots, dimColor: g.id === FREE ? FREE_COLOR : dimmed(g.color) };
    });
  });
  legendItems = computed(() => this.groups().filter((g) => g.seats > 0 && g.id !== FREE).sort((a, b) => b.seats - a.seats));
  dim(id: string) {
    return !!this.sel() && this.selected() !== id;
  }

  aria = computed(() => 'Hemiciclo: ' + this.legendItems().map((g) => `${g.name} ${g.seats}`).join(', '));
}
