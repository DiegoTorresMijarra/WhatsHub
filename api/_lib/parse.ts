import type { Plan, Prediction } from '../../shared/types';
import { HttpError } from './http';

function parsePlan(v: any, label: string): Plan {
  if (!v || typeof v !== 'object') throw new HttpError(400, `${label} inválido`);
  if (v.kind === 'repeat') return { kind: 'repeat' };
  if (v.kind === 'government' && typeof v.candidate === 'string' && Array.isArray(v.supporters)
      && v.supporters.every((s: unknown) => typeof s === 'string')) {
    return { kind: 'government', candidate: v.candidate, supporters: [...new Set<string>(v.supporters)] };
  }
  throw new HttpError(400, `${label} inválido`);
}

export function parsePrediction(body: any): Prediction {
  if (!body || typeof body.seats !== 'object' || body.seats === null || Array.isArray(body.seats)) {
    throw new HttpError(400, 'seats inválido');
  }
  return { seats: body.seats, planA: parsePlan(body.planA, 'Plan A'), planB: parsePlan(body.planB, 'Plan B') };
}
