export type { Party, Plan, Prediction, Score } from '@shared/types';

export interface Config { closesAt: string; closed: boolean; now: string }
export interface LeagueSummary { id: string; name: string; inviteCode: string; memberCount: number; isOwner: boolean }
export interface Member {
  userId: string; displayName: string; hasPrediction: boolean;
  seats?: number; pact?: number; total?: number; position?: number;
}
export interface LeagueView {
  league: { id: string; name: string; inviteCode: string };
  closed: boolean; closesAt: string;
  resultsLoaded?: { seats: boolean; pact: boolean };
  members: Member[];
}
