export type PartyId = string;

export interface Party {
  id: PartyId;
  shortName: string;
  name: string;
  candidate: string | null;
  cisPct: number;
  color?: string | null;
  isOther: boolean;
}

/** escaños por partido (incluye la fila "Otros"). */
export type SeatMap = Record<PartyId, number>;

export type Plan =
  | { kind: 'repeat' }
  | { kind: 'government'; candidate: PartyId; supporters: PartyId[] };

export interface Prediction {
  seats: SeatMap;
  planA: Plan;
  planB: Plan;
}

export interface Results {
  seats: SeatMap | null;
  pact: Plan | null;
}

export interface Score {
  seats: number;
  pact: number;
  total: number;
}
