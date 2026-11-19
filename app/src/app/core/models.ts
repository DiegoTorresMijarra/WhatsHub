export type { Party, Plan, Prediction, Score } from '@shared/types';

export interface Config { closesAt: string; closed: boolean; now: string; captchaSiteKey?: string | null; contactEmail?: string | null }
export interface LeagueSummary { id: string; name: string; inviteCode: string; memberCount: number; isOwner: boolean; publicPredictions: boolean }
export interface Member {
  userId: string; displayName: string; hasPrediction: boolean; votedPartyId: string | null;
  seats?: number; pact?: number; total?: number; position?: number;
}
export interface LeagueView {
  league: { id: string; name: string; inviteCode: string; publicPredictions: boolean; isOwner: boolean };
  closed: boolean; closesAt: string;
  resultsLoaded?: { seats: boolean; pact: boolean };
  members: Member[];
}
