import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { IonBadge, IonIcon } from '@ionic/angular';
import { filter } from 'rxjs';
import { PredictionStatus } from '../core/prediction-status';

const TABS = [
  { id: 'inicio', label: 'Inicio', icon: 'home-outline' },
  { id: 'porra', label: 'Mi porra', icon: 'document-text-outline' },
  { id: 'ligas', label: 'Ligas', icon: 'trophy-outline' },
  { id: 'ajustes', label: 'Perfil', icon: 'person-outline' },
] as const;

/**
 * Menú inferior flotante «cristal». Vive FUERA de <ion-app> y va con position: fixed a la ventana:
 * así Chrome Android lo mueve junto con su barra de direcciones al hacer scroll (dentro de Ionic, con
 * alturas al 100 %, quedaba a media altura o cortado). Al bajar se compacta (solo iconos); al subir vuelve.
 */
@Component({
  selector: 'wh-tab-nav',
  imports: [IonIcon, IonBadge],
  template: `
    @if (visible()) {
      <nav class="wh-nav" [class.wh-compact]="compact()" [style.--wh-tab-i]="index()" aria-label="Secciones">
        <span class="wh-glass-pill" aria-hidden="true"></span>
        @for (t of tabs; track t.id) {
          <button type="button" class="wh-nav-btn" [class.wh-nav-on]="index() === $index" [attr.data-tab]="t.id"
                  [attr.aria-current]="index() === $index ? 'page' : null" (click)="go(t.id)">
            <ion-icon [name]="t.icon" aria-hidden="true" />
            <span class="wh-nav-label">{{ t.label }}</span>
            @if (t.id === 'porra' && status.pending()) {
              <ion-badge class="wh-tab-badge" data-porra-pending aria-label="Porra pendiente">!</ion-badge>
            }
          </button>
        }
      </nav>
    }
  `,
})
export class TabNav {
  private router = inject(Router);
  status = inject(PredictionStatus);
  tabs = TABS;
  private url = signal(this.router.url);
  compact = signal(false);
  private lastY = 0;
  private acc = 0;

  /** Pestaña según la URL (las pantallas internas cuelgan de la suya: /ligas/:id → Ligas). */
  index = computed(() => TABS.findIndex((t) => this.url().split(/[?#]/)[0].split('/')[1] === t.id));
  visible = computed(() => this.index() >= 0);

  constructor() {
    const sub = this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => {
      const prev = this.index();
      this.url.set((e as NavigationEnd).urlAfterRedirects);
      if (this.index() !== prev) { this.compact.set(false); this.lastY = 0; this.acc = 0; }
    });
    // ionScroll (de cualquier ion-content con scrollEvents) burbujea hasta el documento.
    const onScroll = (ev: Event) => this.onScroll(ev);
    document.addEventListener('ionScroll', onScroll);
    inject(DestroyRef).onDestroy(() => { sub.unsubscribe(); document.removeEventListener('ionScroll', onScroll); });
  }

  go(tab: string) {
    this.compact.set(false);
    void this.router.navigate(['/' + tab]);
  }

  /** Compacta al bajar y expande al subir, con histéresis (24 px seguidos) para que no parpadee. */
  private onScroll(ev: Event) {
    const y = (ev as CustomEvent<{ scrollTop: number }>).detail?.scrollTop ?? 0;
    const dy = y - this.lastY;
    this.lastY = y;
    if (y < 24) { this.acc = 0; this.compact.set(false); return; }
    this.acc = Math.sign(dy) === Math.sign(this.acc) ? this.acc + dy : dy;
    if (this.acc > 24) this.compact.set(true);
    else if (this.acc < -24) this.compact.set(false);
  }
}
