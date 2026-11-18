import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api';
import { Auth, User } from '../core/auth';
import { IONIC } from '../core/ionic';
import { Brand } from '../ui/brand';

/** Primer acceso: obligatorio elegir el nombre con el que te verán en las ligas. */
@Component({
  selector: 'page-welcome',
  imports: [FormsModule, Brand, ...IONIC],
  template: `
    <ion-content>
      <div class="mx-auto flex min-h-full w-full max-w-sm flex-col justify-center gap-8 px-6 py-12">
        <div class="flex flex-col items-center text-center">
          <wh-brand [size]="48" />
          <div class="wh-eyebrow mt-6">Bienvenida</div>
          <h1 class="wh-h1 mt-2">¿Cómo te llamamos?</h1>
          <p class="wh-ink2 mt-2 text-[15px] leading-relaxed">Es el nombre que verán los demás en las clasificaciones de tus ligas.</p>
        </div>
        <form class="wh-card wh-card-pad flex flex-col gap-4" (ngSubmit)="save()">
          <label class="flex flex-col gap-1.5">
            <span class="text-[13px] font-medium wh-ink2">Tu nombre</span>
            <input class="wh-input-plain" name="name" maxlength="40" autocomplete="nickname" placeholder="Ej. Diego T."
                   [(ngModel)]="name" autofocus />
          </label>
          <ion-button type="submit" expand="block" [disabled]="busy() || name.trim().length < 2">
            @if (busy()) { <ion-spinner name="dots" /> } @else { Continuar }
          </ion-button>
          @if (error()) { <div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ error() }}</div> }
        </form>
      </div>
    </ion-content>
  `,
})
export class WelcomePage {
  private api = inject(Api);
  private auth = inject(Auth);
  name = '';
  busy = signal(false);
  error = signal('');

  async save() {
    this.busy.set(true);
    this.error.set('');
    try {
      const r = await this.api.patch<{ user: User }>('/me', { displayName: this.name });
      this.auth.user.set(r.user);
      await this.auth.afterLogin();
    } catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
    finally { this.busy.set(false); }
  }
}
