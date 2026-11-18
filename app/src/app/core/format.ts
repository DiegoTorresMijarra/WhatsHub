const fmt = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
});
/** Siempre en hora peninsular, vea la fecha quien la vea. */
export const madridTime = (iso: string | undefined | null) => (iso ? `${fmt.format(new Date(iso))} (hora peninsular)` : '');
