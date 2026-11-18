import { TOTAL_SEATS } from './scoring.config';
import type { Party, Plan, Prediction, SeatMap } from './types';

export function normalizePlan(p: Plan): string {
  if (p.kind === 'repeat') return 'repeat';
  const sup = new Set([...p.supporters, p.candidate]);
  return `gov:${p.candidate}:${[...sup].sort().join(',')}`;
}

export function plansEqual(a: Plan, b: Plan): boolean {
  return normalizePlan(a) === normalizePlan(b);
}

export function validateSeats(seats: SeatMap, parties: Party[]): string[] {
  const errors: string[] = [];
  const ids = new Set(parties.map((p) => p.id));
  for (const id of Object.keys(seats)) if (!ids.has(id)) errors.push(`Partido desconocido: ${id}`);
  let sum = 0;
  for (const p of parties) {
    const v = seats[p.id];
    if (v === undefined) { errors.push(`Falta ${p.shortName}`); continue; }
    if (!Number.isInteger(v) || v < 0 || v > TOTAL_SEATS) errors.push(`Escaños inválidos en ${p.shortName}`);
    else sum += v;
  }
  if (errors.length === 0 && sum !== TOTAL_SEATS) errors.push(`La suma debe ser ${TOTAL_SEATS} (es ${sum})`);
  return errors;
}

export function validatePlan(plan: Plan, parties: Party[], label: string): string[] {
  if (plan.kind === 'repeat') return [];
  const errors: string[] = [];
  const byId = new Map(parties.map((p) => [p.id, p]));
  const cand = byId.get(plan.candidate);
  if (!cand || cand.isOther) errors.push(`${label}: candidato inválido`);
  for (const s of plan.supporters) {
    const p = byId.get(s);
    if (!p || p.isOther) errors.push(`${label}: apoyo inválido (${s})`);
  }
  return errors;
}

export function validatePrediction(pred: Prediction, parties: Party[]): string[] {
  const errors = [
    ...validateSeats(pred.seats, parties),
    ...validatePlan(pred.planA, parties, 'Plan A'),
    ...validatePlan(pred.planB, parties, 'Plan B'),
  ];
  if (errors.length === 0 && plansEqual(pred.planA, pred.planB)) errors.push('Plan A y Plan B no pueden ser idénticos');
  return errors;
}
