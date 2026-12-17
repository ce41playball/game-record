export type HalfInning = 'top' | 'bottom';
export type TeamSide = 'away' | 'home';
export type GameStatus = 'in_progress' | 'completed';

export type BattingResultCode =
  | '1B'
  | '2B'
  | '3B'
  | 'HR'
  | 'BB'
  | 'IBB'
  | 'HBP'
  | 'E'
  | 'FC'
  | 'SO'
  | 'GO'
  | 'FO'
  | 'SF'
  | 'SH'
  | 'DP';

export interface PlayerHistoryEntry {
  name: string;
  number: string;
  position?: string;
  enteredInning?: number;
  enteredAfterSeq?: number;
}

export interface PlayerSlot {
  order: number; // 1..30
  name: string;
  number: string;
  position?: string;
  enteredInning?: number;
  enteredAfterSeq?: number;
  previousPlayers?: PlayerHistoryEntry[];
}

export interface BasesState {
  first: boolean;
  second: boolean;
  third: boolean;
}

export interface GameStateSnapshot {
  inning: number;
  half: HalfInning;
  outs: number;
  bases: BasesState;
  awayBatterIndex: number;
  homeBatterIndex: number;
  awayInningScores: number[];
  homeInningScores: number[];
  paCount: number;
}

export interface GameDoc extends GameStateSnapshot {
  id: string;
  ownerId: string;
  title: string;
  status: GameStatus;
  awayTeamName: string;
  homeTeamName: string;
  gameDate?: string;
  venue?: string;
  awayLineup: PlayerSlot[];
  homeLineup: PlayerSlot[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type HitDirection = '投' | '捕' | '一' | '二' | '三' | '遊' | '左' | '中' | '右';
export type HitType = '滾地' | '平飛' | '高飛';

export interface PlateAppearanceDoc {
  id: string;
  ownerId: string;
  gameId: string;
  seq: number;
  inning: number;
  half: HalfInning;
  teamSide: TeamSide;
  battingOrder: number;
  batterName: string;
  batterNumber: string;
  result: BattingResultCode;
  hitDirection?: HitDirection;
  hitType?: HitType;
  rbi: number;
  runsScored: number;
  scoredRunners?: string[];
  outsRecorded: number;
  basesAfter: BasesState;
  inningChanged: boolean;
  prevState: GameStateSnapshot;
  createdAt?: unknown;
}

export interface BatterStatsRow {
  order: number;
  name: string;
  number: string;
  position?: string;
  isSubstitute?: boolean;
  pa: number;
  ab: number;
  h: number;
  singles: number;
  doubles: number;
  triples: number;
  hr: number;
  rbi: number;
  r: number;
  bb: number;
  hbp: number;
  so: number;
  sf: number;
  sh: number;
  dp: number;
  errors: number;
  avg: number;
  obp: number;
  slg: number;
  ops: number;
}

export interface CumulativeBatterStatsRow extends BatterStatsRow {
  games: number;
  teamNames: string[];
}

export interface RosterPlayerDoc {
  id: string;
  ownerId: string;
  name: string;
  number: string;
  defaultPosition: string;
  teamName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
