import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastController } from '@ionic/angular';
import { Api, ApiError } from '../core/api';
import { Auth } from '../core/auth';
import { IONIC } from '../core/ionic';
import { Brand } from '../ui/brand';

interface Preview {
  league: { name: string; inviteCode: string; memberCount: number; publicPredictions: boolean; ownerName: string };
  loggedIn: boolean; isMember: boolean; leagueId?: string;
}

/** /join/CÓDIGO: enlace de invitación. Muestra la liga y pide confirmación antes de unirse. */
@Component({
  selector: 'page-join',
  imports: [Brand, ...IONIC],
  template: `
    <ion-content>
      <div class="mx-auto flex min-h-full w-full max-w-sm flex-col justify-center gap-6 px-6 py-12">
        <div class="flex justify-center"><wh-brand [size]="44" /></div>

        @if (p(); as v) {
          <div class="wh-card wh-card-pad flex flex-col gap-5 text-center">
            <div>
              <div class="wh-eyebrow">Invitación</div>
              <p class="wh-ink2 m-0 mt-3 text-[15px]">Te estás uniendo a la liga</p>
              <h1 class="wh-h1 m-0 mt-1 break-words">{{ v.league.name }}</h1>
              <p class="wh-muted m-0 mt-2 text-[13px]">
                Creada por {{ v.league.ownerName }} · {{ v.league.memberCount }} {{ v.league.memberCount === 1 ? 'participante' : 'participantes' }}
              </p>
            </div>

            @if (v.league.publicPredictions) {
              <div class="wh-notice wh-notice-warn text-left" data-public-warning>
                <ion-icon name="eye-outline" />
                <span><b>Liga pública.</b> Al unirte, todos los miembros podrán ver tu porra desde el primer momento, no solo tras el cierre. Lo mismo con la de los demás.</span>
              </div>
            } @else {
              <div class="wh-notice text-left">
                <ion-icon name="lock-closed-outline" />
                <span>Las porras de la liga se mantienen ocultas hasta el cierre del 29N.</span>
              </div>
            }

            @if (v.isMember) {
              <div class="wh-notice wh-notice-ok text-left"><ion-icon name="checkmark-circle" />Ya estás en esta liga.</div>
              <ion-button expand="block" (click)="goLeague(v.leagueId!)">Ir a la liga</ion-button>
            } @else if (v.loggedIn) {
              <p class="m-0 text-[15px] font-semibold">¿Seguro que quieres unirte?</p>
              @if (v.league.publicPredictions) { <p class="wh-ink2 m-0 -mt-3 text-[13px]">Tu porra será visible para el grupo.</p> }
              <div class="flex flex-col gap-2">
                <ion-button expand="block" data-join [disabled]="busy()" (click)="join()">
                  @if (busy()) { <ion-spinner name="dots" /> } @else { {{ v.league.publicPredictions ? 'Unirme y mostrar mi porra' : 'Unirme' }} }
                </ion-button>
                <ion-button expand="block" fill="clear" color="medium" (click)="later()">Ahora no</ion-button>
              </div>
            } @else {
              <ion-button expand="block" data-login (click)="login()">Entrar para unirme</ion-button>
              <p class="wh-muted m-0 -mt-2 text-xs">Te enviaremos un enlace de acceso a tu email. Sin contraseñas.</p>
            }
            @if (error()) { <div class="wh-notice wh-notice-bad text-left"><ion-icon name="alert-circle-outline" />{{ error() }}</div> }
          </div>
        } @else if (invalid()) {
          <div class="wh-card wh-card-pad flex flex-col items-center gap-3 text-center">
            <h1 class="wh-h2 m-0">Invitación no válida</h1>
            <p class="wh-ink2 m-0 text-sm">El código no existe o la liga ya no está activa. Pide un enlace nuevo a quien te invitó.</p>
            <ion-button (click)="later()">Ir al inicio</ion-button>
          </div>
        } @else {
          <div class="py-10 text-center"><ion-spinner name="dots" /></div>
        }
      </div>
    </ion-content>
  `,
})
export class JoinPage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(Auth);
  private api = inject(Api);
  private toasts = inject(ToastController);
  private code = '';
  p = signal<Preview | null>(null);
  invalid = signal(false);
  busy = signal(false);
  error = signal('');

  /** Ionic reutiliza la página si se vuelve a /join tras el login: recargamos en cada entrada. */
  async ionViewWillEnter() {
    this.code = this.route.snapshot.paramMap.get('code')!.toUpperCase();
    this.p.set(null); this.invalid.set(false); this.error.set('');
    const user = await this.auth.load();
    // Sesión iniciada pero sin nombre: primero el nombre, luego se vuelve aquí.
    if (user && !user.nameConfirmed) {
      this.auth.setPendingJoin(this.code);
      await this.router.navigate(['/bienvenida'], { replaceUrl: true });
      return;
    }
    try { this.p.set(await this.api.get<Preview>(`/leagues/preview/${encodeURIComponent(this.code)}`)); }
    catch (e) {
      if (e instanceof ApiError && e.status === 404) this.invalid.set(true);
      else this.error.set('No se pudo cargar la invitación');
    }
  }

  login() {
    this.auth.setPendingJoin(this.code);
    void this.router.navigate(['/login']);
  }

  async join() {
    this.busy.set(true);
    this.error.set('');
    try {
      const r = await this.api.post<{ league: { id: string } }>('/leagues/join', { code: this.code });
      await this.goLeague(r.league.id);
      const v = this.p();
      if (v) {
        (await this.toasts.create({
          message: v.league.publicPredictions
            ? `Te has unido a «${v.league.name}». Liga pública: tu porra ya es visible para el grupo.`
            : `Te has unido a «${v.league.name}».`,
          duration: v.league.publicPredictions ? 4000 : 2000, position: 'top', icon: v.league.publicPredictions ? 'eye-outline' : 'checkmark-circle',
        })).present();
      }
    } catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
    finally { this.busy.set(false); }
  }

  goLeague(id: string) { return this.router.navigate(['/ligas', id], { replaceUrl: true }); }
  later() { void this.router.navigate(['/inicio'], { replaceUrl: true }); }
}
