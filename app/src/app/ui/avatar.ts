import { Component, computed, input } from '@angular/core';
import { Party } from '../core/models';
import { initials, partyColor } from '../core/parties';

/** ¿Texto oscuro sobre este color? (luminancia relativa aproximada) */
function isLight(hex: string): boolean {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.66;
}

/**
 * Avatar con iniciales. Si el usuario es «votante orgulloso», se tiñe con el color de su partido,
 * lleva un aro del mismo color y una banderita en la esquina.
 */
@Component({
  selector: 'wh-avatar',
  template: `
    <span class="relative inline-flex shrink-0" [style.width.px]="size()" [style.height.px]="size()"
          [attr.title]="party() ? name() + ' · vota ' + party()!.shortName : name()">
      <span class="inline-flex h-full w-full items-center justify-center rounded-full font-semibold"
            [style.font-size.px]="size() * 0.36"
            [style.background]="color() ?? 'var(--wh-sunken)'"
            [style.color]="color() ? (light() ? 'var(--wh-ink)' : '#fff') : 'var(--wh-ink-2)'"
            [style.box-shadow]="color() ? '0 0 0 2px #fff, 0 0 0 ' + ring() + 'px ' + color() : null">
        {{ ini() }}
      </span>
      @if (color()) {
        <svg class="absolute" [style.width.px]="flag()" [style.height.px]="flag()"
             [style.right.px]="-flag() * 0.28" [style.bottom.px]="-flag() * 0.12" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="11.5" fill="#fff" />
          <path d="M7.2 4.6v15.2" stroke="#131a2b" stroke-width="1.6" stroke-linecap="round" />
          <path d="M7.9 5.2c2.6-1.3 4.6 1.2 7.3 0 .9-.4 1.7-.5 2.3-.3v7.6c-.6-.2-1.4-.1-2.3.3-2.7 1.2-4.7-1.3-7.3 0z"
                [attr.fill]="color()" stroke="rgba(19,26,43,.25)" stroke-width=".6" />
        </svg>
      }
    </span>
  `,
})
export class Avatar {
  name = input.required<string>();
  party = input<Party | null | undefined>(null);
  size = input(36);

  ini = computed(() => initials(this.name()));
  color = computed(() => { const p = this.party(); return p ? partyColor(p) : null; });
  light = computed(() => !!this.color() && isLight(this.color()!));
  ring = computed(() => (this.size() >= 56 ? 4.5 : 3.5));
  flag = computed(() => Math.max(14, Math.round(this.size() * 0.46)));
}
