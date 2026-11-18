import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api';
import { IONIC } from '../core/ionic';

type Kind = 'seats' | 'pact';

@Component({
  selector: 'page-admin',
  imports: [FormsModule, ...IONIC],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/ajustes" text="" /></ion-buttons>
        <ion-title>Resultados oficiales</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <div class="mx-auto flex max-w-xl flex-col gap-3">
        <ion-segment [(ngModel)]="kind" (ionChange)="reset()">
          <ion-segment-button value="seats"><ion-label>Escaños</ion-label></ion-segment-button>
          <ion-segment-button value="pact"><ion-label>Pacto</ion-label></ion-segment-button>
        </ion-segment>

        <p class="text-xs opacity-70">
          @if (kind === 'seats') { CSV con cabecera <code>party,seats</code>. Un partido por fila; lo no listado va en «Otros». Debe sumar 350. }
          @else { CSV con cabecera <code>kind,candidate,supporters</code>. <code>kind</code> = <code>government</code> o <code>repeat</code>; apoyos separados por <code>|</code>. }
        </p>

        <input type="file" accept=".csv,text/csv,text/plain" (change)="file($event)" />
        <ion-textarea [(ngModel)]="csv" (ionInput)="reset()" [rows]="10" fill="outline" [placeholder]="placeholder()" />

        <div class="flex gap-2">
          <ion-button class="flex-1" fill="outline" [disabled]="!csv.trim() || busy()" (click)="send(true)">Validar</ion-button>
          <ion-button class="flex-1" [disabled]="!ok() || busy()" (click)="send(false)">Guardar</ion-button>
        </div>

        @if (errors().length) {
          <ul class="list-disc rounded-lg bg-red-50 p-3 pl-6 text-sm text-red-800">
            @for (e of errors(); track e) { <li>{{ e }}</li> }
          </ul>
        }
        @if (preview()) { <pre class="overflow-auto rounded-lg bg-slate-100 p-3 text-xs">{{ preview() }}</pre> }
        @if (done()) { <p class="text-sm text-green-700">Resultados guardados. Los rankings se han recalculado.</p> }
      </div>
    </ion-content>
  `,
})
export class AdminPage {
  private api = inject(Api);
  kind: Kind = 'seats';
  csv = '';
  busy = signal(false);
  ok = signal(false);
  done = signal(false);
  errors = signal<string[]>([]);
  preview = signal('');

  placeholder = () => (this.kind === 'seats' ? 'party,seats\nPSOE,140\nPP,110\n…' : 'kind,candidate,supporters\ngovernment,PSOE,Vox|Otros');

  reset() { this.ok.set(false); this.done.set(false); this.errors.set([]); this.preview.set(''); }

  async file(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (f) { this.csv = await f.text(); this.reset(); }
  }

  async send(dryRun: boolean) {
    this.busy.set(true);
    this.errors.set([]);
    this.done.set(false);
    try {
      const r = await this.api.putCsv<any>(`/admin/results/${this.kind}${dryRun ? '?dryRun=1' : ''}`, this.csv);
      this.preview.set(JSON.stringify(r.seats ?? r.pact, null, 2));
      this.ok.set(dryRun);
      this.done.set(!dryRun);
    } catch (e) {
      this.ok.set(false);
      this.errors.set(e instanceof ApiError ? (e.errors.length ? e.errors : [e.message]) : ['Error de red']);
    } finally { this.busy.set(false); }
  }
}
