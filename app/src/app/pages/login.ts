import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError } from '../core/api';
import { Auth } from '../core/auth';
import { IONIC } from '../core/ionic';

@Component({
  selector: 'page-login',
  imports: [FormsModule, ...IONIC],
  template: `
    <ion-content class="ion-padding">
      <div class="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-6">
        <div class="text-center">
          <div class="text-5xl">🗳️</div>
          <h1 class="mt-2 text-3xl font-bold">WhatsHub</h1>
          <p class="mt-1 text-sm opacity-70">La porra del 29N con tus amigos</p>
        </div>

        @if (step() === 'email') {
          <form class="flex flex-col gap-3" (ngSubmit)="send()">
            <ion-item lines="full">
              <ion-input type="email" label="Email" labelPlacement="floating" name="email" autocomplete="email"
                         inputmode="email" required [(ngModel)]="email" />
            </ion-item>
            <ion-button type="submit" expand="block" [disabled]="busy() || !email">
              @if (busy()) { <ion-spinner name="dots" /> } @else { Enviarme el acceso }
            </ion-button>
            <p class="text-center text-xs opacity-60">Te enviamos un enlace mágico. Sin contraseñas.</p>
          </form>
        } @else {
          <form class="flex flex-col gap-3" (ngSubmit)="verify()">
            <p class="text-center text-sm">
              Hemos enviado un email a <b>{{ email }}</b>.<br />Abre el enlace o escribe el código de 6 dígitos:
            </p>
            <ion-item lines="full">
              <ion-input label="Código" labelPlacement="floating" name="code" inputmode="numeric" maxlength="6"
                         autocomplete="one-time-code" [(ngModel)]="code" />
            </ion-item>
            <ion-button type="submit" expand="block" [disabled]="busy() || code.length !== 6">
              @if (busy()) { <ion-spinner name="dots" /> } @else { Entrar }
            </ion-button>
            <ion-button fill="clear" size="small" (click)="step.set('email')">Usar otro email</ion-button>
          </form>
        }
        @if (error()) { <p class="text-center text-sm text-red-600">{{ error() }}</p> }
      </div>
    </ion-content>
  `,
})
export class LoginPage {
  private auth = inject(Auth);
  step = signal<'email' | 'code'>('email');
  busy = signal(false);
  error = signal('');
  email = '';
  code = '';

  async send() {
    await this.run(async () => { await this.auth.requestLink(this.email.trim()); this.step.set('code'); });
  }
  async verify() {
    await this.run(() => this.auth.verify({ email: this.email.trim(), code: this.code.trim() }));
  }
  private async run(fn: () => Promise<void>) {
    this.busy.set(true);
    this.error.set('');
    try { await fn(); }
    catch (e) { this.error.set(e instanceof ApiError ? e.message : 'No se pudo conectar'); }
    finally { this.busy.set(false); }
  }
}
