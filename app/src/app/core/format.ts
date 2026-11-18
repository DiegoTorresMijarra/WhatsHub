const fmt = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
});
const fmtShort = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});
/** Siempre en hora peninsular, vea la fecha quien la vea. */
export const madridTime = (iso: string | undefined | null) => (iso ? `${fmt.format(new Date(iso))} (hora peninsular)` : '');
export const shortTime = (iso: string | undefined | null) => (iso ? fmtShort.format(new Date(iso)) : '—');

/** «3 d 4 h», «5 h 12 min», «12 min». */
export function countdown(toIso: string, nowMs = Date.now()): string {
  const ms = new Date(toIso).getTime() - nowMs;
  if (ms <= 0) return '0 min';
  const m = Math.floor(ms / 60_000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${mm} min`;
  return `${mm} min`;
}
