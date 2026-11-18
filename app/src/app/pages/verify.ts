import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { IONIC } from '../core/ionic';

@Component({
  selector: 'page-verify',
  imports: [RouterLink, ...IONIC],
  template: `
    <ion-content class="ion-padding">
      <div class="flex min-h-full flex-col items-center justify-center gap-3 text-center">
        @if (failed()) {
          <p>El enlace no es válido o ha caducado.</p>
          <ion-button routerLink="/login">Pedir uno nuevo</ion-button>
        } @else {
          <ion-spinner /><p>Entrando…</p>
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
