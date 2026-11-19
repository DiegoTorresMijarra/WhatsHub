import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api';
import { countdown, madridTime, shortTime } from '../core/format';
import { IONIC } from '../core/ionic';
import { Party, Plan } from '../core/models';
import { describePlan, partyColor } from '../core/parties';
import { Avatar } from '../ui/avatar';
import { AppUpdates } from '../core/updates';

type Tab = 'overview' | 'leagues' | 'users' | 'results';
type Kind = 'seats' | 'pact';

interface Overview {
  closesAt: string; closed: boolean;
  counts: { users: number; named: number; predictions: number; leagues: number; memberships: number };
  results: { seats: boolean; pact: boolean };
  avgSeats: Record<string, { avg: number; min: number; max: number }>;
  topPlans: { A: { plan: Plan; count: number }[]; B: { plan: Plan; count: number }[] };
  recentUsers: { id: string; email: string; displayName: string; createdAt: string; hasPrediction: boolean; votedPartyId?: string | null }[];
}
interface AdminLeague {
  id: string; name: string; inviteCode: string; createdAt: string; publicPredictions: boolean;
  owner: { email: string; displayName: string }; memberCount: number; predictionCount: number;
}
interface AdminUser {
  id: string; email: string; displayName: string; nameConfirmed: boolean; votedPartyId: string | null; isAdmin: boolean;
  createdAt: string; predictionUpdatedAt: string | null; leagues: string[];
}

@Component({
  selector: 'page-admin',
  imports: [FormsModule, RouterLink, Avatar, ...IONIC],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/ajustes" text="" /></ion-buttons>
        <ion-title>Administración</ion-title>
      </ion-toolbar>
      <div class="border-b border-[color:var(--wh-line)] bg-[color:var(--wh-paper)] px-4 pb-3">
        <div class="mx-auto max-w-5xl">
          <ion-segment [value]="tab()" (ionChange)="go($any($event).detail.value)" [scrollable]="true">
            <ion-segment-button value="overview"><ion-label>Resumen</ion-label></ion-segment-button>
            <ion-segment-button value="leagues"><ion-label>Ligas</ion-label></ion-segment-button>
            <ion-segment-button value="users"><ion-label>Usuarios</ion-label></ion-segment-button>
            <ion-segment-button value="results"><ion-label>Resultados</ion-label></ion-segment-button>
          </ion-segment>
        </div>
      </div>
    </ion-header>
    <ion-content [scrollEvents]="true">
      <div class="wh-page-wide">
        @if (error()) { <div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" />{{ error() }}</div> }

        <!-- ───────── Resumen ───────── -->
        @if (tab() === 'overview') {
          @if (ov(); as o) {
            <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div class="wh-card px-5 py-4">
                <div class="wh-stat-label">Usuarios</div>
                <div class="wh-stat-value mt-2">{{ o.counts.users }}</div>
                <div class="wh-muted mt-1.5 text-xs">{{ o.counts.named }} con nombre elegido</div>
              </div>
              <div class="wh-card px-5 py-4">
                <div class="wh-stat-label">Porras</div>
                <div class="wh-stat-value mt-2">{{ o.counts.predictions }}</div>
                <div class="wh-muted mt-1.5 text-xs">{{ pct(o.counts.predictions, o.counts.users) }} % de los usuarios</div>
              </div>
              <div class="wh-card px-5 py-4">
                <div class="wh-stat-label">Ligas</div>
                <div class="wh-stat-value mt-2">{{ o.counts.leagues }}</div>
                <div class="wh-muted mt-1.5 text-xs">{{ avgMembers(o) }} participantes de media</div>
              </div>
              <div class="wh-card px-5 py-4">
                <div class="wh-stat-label">Cierre</div>
                <div class="wh-stat-value mt-2 text-[22px] leading-[28px]">{{ o.closed ? 'Cerrada' : left(o.closesAt) }}</div>
                <div class="wh-muted mt-1.5 text-xs">{{ short(o.closesAt) }}</div>
              </div>
            </div>

            <section class="wh-card flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4" data-admin-version>
              <div>
                <div class="wh-stat-label">Versión en producción</div>
                <div class="mt-1 text-[15px] font-semibold">
                  API <span class="wh-code">{{ apiShort() }}</span>
                  @if (ver()?.env) { <span class="wh-muted font-normal"> · {{ ver()!.env }}</span> }
                </div>
              </div>
              <div>
                <div class="wh-stat-label">Esta app</div>
                <div class="mt-1 text-[15px] font-semibold">Web <span class="wh-code">{{ updates.client.short }}</span>
                  <span class="wh-muted font-normal"> · compilada {{ short(updates.client.builtAt) }}</span></div>
              </div>
              <div class="ml-auto flex items-center gap-2">
                @if (!ver()) { <span class="wh-pill">Comprobando…</span> }
                @else if (ver()!.commit === 'dev' || updates.client.commit === 'dev') { <span class="wh-pill">Sin versión (local)</span> }
                @else if (ver()!.commit === updates.client.commit) { <span class="wh-pill wh-pill-ok"><ion-icon name="checkmark" />Al día</span> }
                @else {
                  <span class="wh-pill wh-pill-warn"><ion-icon name="refresh-outline" />Desactualizada</span>
                  <ion-button size="small" (click)="updates.reload()">Recargar</ion-button>
                }
              </div>
            </section>

            <div class="flex flex-wrap items-center gap-2 text-[13px]">
              <span class="wh-muted">Resultados oficiales:</span>
              <span class="wh-pill" [class.wh-pill-ok]="o.results.seats"><ion-icon [name]="o.results.seats ? 'checkmark' : 'time-outline'" />Escaños {{ o.results.seats ? 'cargados' : 'pendientes' }}</span>
              <span class="wh-pill" [class.wh-pill-ok]="o.results.pact"><ion-icon [name]="o.results.pact ? 'checkmark' : 'time-outline'" />Pacto {{ o.results.pact ? 'cargado' : 'pendiente' }}</span>
            </div>

            <div class="grid gap-4 lg:grid-cols-[3fr_2fr]">
              <section class="wh-card wh-card-pad">
                <div class="flex items-baseline justify-between">
                  <h2 class="wh-h2 m-0 text-[18px]">Media de escaños por partido</h2>
                  <span class="wh-muted text-xs">{{ o.counts.predictions }} porras</span>
                </div>
                <p class="wh-muted m-0 mt-1 text-xs">Barra: media · línea fina: rango mínimo–máximo · solo partidos con algún escaño</p>
                @if (!avgRows().length) { <p class="wh-muted mt-4 text-sm">Todavía no hay porras.</p> }
                <div class="mt-4 flex flex-col gap-2.5">
                  @for (r of avgRows(); track r.id) {
                    <div class="grid grid-cols-[96px_1fr_44px] items-center gap-3 text-[13px]" [title]="r.name + ': media ' + r.avg + ' (mín ' + r.min + ', máx ' + r.max + ')'">
                      <span class="flex min-w-0 items-center gap-2"><span class="wh-dot h-2 w-2" [style.background]="r.color"></span><span class="truncate">{{ r.name }}</span></span>
                      <div class="relative h-3">
                        <div class="absolute top-1/2 h-px -translate-y-1/2 bg-[color:var(--wh-line-strong)]" [style.left.%]="r.minPct" [style.width.%]="r.maxPct - r.minPct"></div>
                        <div class="absolute left-0 top-0 h-3 rounded-r" [style.width.%]="r.avgPct" style="background: var(--wh-ink); min-width: 2px"></div>
                      </div>
                      <span class="wh-num text-right font-semibold">{{ fmt(r.avg) }}</span>
                    </div>
                  }
                </div>
              </section>

              <div class="flex flex-col gap-4">
                @for (slot of ['A', 'B']; track slot) {
                  <section class="wh-card overflow-hidden">
                    <div class="px-5 pt-5 pb-2"><h2 class="wh-h2 m-0 text-[18px]">Plan {{ slot }} más repetidos</h2></div>
                    @for (t of slot === 'A' ? o.topPlans.A : o.topPlans.B; track $index) {
                      <div class="wh-row py-3">
                        <div class="min-w-0 flex-1">
                          <div class="truncate text-[14px] font-semibold">{{ plan(t.plan).title }}</div>
                          <div class="wh-muted truncate text-[12px]">{{ plan(t.plan).detail }}</div>
                        </div>
                        <div class="text-right">
                          <div class="wh-num text-sm font-semibold">{{ t.count }}</div>
                          <div class="wh-muted wh-num text-[11px]">{{ pct(t.count, o.counts.predictions) }} %</div>
                        </div>
                      </div>
                    } @empty { <div class="wh-muted px-5 pb-5 text-sm">Sin datos.</div> }
                  </section>
                }
              </div>
            </div>

            <section class="wh-card overflow-hidden">
              <div class="flex items-baseline justify-between px-5 pt-5 pb-2">
                <h2 class="wh-h2 m-0 text-[18px]">Últimos registros</h2>
                <button type="button" class="bg-transparent text-[13px] font-semibold text-[color:var(--wh-ink)]" (click)="go('users')">Ver todos</button>
              </div>
              @for (u of o.recentUsers; track u.id) {
                <div class="wh-row py-3">
                  <wh-avatar [name]="u.displayName" [party]="partyById(u.votedPartyId)" />
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-[14px] font-semibold">{{ u.displayName }}</div>
                    <div class="wh-muted truncate text-[12px]">{{ u.email }}</div>
                  </div>
                  <span class="wh-pill" [class.wh-pill-ok]="u.hasPrediction">{{ u.hasPrediction ? 'Con porra' : 'Sin porra' }}</span>
                  <span class="wh-muted hidden w-28 text-right text-xs sm:block">{{ short(u.createdAt) }}</span>
                </div>
              }
            </section>
          } @else { <div class="py-16 text-center"><ion-spinner name="dots" /></div> }
        }

        <!-- ───────── Ligas ───────── -->
        @if (tab() === 'leagues') {
          <div class="flex flex-wrap items-center justify-between gap-3">
            <input class="wh-input-plain max-w-sm" placeholder="Buscar por nombre, código o creador" [(ngModel)]="q" />
            <span class="wh-muted text-[13px]">{{ filteredLeagues().length }} ligas</span>
          </div>
          @if (leagues(); as ls) {
            <div class="wh-card overflow-hidden">
              <div class="wh-stat-label hidden grid-cols-[2fr_1fr_1.5fr_1fr_1fr_20px] gap-4 border-0 border-b border-solid border-[color:var(--wh-line)] px-5 py-3 md:grid">
                <span>Liga</span><span>Código</span><span>Creador</span><span>Porras</span><span>Creada</span><span></span>
              </div>
              @for (l of filteredLeagues(); track l.id) {
                <a class="wh-row wh-row-link grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-3.5 text-inherit no-underline md:grid-cols-[2fr_1fr_1.5fr_1fr_1fr_20px]" [routerLink]="['/ajustes/admin/liga', l.id]">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5"><span class="truncate text-[15px] font-semibold">{{ l.name }}</span>@if (l.publicPredictions) { <span class="wh-pill"><ion-icon name="globe-outline" />Pública</span> }</div>
                    <div class="wh-muted text-[12px] md:hidden">{{ l.inviteCode }} · {{ l.owner.displayName }}</div>
                  </div>
                  <span class="wh-code hidden text-[13px] md:block">{{ l.inviteCode }}</span>
                  <span class="hidden min-w-0 md:block"><span class="block truncate text-[13px]">{{ l.owner.displayName }}</span><span class="wh-muted block truncate text-[11px]">{{ l.owner.email }}</span></span>
                  <div class="flex items-center gap-2">
                    <div class="hidden h-1.5 w-12 overflow-hidden rounded-full bg-[color:var(--wh-sunken)] sm:block">
                      <div class="h-full rounded-full" [style.width.%]="pct(l.predictionCount, l.memberCount)" style="background: var(--wh-ok)"></div>
                    </div>
                    <span class="wh-num text-[13px] font-semibold">{{ l.predictionCount }}/{{ l.memberCount }}</span>
                  </div>
                  <span class="wh-muted hidden text-[12px] md:block">{{ short(l.createdAt) }}</span>
                  <ion-icon name="chevron-forward" class="wh-muted hidden md:block" />
                </a>
              } @empty { <div class="wh-muted px-5 py-6 text-sm">No hay ligas que coincidan.</div> }
            </div>
          } @else { <div class="py-16 text-center"><ion-spinner name="dots" /></div> }
        }

        <!-- ───────── Usuarios ───────── -->
        @if (tab() === 'users') {
          <div class="flex flex-wrap items-center justify-between gap-3">
            <input class="wh-input-plain max-w-sm" placeholder="Buscar por nombre, email o liga" [(ngModel)]="q" />
            <span class="wh-muted text-[13px]">{{ filteredUsers().length }} usuarios</span>
          </div>
          @if (users()) {
            <div class="wh-card overflow-hidden">
              @for (u of filteredUsers(); track u.id) {
                <div class="wh-row items-start py-3.5">
                  <wh-avatar [name]="u.displayName" [party]="partyById(u.votedPartyId)" />
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="text-[15px] font-semibold">{{ u.displayName }}</span>
                      @if (u.isAdmin) { <span class="wh-pill wh-pill-accent">Admin</span> }
                      @if (!u.nameConfirmed) { <span class="wh-pill wh-pill-warn">Sin nombre</span> }
                    </div>
                    <div class="wh-muted truncate text-[12px]">{{ u.email }}</div>
                    @if (u.leagues.length) { <div class="wh-ink2 mt-1 text-[12px]">{{ u.leagues.join(' · ') }}</div> }
                  </div>
                  <div class="shrink-0 text-right">
                    <span class="wh-pill" [class.wh-pill-ok]="u.predictionUpdatedAt">{{ u.predictionUpdatedAt ? 'Con porra' : 'Sin porra' }}</span>
                    <div class="wh-muted mt-1 text-[11px]">Alta {{ short(u.createdAt) }}</div>
                  </div>
                </div>
              } @empty { <div class="wh-muted px-5 py-6 text-sm">No hay usuarios que coincidan.</div> }
            </div>
          } @else { <div class="py-16 text-center"><ion-spinner name="dots" /></div> }
        }

        <!-- ───────── Resultados (CSV) ───────── -->
        @if (tab() === 'results') {
          <div class="mx-auto flex w-full max-w-xl flex-col gap-4">
            <ion-segment [(ngModel)]="kind" (ionChange)="resetCsv()">
              <ion-segment-button value="seats"><ion-label>Escaños</ion-label></ion-segment-button>
              <ion-segment-button value="pact"><ion-label>Pacto</ion-label></ion-segment-button>
            </ion-segment>
            <div class="wh-notice"><ion-icon name="information-circle-outline" /><span>
              @if (kind === 'seats') { CSV con cabecera <code>party,seats</code>. Un partido por fila; lo no listado va en «Otros». Debe sumar 350. }
              @else { CSV con cabecera <code>kind,candidate,supporters</code>. <code>kind</code> = <code>government</code> o <code>repeat</code>; apoyos separados por <code>|</code>. }
            </span></div>
            <div class="wh-card wh-card-pad flex flex-col gap-3">
              <input type="file" accept=".csv,text/csv,text/plain" class="text-sm" (change)="file($event)" />
              <textarea class="wh-input-plain wh-code min-h-[200px] text-[13px]" [(ngModel)]="csv" (input)="resetCsv()" [placeholder]="placeholder()"></textarea>
              <div class="grid grid-cols-2 gap-2">
                <ion-button fill="outline" [disabled]="!csv.trim() || busy()" (click)="send(true)">Validar</ion-button>
                <ion-button [disabled]="!ok() || busy()" (click)="send(false)">Guardar</ion-button>
              </div>
            </div>
            @if (csvErrors().length) {
              <div class="wh-notice wh-notice-bad"><ion-icon name="alert-circle-outline" /><ul class="m-0 list-none p-0">@for (e of csvErrors(); track e) { <li>{{ e }}</li> }</ul></div>
            }
            @if (preview()) { <pre class="wh-code m-0 overflow-auto rounded-xl bg-[color:var(--wh-sunken)] p-4 text-xs">{{ preview() }}</pre> }
            @if (done()) { <div class="wh-notice wh-notice-ok"><ion-icon name="checkmark-circle" />Resultados guardados. Los rankings se han recalculado.</div> }
          </div>
        }
      </div>
    </ion-content>
  `,
})
export class AdminPage {
  private api = inject(Api);
  partyById = (id: string | null | undefined) => (id ? this.parties().find((p) => p.id === id) ?? null : null);
  short = shortTime;
  time = madridTime;
  left = (iso: string) => countdown(iso);

  updates = inject(AppUpdates);
  ver = signal<{ commit: string; short: string; deploymentId: string | null; env: string | null } | null>(null);
  apiShort = () => this.ver()?.short ?? '…';
  tab = signal<Tab>('overview');
  error = signal('');
  parties = signal<Party[]>([]);
  ov = signal<Overview | null>(null);
  leagues = signal<AdminLeague[] | null>(null);
  users = signal<AdminUser[] | null>(null);
  private query = signal('');
  get q() { return this.query(); }
  set q(v: string) { this.query.set(v); }

  ionViewWillEnter() { void this.loadTab(); }

  go(t: Tab) { this.tab.set(t); this.q = ''; void this.loadTab(); }

  private async loadTab() {
    this.error.set('');
    try {
      if (!this.parties().length) this.parties.set((await this.api.get<{ parties: Party[] }>('/parties')).parties);
      const t = this.tab();
      if (t === 'overview') {
        const [o, v] = await Promise.all([this.api.get<Overview>('/admin/overview'), this.api.get<{ commit: string; short: string; deploymentId: string | null; env: string | null }>('/version')]);
        this.ov.set(o);
        this.ver.set(v);
      }
      if (t === 'leagues') this.leagues.set((await this.api.get<{ leagues: AdminLeague[] }>('/admin/leagues')).leagues);
      if (t === 'users') this.users.set((await this.api.get<{ users: AdminUser[] }>('/admin/users')).users);
    } catch (e) { this.error.set(e instanceof ApiError ? e.message : 'Error de red'); }
  }

  pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
  fmt = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
  avgMembers = (o: Overview) => this.fmt(o.counts.leagues ? o.counts.memberships / o.counts.leagues : 0);
  plan = (p: Plan) => describePlan(p, this.parties());

  avgRows = computed(() => {
    const o = this.ov();
    if (!o) return [];
    const rows = this.parties().filter((p) => o.avgSeats[p.id]?.max > 0).map((p) => ({ id: p.id, name: p.shortName, color: partyColor(p), ...o.avgSeats[p.id] }));
    const top = Math.max(1, ...rows.map((r) => r.max));
    return rows.sort((a, b) => b.avg - a.avg)
      .map((r) => ({ ...r, avgPct: (r.avg / top) * 100, minPct: (r.min / top) * 100, maxPct: (r.max / top) * 100 }));
  });

  private match = (...fields: string[]) => {
    const q = this.query().trim().toLowerCase();
    return !q || fields.some((f) => f.toLowerCase().includes(q));
  };
  filteredLeagues = computed(() => (this.leagues() ?? []).filter((l) => this.match(l.name, l.inviteCode, l.owner.email, l.owner.displayName)));
  filteredUsers = computed(() => (this.users() ?? []).filter((u) => this.match(u.displayName, u.email, ...u.leagues)));

  // ── Resultados por CSV ──
  kind: Kind = 'seats';
  csv = '';
  busy = signal(false);
  ok = signal(false);
  done = signal(false);
  csvErrors = signal<string[]>([]);
  preview = signal('');
  placeholder = () => (this.kind === 'seats' ? 'party,seats\nPSOE,140\nPP,110\n…' : 'kind,candidate,supporters\ngovernment,PSOE,Vox|Otros');
  resetCsv() { this.ok.set(false); this.done.set(false); this.csvErrors.set([]); this.preview.set(''); }
  async file(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (f) { this.csv = await f.text(); this.resetCsv(); }
  }
  async send(dryRun: boolean) {
    this.busy.set(true);
    this.csvErrors.set([]);
    this.done.set(false);
    try {
      const r = await this.api.putCsv<any>(`/admin/results/${this.kind}${dryRun ? '?dryRun=1' : ''}`, this.csv);
      this.preview.set(JSON.stringify(r.seats ?? r.pact, null, 2));
      this.ok.set(dryRun);
      this.done.set(!dryRun);
    } catch (e) {
      this.ok.set(false);
      this.csvErrors.set(e instanceof ApiError ? (e.errors.length ? e.errors : [e.message]) : ['Error de red']);
    } finally { this.busy.set(false); }
  }
}
