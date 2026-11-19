import { TOTAL_SEATS } from '@shared/scoring.config';
import { Party } from './models';

/** Plantillas para no partir de cero en el reparto de escaños. */
export interface SeatTemplate { id: string; label: string; hint: string; seats: (parties: Party[]) => Record<string, number> }

/**
 * Congreso salido del 23J (2023) llevado a la lista de partidos actual.
 * Sumar (31) se reparte: Compromís 2, Podemos 4 y el resto (25) a Frente Amplio; ERC (7) → ERC-Podemos;
 * CC (1) → CC-PC; UPN (1) → Otros.
 */
const RESULTS_2023: Record<string, number> = {
  pp: 137, psoe: 121, vox: 33, 'frente-amplio': 25, 'erc-podemos': 7, junts: 7, 'eh-bildu': 6,
  'eaj-pnv': 5, podemos: 4, compromis: 2, bng: 1, 'cc-pc': 1, otros: 1,
};

/**
 * Aproximación a escaños desde la estimación de voto del CIS: D'Hondt sobre 350 con el % de cada partido
 * (sin «Otros»). Es orientativa: el reparto real es provincia a provincia.
 */
export function dhondt(votes: Record<string, number>, seats = TOTAL_SEATS): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(Object.keys(votes).map((k) => [k, 0]));
  for (let i = 0; i < seats; i++) {
    let best = '', q = -1;
    for (const [k, v] of Object.entries(votes)) { const x = v / (out[k] + 1); if (x > q) { q = x; best = k; } }
    if (!best) break;
    out[best]++;
  }
  return out;
}

const complete = (parties: Party[], seats: Record<string, number>) =>
  Object.fromEntries(parties.map((p) => [p.id, seats[p.id] ?? 0]));

export const TEMPLATES: SeatTemplate[] = [
  { id: 'r2023', label: 'Resultados 2023', hint: 'El Congreso actual (23J) con los partidos de hoy',
    seats: (parties) => complete(parties, RESULTS_2023) },
  { id: 'cis', label: 'Estimación CIS', hint: '% de voto del CIS convertido a escaños (aprox.)',
    seats: (parties) => complete(parties, dhondt(Object.fromEntries(parties.filter((p) => !p.isOther && p.cisPct).map((p) => [p.id, p.cisPct!])))) },
];
