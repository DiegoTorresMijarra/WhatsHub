import { Injectable, inject, signal } from '@angular/core';
import { Api } from './api';
import { Party } from './models';

/** Lista de partidos (congelada): se pide una vez y se comparte. */
@Injectable({ providedIn: 'root' })
export class PartyStore {
  private api = inject(Api);
  private pending?: Promise<Party[]>;
  list = signal<Party[]>([]);

  load(): Promise<Party[]> {
    this.pending ??= this.api.get<{ parties: Party[] }>('/parties').then((r) => { this.list.set(r.parties); return r.parties; })
      .catch((e) => { this.pending = undefined; throw e; });
    return this.pending;
  }
  byId(id: string | null | undefined): Party | null {
    return id ? this.list().find((p) => p.id === id) ?? null : null;
  }
}
