import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { IONIC } from '../core/ionic';
import { Brand } from '../ui/brand';

@Component({
  selector: 'page-verify',
  imports: [RouterLink, Brand, ...IONIC],
  template: `
    <ion-content>
      <div class="flex min-h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <wh-brand [size]="48" />
        @if (failed()) {
          <h1 class="wh-h2 m-0">Enlace no válido</h1>
          <p class="wh-ink2 m-0 text-sm">Ha caducado o ya se ha usado.</p>
          <ion-button routerLink="/login">Pedir uno nuevo</ion-button>
        } @else {
          <ion-spinner name="dots" /><p class="wh-muted m-0 text-sm">Entrando…</p>
        }
      </div>
    </ion-content>
  `,
})
export class VerifyPage implements OnInit {
  private route = inject(ActivatedRoute);
  private auth = inject(Auth);
  failed = signal(false);

  async ngOnInit() {
    const token = this.route.snapshot.queryParamMap.get('token');
    if (!token) return this.failed.set(true);
    try { await this.auth.verify({ token }); } catch { this.failed.set(true); }
  }
}
