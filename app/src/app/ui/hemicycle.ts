import { Component, computed, input } from '@angular/core';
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
const DOT_R = ((SCALE * (1 - R0)) / (ROWS - 1)) * 0.36;

/** Hemiciclo de 350 escaños coloreado por partido (izquierda → derecha). */
@Component({
  selector: 'wh-hemicycle',
  template: `
    <figure class="m-0">
      <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="block w-full" role="img" [attr.aria-label]="aria()">
        @for (g of groups(); track g.id) {
          <g [attr.fill]="g.color" class="transition-opacity" [class.opacity-25]="hoverId && hoverId !== g.id"
             (mouseenter)="hoverId = g.id" (mouseleave)="hoverId = null">
            <title>{{ g.name }} · {{ g.seats }} escaños</title>
            @for (d of g.dots; track $index) { <circle [attr.cx]="d.x" [attr.cy]="d.y" [attr.r]="R" /> }
          </g>
        }
        @if (empty()) {
          @for (d of all; track $index) { <circle [attr.cx]="d.x" [attr.cy]="d.y" [attr.r]="R" fill="#e7e4dd" /> }
        }
        <text [attr.x]="CX" [attr.y]="CY - 12" text-anchor="middle" class="wh-display" style="font-size: 20px; fill: var(--wh-ink)">{{ centerValue() }}</text>
        <text [attr.x]="CX" [attr.y]="CY - 1" text-anchor="middle" style="font-size: 6px; letter-spacing: .14em; fill: var(--wh-muted); font-weight: 600">{{ centerLabel().toUpperCase() }}</text>
      </svg>
      @if (legend() && !empty()) {
        <figcaption class="mt-3 flex flex-wrap justify-center gap-x-3.5 gap-y-1.5 text-xs">
          @for (g of legendItems(); track g.id) {
            <span class="inline-flex items-center gap-1.5 wh-ink2"><span class="wh-dot" [style.background]="g.color"></span>{{ g.name }} <b class="wh-num text-[color:var(--wh-ink)]">{{ g.seats }}</b></span>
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
  hoverId: string | null = null;

  empty = computed(() => Object.values(this.seats()).every((n) => !n));
  groups = computed(() => {
    let i = 0;
    return bySpectrum(this.parties()).map((p) => {
      const n = Math.max(0, Math.min(this.seats()[p.id] ?? 0, DOTS.length - i));
      const dots = DOTS.slice(i, i + n);
      i += n;
      return { id: p.id, name: p.shortName, color: partyColor(p), seats: this.seats()[p.id] ?? 0, dots };
    });
  });
  legendItems = computed(() => this.groups().filter((g) => g.seats > 0).sort((a, b) => b.seats - a.seats));
  aria = computed(() => 'Hemiciclo: ' + this.legendItems().map((g) => `${g.name} ${g.seats}`).join(', '));
}
