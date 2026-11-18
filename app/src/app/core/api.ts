import { Injectable, inject } from '@angular/core';
import { AppUpdates } from './updates';

export class ApiError extends Error {
  constructor(public status: number, message: string, public errors: string[] = []) { super(message); }
}

@Injectable({ providedIn: 'root' })
export class Api {
  private updates = inject(AppUpdates);
  private async req<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
    const res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': raw ? 'text/csv' : 'application/json' },
      body: body === undefined ? undefined : raw ? (body as string) : JSON.stringify(body),
    });
    // Detector de versión: la API anuncia el commit desplegado en cada respuesta.
    this.updates.observe(res.headers.get('x-app-version'));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, data.error ?? 'Error de red', data.errors ?? []);
    return data as T;
  }
  get = <T>(p: string) => this.req<T>('GET', p);
  post = <T>(p: string, b: unknown = {}) => this.req<T>('POST', p, b);
  put = <T>(p: string, b: unknown) => this.req<T>('PUT', p, b);
  patch = <T>(p: string, b: unknown) => this.req<T>('PATCH', p, b);
  del = <T>(p: string) => this.req<T>('DELETE', p);
  putCsv = <T>(p: string, csv: string) => this.req<T>('PUT', p, csv, true);
}
