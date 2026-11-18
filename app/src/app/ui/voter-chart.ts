import { Component, computed, input } from '@angular/core';
import { Party } from '../core/models';
import { partyColor } from '../core/parties';

/** «Votantes orgullosos» de un grupo: cuántos miembros han declarado cada partido. */
@Component({
  selector: 'wh-voter-chart',
  template: `
    <section class="wh-card wh-card-pad flex flex-col gap-4">
      <div>
        <div class="wh-eyebrow">Votantes orgullosos</div>
        <h2 class="wh-h2 m-0 mt-1">¿Qué vota tu grupo?</h2>
        @if (rows().length) {
          <p class="wh-ink2 m-0 mt-1.5 text-sm leading-relaxed" data-summary>{{ summary() }}</p>
        }
      </div>

      @if (rows().length) {
        <!-- Reparto apilado del grupo -->
        <div class="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-[color:var(--wh-sunken)]" aria-hidden="true">
          @for (r of rows(); track r.id) {
            <div class="h-full first:rounded-l-full last:rounded-r-full" [style.width.%]="r.share" [style.background]="r.color" [title]="r.name + ' · ' + r.count"></div>
          }
          @if (undeclared()) { <div class="h-full rounded-r-full bg-[color:var(--wh-line-strong)]" [style.width.%]="undeclaredShare()" title="Sin declarar"></div> }
        </div>

        <!-- Barras por partido (etiqueta directa, sin leyenda aparte) -->
        <div class="flex flex-col gap-2.5" role="list">
          @for (r of rows(); track r.id) {
            <div class="grid grid-cols-[84px_1fr_auto] items-center gap-3 text-[13px]" role="listitem"
                 [attr.aria-label]="r.name + ': ' + r.count + (r.count === 1 ? ' votante' : ' votantes')">
              <span class="flex min-w-0 items-center gap-2"><span class="wh-dot h-2 w-2" [style.background]="r.color"></span><span class="truncate font-medium">{{ r.name }}</span></span>
              <div class="h-3 rounded-r" [style.width.%]="r.rel" [style.background]="r.color" style="min-width: 4px"></div>
              <span class="wh-num whitespace-nowrap text-right font-semibold">{{ r.count }} <span class="wh-muted font-normal">{{ r.count === 1 ? 'votante' : 'votantes' }}</span></span>
            </div>
          }
        </div>
        @if (undeclared()) {
          <div class="wh-muted text-xs">{{ undeclared() }} {{ undeclared() === 1 ? 'miembro no lo ha declarado' : 'miembros no lo han declarado' }}.</div>
        }
      } @else {
        <p class="wh-muted m-0 text-sm">Nadie del grupo ha dicho aún a quién vota. Puedes hacerlo en <b>Perfil → Votante orgulloso</b>.</p>
      }
    </section>
  `,
})
export class VoterChart {
  /** votedPartyId de cada miembro (null = no declarado). */
  votes = input.required<(string | null)[]>();
  parties = input.required<Party[]>();

  private total = computed(() => this.votes().length);
  undeclared = computed(() => this.votes().filter((v) => !v).length);
  undeclaredShare = computed(() => (this.total() ? (this.undeclared() / this.total()) * 100 : 0));

  rows = computed(() => {
    const counts = new Map<string, number>();
    for (const v of this.votes()) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    const max = Math.max(1, ...counts.values());
    return this.parties()
      .filter((p) => counts.has(p.id))
      .map((p) => {
        const count = counts.get(p.id)!;
        return { id: p.id, name: p.shortName, color: partyColor(p), count, rel: (count / max) * 100, share: (count / this.total()) * 100 };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  });

  /** «En tu grupo hay 12 votantes del PP, 11 de Vox y 6 de SALF.» */
  summary = computed(() => {
    const parts = this.rows().map((r, i) => {
      const de = /^(PP|PSOE|PNV|BNG)$/.test(r.name) ? 'del' : 'de';
      return i === 0 ? `${r.count} ${r.count === 1 ? 'votante' : 'votantes'} ${de} ${r.name}` : `${r.count} ${de} ${r.name}`;
    });
    const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0];
    return `En tu grupo hay ${list}.`;
  });
}
