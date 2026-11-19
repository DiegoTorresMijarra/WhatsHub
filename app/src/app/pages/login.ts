import { Component, inject, signal } from '@angular/core';
import { Captcha } from '../core/captcha';
import { FormsModule } from '@angular/forms';
import { ApiError } from '../core/api';
import { Auth } from '../core/auth';
import { IONIC } from '../core/ionic';
import { Brand } from '../ui/brand';

@Component({
  selector: 'page-login',
  imports: [FormsModule, Brand, ...IONIC],
  template: `
    <ion-content>
      <div class="mx-auto flex min-h-full w-full max-w-sm flex-col justify-center gap-8 px-6 py-12">
        <div class="flex flex-col items-center text-center">
          <wh-brand [size]="56" />
          <div class="wh-eyebrow mt-6">Elecciones generales · 29 N</div>
          <h1 class="wh-h1 mt-2 text-[36px]">WhatsHub</h1>
          <p class="wh-ink2 mt-2 text-[15px] leading-relaxed">Reparte los 350 escaños, apuesta por el pacto<br />y compite con tus amigos.</p>
        </div>

        <div class="wh-card wh-card-pad">
          @if (step() === 'email') {
            <form class="relative flex flex-col gap-4" (ngSubmit)="send()">
              <!-- Campo trampa para bots: invisible y fuera del orden de tabulación -->
              <div class="wh-hp" aria-hidden="true">
                <label>No rellenes este campo <input type="text" name="website" tabindex="-1" autocomplete="off" [(ngModel)]="website" /></label>
              </div>
              <label class="flex flex-col gap-1.5">
                <span class="text-[13px] font-medium wh-ink2">Email</span>
                <input class="wh-input-plain" type="email" name="email" autocomplete="email" inputmode="email"
                       placeholder="tu@correo.com" required [(ngModel)]="email" />
              </label>
              <ion-button type="submit" expand="block" [disabled]="busy() || !email">
                @if (busy()) { <ion-spinner name="dots" /> } @else { Recibir acceso }
              </ion-button>
              <p class="wh-muted m-0 text-center text-xs">Te enviamos un enlace y un código. Sin contraseñas.</p>
              @if (captchaOn()) {
                <p class="wh-muted m-0 text-center text-[11px] leading-snug" data-captcha-notice>
                  Protegido por reCAPTCHA. Se aplican la <a class="wh-muted" href="https://policies.google.com/privacy" target="_blank" rel="noopener">Privacidad</a>
                  y las <a class="wh-muted" href="https://policies.google.com/terms" target="_blank" rel="noopener">Condiciones</a> de Google.
                </p>
              }
            </form>
          } @else {
            <form class="flex flex-col gap-4" (ngSubmit)="verify()">
              <div class="text-center">
                <ion-icon name="mail-outline" class="text-2xl wh-muted" />
                <p class="wh-ink2 m-0 mt-1 text-sm leading-relaxed">Revisa <b class="text-[color:var(--wh-ink)]">{{ email }}</b>.<br />Abre el enlace o escribe el código.</p>
              </div>
              <input class="wh-input-plain wh-num text-center text-2xl tracking-[0.5em]" name="code" inputmode="numeric"
                     autocomplete="one-time-code" placeholder="······" [ngModel]="code" (input)="onCode($any($event.target))" />
              <ion-button type="submit" expand="block" [disabled]="busy() || code.length !== 6">
                @if (busy()) { <ion-spinner name="dots" /> } @else { Entrar }
              </ion-button>
              <ion-button fill="clear" size="small" color="medium" (click)="step.set('email'); code = ''">Usar otro email</ion-button>
            </form>
          }
          @if (error()) { <div class="wh-notice wh-notice-bad mt-4"><ion-icon name="alert-circle-outline" />{{ error() }}</div> }
        </div>
        @if (contact()) {
          <p class="wh-muted m-0 text-center text-xs" data-contact>¿Problemas para entrar? Escríbenos a
            <a class="font-semibold text-[color:var(--wh-ink-2)]" [href]="'mailto:' + contact() + '?subject=Acceso%20a%20WhatsHub'">{{ contact() }}</a></p>
        }
      </div>
    </ion-content>
  `,
})
export class LoginPage {
  private auth = inject(Auth);
  private captcha = inject(Captcha);
  captchaOn = signal(false);
  contact = signal<string | null>(null);
  website = '';
  step = signal<'email' | 'code'>('email');
  busy = signal(false);
  error = signal('');
  email = '';
  code = '';

  ionViewWillEnter() {
    void this.captcha.contactEmail().then((c) => this.contact.set(c));
    void this.captcha.prepare().then((on) => this.captchaOn.set(on), () => this.captchaOn.set(true));
  }

  async send() {
    await this.run(async () => {
      const captchaToken = await this.captcha.token('login');
      await this.auth.requestLink(this.email.trim(), { website: this.website, captchaToken });
      this.step.set('code');
    });
  }
  /** Solo dígitos: al pegar «517 340» (como viene en el correo) quita espacios y guiones. Con 6, entra solo. */
  onCode(el: HTMLInputElement) {
    const digits = el.value.replace(/\D/g, '').slice(0, 6);
    if (el.value !== digits) el.value = digits;
    const completed = digits.length === 6 && this.code.length !== 6;
    this.code = digits;
    if (completed && !this.busy()) void this.verify();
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
