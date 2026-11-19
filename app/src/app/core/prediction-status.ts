import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from './api';
import { Config } from './models';

/** ¿Tiene el usuario su porra hecha? Alimenta el aviso de la pestaña «Mi porra». */
@Injectable({ providedIn: 'root' })
export class PredictionStatus {
  private api = inject(Api);
  private has = signal<boolean | null>(null);
  private closed = signal(false);

  /** Solo avisamos cuando sabemos seguro que falta y todavía se puede hacer. */
  pending = computed(() => this.has() === false && !this.closed());

  set(has: boolean) { this.has.set(has); }

  async refresh() {
    try {
      const [pr, c] = await Promise.all([
        this.api.get<{ prediction: unknown | null }>('/prediction'),
        this.api.get<Config>('/config'),
      ]);
      this.has.set(!!pr.prediction);
      this.closed.set(!!c.closed);
    } catch { /* sin red: no cambiamos el aviso */ }
  }
}
