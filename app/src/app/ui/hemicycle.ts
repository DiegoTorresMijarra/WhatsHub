import { Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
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
      <svg #svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="block w-full select-none" role="img" [attr.aria-label]="aria()"
           [class.cursor-ew-resize]="editable()" [style.touch-action]="editable() ? 'none' : null"
           (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)">
        @for (g of groups(); track g.id) {
          <g [attr.fill]="g.color" class="transition-opacity" [class.opacity-25]="dim(g.id)"
             (mouseenter)="hoverId = g.id" (mouseleave)="hoverId = null">
            <title>{{ g.name }} · {{ g.seats }} escaños</title>
            @for (d of g.dots; track $index) { <circle [attr.cx]="d.x" [attr.cy]="d.y" [attr.r]="R" /> }
          </g>
        }
        @if (empty()) {
          @for (d of all; track $index) { <circle [attr.cx]="d.x" [attr.cy]="d.y" [attr.r]="R" fill="#e7e4dd" /> }
        }
        <text [attr.x]="CX" [attr.y]="CY - 12" text-anchor="middle" class="wh-display" style="font-size: 20px; fill: var(--wh-ink)">{{ drag() ? drag()!.lSeats + ' · ' + drag()!.rSeats : centerValue() }}</text>
        <text [attr.x]="CX" [attr.y]="CY - 1" text-anchor="middle" style="font-size: 6px; letter-spacing: .14em; fill: var(--wh-muted); font-weight: 600">{{ (drag() ? drag()!.lName + ' / ' + drag()!.rName : centerLabel()).toUpperCase() }}</text>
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
  /** Permite arrastrar la frontera entre dos partidos vecinos para pasarse escaños. */
  editable = input(false);
  seatsChange = output<Record<string, number>>();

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
  /** Arrastre activo: frontera entre los grupos visibles `k` y `k+1`. */
  drag = signal<{ l: string; r: string; lName: string; rName: string; lSeats: number; rSeats: number; from: number; to: number } | null>(null);
  private svg = viewChild<ElementRef<SVGSVGElement>>('svg');

  dim(id: string) {
    const d = this.drag();
    if (d) return id !== d.l && id !== d.r;
    return !this.editable() && !!this.hoverId && this.hoverId !== id;
  }

  /** Índice de escaño (0..350) bajo el puntero, según el ángulo desde el centro del hemiciclo. */
  private seatAt(ev: PointerEvent): number {
    const el = this.svg()?.nativeElement;
    const m = el?.getScreenCTM();
    if (!el || !m) return 0;
    const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    const a = pt.y > CY ? (pt.x < CX ? Math.PI : 0) : Math.atan2(CY - pt.y, pt.x - CX);
    let n = 0;
    for (const d of DOTS) if (d.a > a) n++;
    return n;
  }

  down(ev: PointerEvent) {
    if (!this.editable()) return;
    const vis = this.groups().filter((g) => g.dots.length > 0);
    if (vis.length < 2) return;
    const t = this.seatAt(ev);
    let start = 0, best = -1, dist = Infinity;
    const starts = vis.map((g) => { const s = start; start += g.dots.length; return s; });
    for (let k = 0; k < vis.length - 1; k++) {
      const b = starts[k + 1], dd = Math.abs(b - t);
      if (dd < dist) { dist = dd; best = k; }
    }
    const L = vis[best], R = vis[best + 1];
    this.drag.set({ l: L.id, r: R.id, lName: L.name, rName: R.name, lSeats: L.seats, rSeats: R.seats, from: starts[best], to: starts[best + 1] + R.dots.length });
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
    ev.preventDefault();
  }

  move(ev: PointerEvent) {
    const d = this.drag();
    if (!d) return;
    const b = Math.max(d.from, Math.min(d.to, this.seatAt(ev)));
    const lSeats = b - d.from, rSeats = d.to - b;
    if (lSeats === d.lSeats) return;
    this.drag.set({ ...d, lSeats, rSeats });
    this.seatsChange.emit({ ...this.seats(), [d.l]: lSeats, [d.r]: rSeats });
  }

  up(ev: PointerEvent) {
    if (!this.drag()) return;
    (ev.currentTarget as Element).releasePointerCapture?.(ev.pointerId);
    this.drag.set(null);
  }

  aria = computed(() => 'Hemiciclo: ' + this.legendItems().map((g) => `${g.name} ${g.seats}`).join(', '));
}
