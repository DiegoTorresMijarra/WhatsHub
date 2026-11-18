import { SCORING } from './scoring.config';
import { plansEqual } from './validation';
import type { Prediction, Results, Score, SeatMap } from './types';

export function scoreSeats(pred: SeatMap, real: SeatMap): number {
  const ids = new Set([...Object.keys(pred), ...Object.keys(real)]);
  let diff = 0;
  let exact = 0;
  for (const id of ids) {
    const p = pred[id] ?? 0;
    const r = real[id] ?? 0;
    diff += Math.abs(p - r);
    if (p === r) exact++;
  }
  return Math.max(0, SCORING.seats.base - diff) + exact * SCORING.seats.exactBonusPerParty;
}

export function scorePact(pred: Prediction, real: Results['pact']): number {
  if (!real) return 0;
  const { points, planAFactor, planBFactor } = SCORING.pact;
  if (plansEqual(pred.planA, real)) return points * planAFactor;
  if (plansEqual(pred.planB, real)) return points * planBFactor;
  return 0;
}

export function scorePrediction(pred: Prediction, results: Results): Score {
  const seats = results.seats ? scoreSeats(pred.seats, results.seats) : 0;
  const pact = scorePact(pred, results.pact);
  return { seats, pact, total: seats + pact };
}

/** Ranking sin desempate: empatados comparten posición (1,2,2,4). */
export function rank<T extends { total: number }>(rows: T[]): (T & { position: number })[] {
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  return sorted.map((r, i) => ({
    ...r,
    position: i > 0 && sorted[i - 1].total === r.total ? 0 : i + 1,
  })).map((r, i, arr) => ({ ...r, position: r.position || arr[i - 1].position }));
}
