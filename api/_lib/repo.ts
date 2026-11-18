import type { Plan, Party, Prediction, Results, SeatMap } from '../../shared/types';
import type { Db, Q } from './db';
import { DEFAULT_CLOSES_AT } from '../../shared/scoring.config';

export async function getClosesAt(db: Db): Promise<Date> {
  const r = await db.query('SELECT value FROM settings WHERE key = $1', ['closes_at']);
  return new Date(r[0]?.value ?? DEFAULT_CLOSES_AT);
}

export async function getParties(db: Db): Promise<Party[]> {
  const rows = await db.query('SELECT * FROM parties ORDER BY sort, short_name');
  return rows.map((r) => ({
    id: r.id, shortName: r.short_name, name: r.name, candidate: r.candidate,
    cisPct: Number(r.cis_pct), isOther: r.is_other, color: r.color ?? null,
  }));
}

/** Carga porras completas de varios usuarios. */
export async function loadPredictions(db: Db, userIds: string[]): Promise<Map<string, Prediction>> {
  const out = new Map<string, Prediction>();
  if (userIds.length === 0) return out;
  const [preds, seats, plans, sups] = await Promise.all([
    db.query('SELECT user_id FROM predictions WHERE user_id = ANY($1::uuid[])', [userIds]),
    db.query('SELECT user_id, party_id, seats FROM prediction_seats WHERE user_id = ANY($1::uuid[])', [userIds]),
    db.query('SELECT user_id, slot, kind, candidate_party_id FROM prediction_plans WHERE user_id = ANY($1::uuid[])', [userIds]),
    db.query('SELECT user_id, slot, party_id FROM prediction_plan_supporters WHERE user_id = ANY($1::uuid[])', [userIds]),
  ]);
  const repeat: Plan = { kind: 'repeat' };
  for (const p of preds) out.set(p.user_id, { seats: {}, planA: repeat, planB: repeat });
  for (const s of seats) out.get(s.user_id)!.seats[s.party_id] = s.seats;
  for (const p of plans) {
    const pr = out.get(p.user_id)!;
    const plan: Plan = p.kind === 'repeat' ? { kind: 'repeat' }
      : { kind: 'government', candidate: p.candidate_party_id, supporters: [] };
    if (p.slot === 'A') pr.planA = plan; else pr.planB = plan;
  }
  for (const s of sups) {
    const pr = out.get(s.user_id)!;
    const plan = s.slot === 'A' ? pr.planA : pr.planB;
    if (plan.kind === 'government') plan.supporters.push(s.party_id);
  }
  return out;
}

export function savePredictionQueries(userId: string, pred: Prediction, now: Date): Q[] {
  const qs: Q[] = [
    { text: `INSERT INTO predictions(user_id, updated_at) VALUES ($1,$2)
             ON CONFLICT (user_id) DO UPDATE SET updated_at = EXCLUDED.updated_at`, params: [userId, now.toISOString()] },
    { text: 'DELETE FROM prediction_seats WHERE user_id = $1', params: [userId] },
    { text: 'DELETE FROM prediction_plans WHERE user_id = $1', params: [userId] }, // cascada a apoyos
  ];
  for (const [partyId, seats] of Object.entries(pred.seats)) {
    qs.push({ text: 'INSERT INTO prediction_seats(user_id, party_id, seats) VALUES ($1,$2,$3)', params: [userId, partyId, seats] });
  }
  for (const [slot, plan] of [['A', pred.planA], ['B', pred.planB]] as const) {
    qs.push({
      text: 'INSERT INTO prediction_plans(user_id, slot, kind, candidate_party_id) VALUES ($1,$2,$3,$4)',
      params: [userId, slot, plan.kind, plan.kind === 'government' ? plan.candidate : null],
    });
    if (plan.kind === 'government') {
      for (const s of new Set([plan.candidate, ...plan.supporters])) {
        qs.push({ text: 'INSERT INTO prediction_plan_supporters(user_id, slot, party_id) VALUES ($1,$2,$3)', params: [userId, slot, s] });
      }
    }
  }
  return qs;
}

export async function loadResults(db: Db): Promise<Results> {
  const [seatRows, pactRows] = await Promise.all([
    db.query('SELECT party_id, seats FROM results_seats'),
    db.query('SELECT kind, candidate_party_id, supporters FROM results_pact WHERE id = 1'),
  ]);
  const seats: SeatMap | null = seatRows.length ? Object.fromEntries(seatRows.map((r) => [r.party_id, r.seats])) : null;
  const p = pactRows[0];
  const pact: Plan | null = !p ? null
    : p.kind === 'repeat' ? { kind: 'repeat' }
    : { kind: 'government', candidate: p.candidate_party_id, supporters: p.supporters };
  return { seats, pact };
}
