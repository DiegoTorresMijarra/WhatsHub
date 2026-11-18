import { Component, input } from '@angular/core';

/** Marca: medio hemiciclo de puntos. */
@Component({
  selector: 'wh-brand',
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="#131a2b" />
      <g fill="#f6f4ef">
        <circle cx="12" cy="31" r="2.6" /><circle cx="14.2" cy="22.4" r="2.6" /><circle cx="19.6" cy="16" r="2.6" />
        <circle cx="28.4" cy="16" r="2.6" /><circle cx="33.8" cy="22.4" r="2.6" />
        <circle cx="19.5" cy="31" r="2.3" opacity=".55" /><circle cx="24" cy="24.5" r="2.3" opacity=".55" /><circle cx="28.5" cy="31" r="2.3" opacity=".55" />
      </g>
      <circle cx="36" cy="31" r="2.6" fill="#c8384a" />
    </svg>
  `,
})
export class Brand { size = input(40); }
