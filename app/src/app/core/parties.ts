import type { Party, Plan } from './models';

/** Colores identificativos (tono algo apagado para encajar en la paleta). La BD puede sobrescribirlos. */
const COLORS: Record<string, string> = {
  psoe: '#d8352a', pp: '#2a7fc4', vox: '#5aa83a', 'frente-amplio': '#c2367a', 'erc-podemos': '#e89a2c',
  'eh-bildu': '#2fa59a', compromis: '#d9772b', 'adelante-andalucia': '#3d8f5a', salf: '#6f5aa6', junts: '#1fb3b0',
  podemos: '#6b3a78', bng: '#7fb2d8', 'eaj-pnv': '#2f7a3d', upc: '#8a6d3b', 'ara-mes': '#c6a23a', 'cc-pc': '#e2c043',
  otros: '#b9b4a8',
};
export const partyColor = (p: Pick<Party, 'id' | 'color'>) => p.color || COLORS[p.id] || '#9aa0ad';

/** Orden aproximado izquierda → derecha para el hemiciclo. Los desconocidos van al centro. */
const SPECTRUM = [
  'eh-bildu', 'bng', 'podemos', 'erc-podemos', 'frente-amplio', 'compromis', 'adelante-andalucia', 'ara-mes',
  'psoe', 'eaj-pnv', 'junts', 'cc-pc', 'upc', 'otros', 'pp', 'salf', 'vox',
];
export function bySpectrum(parties: Party[]): Party[] {
  const pos = (p: Party) => { const i = SPECTRUM.indexOf(p.id); return i < 0 ? SPECTRUM.indexOf('otros') - 0.5 : i; };
  return [...parties].sort((a, b) => pos(a) - pos(b));
}

export function shortName(parties: Party[], id: string) {
  return parties.find((p) => p.id === id)?.shortName ?? id;
}

/** Texto de un plan: «PSOE + Frente Amplio, ERC-Podemos» o «Repetición electoral». */
export function describePlan(plan: Plan, parties: Party[]): { title: string; detail: string } {
  if (plan.kind === 'repeat') return { title: 'Repetición electoral', detail: 'Sin investidura: se vuelven a convocar elecciones' };
  if (!plan.candidate) return { title: 'Sin definir', detail: 'Elige candidato y apoyos' };
  const others = [...new Set(plan.supporters)].filter((s) => s !== plan.candidate).map((s) => shortName(parties, s));
  return {
    title: `Gobierno de ${shortName(parties, plan.candidate)}`,
    detail: others.length ? `Con el apoyo de ${others.join(', ')}` : 'En solitario',
  };
}

/** Escaños del bloque (candidato + apoyos) según un reparto. */
export function blockSeats(plan: Plan, seats: Record<string, number>): number {
  if (plan.kind === 'repeat') return 0;
  return [...new Set([plan.candidate, ...plan.supporters])].reduce((s, id) => s + (seats[id] ?? 0), 0);
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
