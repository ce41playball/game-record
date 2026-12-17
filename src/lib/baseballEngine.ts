import type {
  BasesState,
  BatterStatsRow,
  BattingResultCode,
  CumulativeBatterStatsRow,
  GameDoc,
  GameStateSnapshot,
  HalfInning,
  PlateAppearanceDoc,
  PlayerSlot,
  TeamSide,
} from '../types/baseball';

export interface BattingResultOption {
  code: BattingResultCode;
  label: string;
  shortLabel: string;
  category: 'hit' | 'reach' | 'out';
  isHit: boolean;
  isAtBat: boolean;
}

export const BATTING_RESULTS: BattingResultOption[] = [
  { code: '1B', label: '一壘安打', shortLabel: '一安', category: 'hit', isHit: true, isAtBat: true },
  { code: '2B', label: '二壘安打', shortLabel: '二安', category: 'hit', isHit: true, isAtBat: true },
  { code: '3B', label: '三壘安打', shortLabel: '三安', category: 'hit', isHit: true, isAtBat: true },
  { code: 'HR', label: '全壘打', shortLabel: '全壘打', category: 'hit', isHit: true, isAtBat: true },

  { code: 'BB', label: '四壞球', shortLabel: '四壞', category: 'reach', isHit: false, isAtBat: false },
  { code: 'E', label: '失誤上壘', shortLabel: '失誤', category: 'reach', isHit: false, isAtBat: true },
  { code: 'FC', label: '野手選擇', shortLabel: '野選', category: 'reach', isHit: false, isAtBat: true },
  { code: 'HBP', label: '觸身球', shortLabel: '觸身', category: 'reach', isHit: false, isAtBat: false },
  { code: 'IBB', label: '故意四壞', shortLabel: '故四', category: 'reach', isHit: false, isAtBat: false },

  { code: 'SO', label: '三振出局', shortLabel: '三振', category: 'out', isHit: false, isAtBat: true },
  { code: 'GO', label: '滾地出局', shortLabel: '滾地', category: 'out', isHit: false, isAtBat: true },
  { code: 'FO', label: '飛球出局', shortLabel: '飛球', category: 'out', isHit: false, isAtBat: true },
  { code: 'DP', label: '雙殺打', shortLabel: '雙殺', category: 'out', isHit: false, isAtBat: true },
  { code: 'SF', label: '高飛犧牲', shortLabel: '高飛犧', category: 'out', isHit: false, isAtBat: false },
  { code: 'SH', label: '犧牲觸擊', shortLabel: '觸擊犧', category: 'out', isHit: false, isAtBat: false },
];

export const RESULT_META_MAP: Record<BattingResultCode, BattingResultOption> = Object.fromEntries(
  BATTING_RESULTS.map((r) => [r.code, r])
) as Record<BattingResultCode, BattingResultOption>;

export const CHINESE_INNING_LABELS = [
  '一局',
  '二局',
  '三局',
  '四局',
  '五局',
  '六局',
  '七局',
  '八局',
  '九局',
  '十局',
  '十一局',
  '十二局',
];

export function formatInningLabel(inning: number): string {
  if (inning >= 1 && inning <= CHINESE_INNING_LABELS.length) {
    return CHINESE_INNING_LABELS[inning - 1];
  }
  return `第${inning}局`;
}

export function formatHalfInning(half: HalfInning): string {
  return half === 'top' ? '上半局' : '下半局';
}

export function formatBasesSummary(bases: BasesState): string {
  const occupied: string[] = [];
  if (bases.first) occupied.push('一壘');
  if (bases.second) occupied.push('二壘');
  if (bases.third) occupied.push('三壘');
  if (occupied.length === 0) return '壘上無人';
  if (occupied.length === 3) return '滿壘';
  return `${occupied.join(' · ')}有人`;
}

export function createDefaultLineup(teamPrefix: string): PlayerSlot[] {
  return Array.from({ length: 9 }, (_, i) => ({
    order: i + 1,
    name: `${teamPrefix} ${i + 1}棒`,
    number: String(i + 1),
    position: '',
  }));
}

export function createDefaultGameData(
  ownerId: string,
  awayTeamName = '客隊',
  homeTeamName = '主隊',
  title?: string,
  gameDate?: string,
  venue?: string
): Omit<GameDoc, 'id' | 'createdAt' | 'updatedAt'> {
  const cleanAway = awayTeamName.trim().slice(0, 40) || '客隊';
  const cleanHome = homeTeamName.trim().slice(0, 40) || '主隊';
  const cleanTitle = (title?.trim() || `${cleanAway} vs ${cleanHome}`).slice(0, 120);
  const cleanDate = (gameDate?.trim() || new Date().toISOString().slice(0, 10)).slice(0, 20);
  const cleanVenue = (venue?.trim() || '').slice(0, 80);

  return {
    ownerId,
    title: cleanTitle,
    status: 'in_progress',
    awayTeamName: cleanAway,
    homeTeamName: cleanHome,
    gameDate: cleanDate,
    venue: cleanVenue,
    awayLineup: createDefaultLineup(cleanAway),
    homeLineup: createDefaultLineup(cleanHome),
    awayInningScores: Array(9).fill(0),
    homeInningScores: Array(9).fill(0),
    inning: 1,
    half: 'top',
    outs: 0,
    bases: { first: false, second: false, third: false },
    awayBatterIndex: 0,
    homeBatterIndex: 0,
    paCount: 0,
  };
}

export interface SuggestedPlayOutcome {
  rbi: number;
  runsScored: number;
  outsRecorded: number;
  basesAfter: BasesState;
}

/**
 * Predicts realistic default RBI, runs scored, outs recorded, and post-play base occupancy
 * based on the chosen batting result and current base/out state.
 * Scorers can override every single field in Block 4 before confirming.
 */
export function suggestPlayOutcome(
  result: BattingResultCode,
  currentBases: BasesState,
  currentOuts: number
): SuggestedPlayOutcome {
  const runnersOnCount =
    (currentBases.first ? 1 : 0) +
    (currentBases.second ? 1 : 0) +
    (currentBases.third ? 1 : 0);

  const remainingOuts = Math.max(1, 3 - currentOuts);

  switch (result) {
    case '1B': {
      // Single: batter to 1B, runners advance 1 base (3B scores)
      const runs = currentBases.third ? 1 : 0;
      return {
        rbi: runs,
        runsScored: runs,
        outsRecorded: 0,
        basesAfter: {
          first: true,
          second: currentBases.first,
          third: currentBases.second,
        },
      };
    }
    case '2B': {
      // Double: batter to 2B, 2B & 3B score, 1B to 3B
      const runs = (currentBases.second ? 1 : 0) + (currentBases.third ? 1 : 0);
      return {
        rbi: runs,
        runsScored: runs,
        outsRecorded: 0,
        basesAfter: {
          first: false,
          second: true,
          third: currentBases.first,
        },
      };
    }
    case '3B': {
      // Triple: all runners score, batter on 3B
      return {
        rbi: runnersOnCount,
        runsScored: runnersOnCount,
        outsRecorded: 0,
        basesAfter: {
          first: false,
          second: false,
          third: true,
        },
      };
    }
    case 'HR': {
      // Home Run: batter + all runners score, bases clear
      const total = runnersOnCount + 1;
      return {
        rbi: total,
        runsScored: total,
        outsRecorded: 0,
        basesAfter: {
          first: false,
          second: false,
          third: false,
        },
      };
    }
    case 'BB':
    case 'IBB':
    case 'HBP': {
      // Walk / HBP: force advance only
      const loaded = currentBases.first && currentBases.second && currentBases.third;
      const runs = loaded ? 1 : 0;
      return {
        rbi: runs,
        runsScored: runs,
        outsRecorded: 0,
        basesAfter: {
          first: true,
          second: currentBases.first || currentBases.second,
          third: (currentBases.first && currentBases.second) || currentBases.third,
        },
      };
    }
    case 'E': {
      // Reached on error: batter to 1B, runners advance 1 base, 0 RBI
      const runs = currentBases.third ? 1 : 0;
      return {
        rbi: 0,
        runsScored: runs,
        outsRecorded: 0,
        basesAfter: {
          first: true,
          second: currentBases.first,
          third: currentBases.second,
        },
      };
    }
    case 'FC': {
      // Fielder's choice: batter to 1B, 1 out recorded on lead runner
      return {
        rbi: 0,
        runsScored: 0,
        outsRecorded: Math.min(1, remainingOuts),
        basesAfter: {
          first: true,
          second: currentBases.second && !currentBases.first ? true : false,
          third: currentBases.third,
        },
      };
    }
    case 'SF': {
      // Sac fly: 1 out, runner on 3B scores if < 2 outs
      const canScore = currentBases.third && currentOuts < 2 ? 1 : 0;
      return {
        rbi: canScore,
        runsScored: canScore,
        outsRecorded: Math.min(1, remainingOuts),
        basesAfter: {
          first: currentBases.first,
          second: currentBases.second,
          third: canScore ? false : currentBases.third,
        },
      };
    }
    case 'SH': {
      // Sac bunt: 1 out, runners advance 1 base
      const runs = currentBases.third && currentOuts < 2 ? 1 : 0;
      return {
        rbi: runs,
        runsScored: runs,
        outsRecorded: Math.min(1, remainingOuts),
        basesAfter: {
          first: false,
          second: currentBases.first,
          third: currentBases.second,
        },
      };
    }
    case 'DP': {
      // Double play: 2 outs (capped by remainingOuts), clear lead runner
      const outs = Math.min(2, remainingOuts);
      return {
        rbi: 0,
        runsScored: 0,
        outsRecorded: outs,
        basesAfter: {
          first: false,
          second: currentBases.first ? false : currentBases.second,
          third: currentBases.third,
        },
      };
    }
    case 'SO':
    case 'GO':
    case 'FO':
    default: {
      return {
        rbi: 0,
        runsScored: 0,
        outsRecorded: Math.min(1, remainingOuts),
        basesAfter: { ...currentBases },
      };
    }
  }
}

export function extractStateSnapshot(game: GameDoc): GameStateSnapshot {
  return {
    inning: game.inning,
    half: game.half,
    outs: game.outs,
    bases: { ...game.bases },
    awayBatterIndex: game.awayBatterIndex,
    homeBatterIndex: game.homeBatterIndex,
    awayInningScores: [...game.awayInningScores],
    homeInningScores: [...game.homeInningScores],
    paCount: game.paCount,
  };
}

export interface ComputedPlayTransition {
  nextState: GameStateSnapshot;
  inningChanged: boolean;
  newHalfInningLabel: string;
}

/**
 * Computes the next game state after a plate appearance:
 * - Updates team inning scores
 * - Advances the batting team's batting order (1..9 wrapping)
 * - Adds outsRecorded; if total outs >= 3, automatically flips Top <-> Bottom (and increments inning on Bottom -> Top), clears bases, resets outs to 0
 */
export function computeNextGameState(
  game: GameDoc,
  runsScored: number,
  outsRecorded: number,
  basesAfter: BasesState
): ComputedPlayTransition {
  const activeSide: TeamSide = game.half === 'top' ? 'away' : 'home';

  const awayScores = [...game.awayInningScores];
  const homeScores = [...game.homeInningScores];
  while (awayScores.length < game.inning) awayScores.push(0);
  while (homeScores.length < game.inning) homeScores.push(0);

  if (activeSide === 'away') {
    awayScores[game.inning - 1] = (awayScores[game.inning - 1] || 0) + runsScored;
  } else {
    homeScores[game.inning - 1] = (homeScores[game.inning - 1] || 0) + runsScored;
  }

  const awayLen = Math.max(1, game.awayLineup.length);
  const homeLen = Math.max(1, game.homeLineup.length);
  const clampedAwayIdx = Math.min(game.awayBatterIndex, awayLen - 1);
  const clampedHomeIdx = Math.min(game.homeBatterIndex, homeLen - 1);
  const nextAwayBatter =
    activeSide === 'away' ? (clampedAwayIdx + 1) % awayLen : clampedAwayIdx;
  const nextHomeBatter =
    activeSide === 'home' ? (clampedHomeIdx + 1) % homeLen : clampedHomeIdx;

  const totalOuts = game.outs + outsRecorded;
  let nextInning = game.inning;
  let nextHalf: HalfInning = game.half;
  let nextOuts = totalOuts;
  let nextBases: BasesState = { ...basesAfter };
  let inningChanged = false;

  if (totalOuts >= 3) {
    inningChanged = true;
    nextOuts = 0;
    nextBases = { first: false, second: false, third: false };
    if (game.half === 'top') {
      nextHalf = 'bottom';
    } else {
      nextHalf = 'top';
      nextInning = Math.min(game.inning + 1, 20);
      while (awayScores.length < nextInning) awayScores.push(0);
      while (homeScores.length < nextInning) homeScores.push(0);
    }
  }

  return {
    nextState: {
      inning: nextInning,
      half: nextHalf,
      outs: nextOuts,
      bases: nextBases,
      awayBatterIndex: nextAwayBatter,
      homeBatterIndex: nextHomeBatter,
      awayInningScores: awayScores,
      homeInningScores: homeScores,
      paCount: game.paCount + 1,
    },
    inningChanged,
    newHalfInningLabel: `${formatInningLabel(nextInning)} ${formatHalfInning(nextHalf)}`,
  };
}

export function sumScores(scores: number[]): number {
  return scores.reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);
}

export interface BaseRunners {
  first: string | null;
  second: string | null;
  third: string | null;
}

export function advanceBaseRunners(
  prev: BaseRunners,
  result: BattingResultCode | null,
  batterName: string | null,
  nextBases: BasesState
): BaseRunners {
  let candFirst: string | null = prev.first;
  let candSecond: string | null = prev.second;
  let candThird: string | null = prev.third;
  const batterReached =
    result === '1B' ||
    result === '2B' ||
    result === '3B' ||
    result === 'BB' ||
    result === 'IBB' ||
    result === 'HBP' ||
    result === 'E' ||
    result === 'FC';

  switch (result) {
    case '1B':
    case 'E':
      candFirst = batterName;
      candSecond = prev.first;
      candThird = prev.second;
      break;
    case '2B':
      candFirst = null;
      candSecond = batterName;
      candThird = prev.first;
      break;
    case '3B':
      candFirst = null;
      candSecond = null;
      candThird = batterName;
      break;
    case 'HR':
      candFirst = null;
      candSecond = null;
      candThird = null;
      break;
    case 'BB':
    case 'IBB':
    case 'HBP':
      candFirst = batterName;
      candSecond = prev.first ?? prev.second;
      candThird = prev.first && prev.second ? prev.second : prev.third;
      break;
    case 'FC':
      candFirst = batterName;
      candSecond = prev.second && !prev.first ? prev.second : null;
      candThird = prev.third;
      break;
    case 'SF':
      candThird = null;
      break;
    case 'SH':
      candFirst = null;
      candSecond = prev.first;
      candThird = prev.second;
      break;
    case 'DP':
      candFirst = null;
      candSecond = prev.first ? null : prev.second;
      candThird = prev.third;
      break;
    default:
      break;
  }

  const out: BaseRunners = {
    first: nextBases.first ? candFirst : null,
    second: nextBases.second ? candSecond : null,
    third: nextBases.third ? candThird : null,
  };

  const placed = new Set(
    [out.first, out.second, out.third].filter((n): n is string => Boolean(n))
  );
  const pool: string[] = [
    prev.third,
    prev.second,
    prev.first,
    ...(batterReached ? [batterName] : []),
  ]
    .filter((n): n is string => Boolean(n))
    .filter((n) => !placed.has(n));

  const takeNext = (): string | null => (pool.length > 0 ? pool.shift()! : null);

  if (nextBases.third && !out.third) {
    out.third = takeNext();
  }
  if (nextBases.second && !out.second) {
    out.second = takeNext();
  }
  if (nextBases.first && !out.first) {
    out.first = takeNext();
  }

  return out;
}

export function inferCurrentBaseRunners(
  game: GameDoc,
  pas: PlateAppearanceDoc[]
): BaseRunners {
  const halfPas = pas.filter(
    (p) => p.inning === game.inning && p.half === game.half
  );
  const activeLineup = game.half === 'top' ? game.awayLineup : game.homeLineup;
  const resolvePinchRunnerName = (pa: PlateAppearanceDoc): string => {
    const slot = activeLineup[pa.battingOrder - 1];
    if (
      slot &&
      slot.position === '代跑' &&
      slot.enteredInning === game.inning &&
      slot.enteredAfterSeq !== undefined &&
      slot.enteredAfterSeq >= pa.seq
    ) {
      return slot.name;
    }
    return pa.batterName;
  };
  let runners: BaseRunners = { first: null, second: null, third: null };
  for (const pa of halfPas) {
    runners = advanceBaseRunners(
      runners,
      pa.result,
      resolvePinchRunnerName(pa),
      pa.basesAfter
    );
  }
  return {
    first: game.bases.first ? runners.first : null,
    second: game.bases.second ? runners.second : null,
    third: game.bases.third ? runners.third : null,
  };
}

export interface SlotPlayerPartition {
  name: string;
  number: string;
  position: string;
  isSubstitute: boolean;
  enteredInning?: number;
  enteredAfterSeq?: number;
  pas: PlateAppearanceDoc[];
}

export function partitionSlotPlateAppearances(
  player: PlayerSlot,
  slotPas: PlateAppearanceDoc[]
): SlotPlayerPartition[] {
  const prevList = player.previousPlayers ?? [];
  if (prevList.length === 0) {
    return [
      {
        name: player.name,
        number: player.number,
        position: player.position ?? '',
        isSubstitute: false,
        enteredInning: player.enteredInning,
        enteredAfterSeq: player.enteredAfterSeq,
        pas: slotPas,
      },
    ];
  }

  const entries: SlotPlayerPartition[] = [
    ...prevList.map((prev, idx) => ({
      name: prev.name,
      number: prev.number,
      position: prev.position ?? '',
      isSubstitute: idx > 0,
      enteredInning: prev.enteredInning,
      enteredAfterSeq: prev.enteredAfterSeq,
      pas: [] as PlateAppearanceDoc[],
    })),
    {
      name: player.name,
      number: player.number,
      position: player.position ?? '代打',
      isSubstitute: true,
      enteredInning: player.enteredInning,
      enteredAfterSeq: player.enteredAfterSeq,
      pas: [] as PlateAppearanceDoc[],
    },
  ];

  const isEligible = (entry: SlotPlayerPartition, pa: PlateAppearanceDoc) =>
    (entry.enteredAfterSeq === undefined || pa.seq > entry.enteredAfterSeq) &&
    (entry.enteredInning === undefined || pa.inning >= entry.enteredInning);

  for (const pa of slotPas) {
    let targetIdx = entries.findIndex(
      (e) =>
        isEligible(e, pa) &&
        e.name === pa.batterName &&
        e.number === pa.batterNumber
    );
    if (targetIdx === -1) {
      targetIdx = entries.findIndex((e) => isEligible(e, pa) && e.name === pa.batterName);
    }
    if (targetIdx === -1) {
      targetIdx = 0;
    }
    entries[targetIdx].pas.push(pa);
  }

  return entries;
}

function buildStatsRow(
  order: number,
  name: string,
  number: string,
  position: string,
  playerPas: PlateAppearanceDoc[],
  isSubstitute: boolean
): BatterStatsRow {
  let pa = 0;
  let ab = 0;
  let singles = 0;
  let doubles = 0;
  let triples = 0;
  let hr = 0;
  let rbi = 0;
  let r = 0;
  let bb = 0;
  let hbp = 0;
  let so = 0;
  let sf = 0;
  let sh = 0;
  let dp = 0;
  let errors = 0;

  for (const item of playerPas) {
    pa += 1;
    const meta = RESULT_META_MAP[item.result];
    if (meta?.isAtBat) ab += 1;
    rbi += item.rbi;
    if (item.result === 'HR') {
      r += 1;
    }

    switch (item.result) {
      case '1B':
        singles += 1;
        break;
      case '2B':
        doubles += 1;
        break;
      case '3B':
        triples += 1;
        break;
      case 'HR':
        hr += 1;
        break;
      case 'BB':
      case 'IBB':
        bb += 1;
        break;
      case 'HBP':
        hbp += 1;
        break;
      case 'SO':
        so += 1;
        break;
      case 'SF':
        sf += 1;
        break;
      case 'SH':
        sh += 1;
        break;
      case 'DP':
        dp += 1;
        break;
      case 'E':
        errors += 1;
        break;
    }
  }

  const h = singles + doubles + triples + hr;
  const tb = singles + doubles * 2 + triples * 3 + hr * 4;
  const avg = ab > 0 ? h / ab : 0;
  const obpDenom = ab + bb + hbp + sf;
  const obp = obpDenom > 0 ? (h + bb + hbp) / obpDenom : 0;
  const slg = ab > 0 ? tb / ab : 0;
  const ops = obp + slg;

  return {
    order,
    name,
    number,
    position,
    isSubstitute,
    pa,
    ab,
    h,
    singles,
    doubles,
    triples,
    hr,
    rbi,
    r,
    bb,
    hbp,
    so,
    sf,
    sh,
    dp,
    errors,
    avg,
    obp,
    slg,
    ops,
  };
}

export function computeTeamStats(
  lineup: PlayerSlot[],
  pas: PlateAppearanceDoc[],
  teamSide: TeamSide,
  options?: { includeSubstitutes?: boolean; currentBatterOnly?: boolean }
): { rows: BatterStatsRow[]; totals: BatterStatsRow } {
  const teamPas = pas.filter((p) => p.teamSide === teamSide);
  const rows: BatterStatsRow[] = [];

  for (const player of lineup) {
    const slotPas = teamPas.filter((p) => p.battingOrder === player.order);
    if (options?.includeSubstitutes) {
      const partitions = partitionSlotPlateAppearances(player, slotPas);
      for (const part of partitions) {
        rows.push(
          buildStatsRow(
            player.order,
            part.name,
            part.number,
            part.position,
            part.pas,
            part.isSubstitute
          )
        );
      }
    } else if (options?.currentBatterOnly && (player.previousPlayers?.length ?? 0) > 0) {
      const partitions = partitionSlotPlateAppearances(player, slotPas);
      const currentPart = partitions[partitions.length - 1];
      rows.push(
        buildStatsRow(
          player.order,
          currentPart.name,
          currentPart.number,
          currentPart.position,
          currentPart.pas,
          currentPart.isSubstitute
        )
      );
    } else {
      rows.push(
        buildStatsRow(
          player.order,
          player.name,
          player.number,
          player.position ?? '',
          slotPas,
          false
        )
      );
    }
  }

  const totals = rows.reduce<BatterStatsRow>(
    (acc, row) => ({
      order: 0,
      name: '團隊合計',
      number: '',
      position: '',
      pa: acc.pa + row.pa,
      ab: acc.ab + row.ab,
      h: acc.h + row.h,
      singles: acc.singles + row.singles,
      doubles: acc.doubles + row.doubles,
      triples: acc.triples + row.triples,
      hr: acc.hr + row.hr,
      rbi: acc.rbi + row.rbi,
      r: teamPas.reduce((s, p) => s + p.runsScored, 0),
      bb: acc.bb + row.bb,
      hbp: acc.hbp + row.hbp,
      so: acc.so + row.so,
      sf: acc.sf + row.sf,
      sh: acc.sh + row.sh,
      dp: acc.dp + row.dp,
      errors: acc.errors + row.errors,
      avg: 0,
      obp: 0,
      slg: 0,
      ops: 0,
    }),
    {
      order: 0,
      name: '團隊合計',
      number: '',
      position: '',
      pa: 0,
      ab: 0,
      h: 0,
      singles: 0,
      doubles: 0,
      triples: 0,
      hr: 0,
      rbi: 0,
      r: 0,
      bb: 0,
      hbp: 0,
      so: 0,
      sf: 0,
      sh: 0,
      dp: 0,
      errors: 0,
      avg: 0,
      obp: 0,
      slg: 0,
      ops: 0,
    }
  );

  const totalTb =
    totals.singles + totals.doubles * 2 + totals.triples * 3 + totals.hr * 4;
  totals.avg = totals.ab > 0 ? totals.h / totals.ab : 0;
  const totalObpDenom = totals.ab + totals.bb + totals.hbp + totals.sf;
  totals.obp =
    totalObpDenom > 0 ? (totals.h + totals.bb + totals.hbp) / totalObpDenom : 0;
  totals.slg = totals.ab > 0 ? totalTb / totals.ab : 0;
  totals.ops = totals.obp + totals.slg;

  return { rows, totals };
}

export function formatAvg(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '.000';
  if (val >= 1) return val.toFixed(3);
  return val.toFixed(3).replace(/^0/, '');
}

export function formatPaShortResult(pa: PlateAppearanceDoc): string {
  const dir = pa.hitDirection ?? '';
  switch (pa.result) {
    case '1B':
      return dir ? `${dir}安` : '一安';
    case '2B':
      return dir ? `${dir}２` : '二安';
    case '3B':
      return dir ? `${dir}３` : '三安';
    case 'HR':
      return dir ? `${dir}全` : '全壘';
    case 'BB':
      return '四壞';
    case 'IBB':
      return '故四';
    case 'HBP':
      return '觸身';
    case 'E':
      return dir ? `${dir}失` : '失誤';
    case 'FC':
      return dir ? `${dir}野` : '野選';
    case 'SO':
      return '三振';
    case 'GO':
      return dir ? `${dir}滾` : '滾地';
    case 'FO':
      if (pa.hitType === '平飛') {
        return dir ? `${dir}平` : '平飛';
      }
      return dir ? `${dir}飛` : '飛球';
    case 'SF':
    case 'SH':
      return dir ? `${dir}犧` : '犧';
    case 'DP':
      return dir ? `${dir}雙` : '雙殺';
    default:
      return pa.result;
  }
}

export interface CumulativeStatsResult {
  rows: CumulativeBatterStatsRow[];
  totals: CumulativeBatterStatsRow;
  gameCountWithPas: number;
  totalPas: number;
  teamOptions: string[];
}

export function computeCumulativeBattingStats(
  games: GameDoc[],
  pasByGame: Record<string, PlateAppearanceDoc[]>,
  teamFilter = 'ALL'
): CumulativeStatsResult {
  const teamOptionsSet = new Set<string>();
  const gameIdsWithFilteredPas = new Set<string>();
  const filteredPasAll: PlateAppearanceDoc[] = [];

  const playerMap = new Map<
    string,
    {
      name: string;
      numbers: string[];
      teams: Set<string>;
      gameIds: Set<string>;
      pas: PlateAppearanceDoc[];
    }
  >();

  const runsMap = new Map<string, number>();

  for (const game of games) {
    const gamePas = pasByGame[game.id] ?? [];
    for (const pa of gamePas) {
      const teamName =
        (pa.teamSide === 'away' ? game.awayTeamName : game.homeTeamName).trim() ||
        (pa.teamSide === 'away' ? '客隊' : '主隊');
      teamOptionsSet.add(teamName);

      if (teamFilter !== 'ALL' && teamName !== teamFilter) {
        continue;
      }

      gameIdsWithFilteredPas.add(game.id);
      filteredPasAll.push(pa);

      const batterKey = pa.batterName.trim() || `${pa.battingOrder}棒`;
      let entry = playerMap.get(batterKey);
      if (!entry) {
        entry = {
          name: batterKey,
          numbers: [],
          teams: new Set<string>(),
          gameIds: new Set<string>(),
          pas: [],
        };
        playerMap.set(batterKey, entry);
      }
      const cleanNum = (pa.batterNumber || '').trim();
      if (cleanNum && !entry.numbers.includes(cleanNum)) {
        entry.numbers.push(cleanNum);
      }
      entry.teams.add(teamName);
      entry.gameIds.add(game.id);
      entry.pas.push(pa);

      if (Array.isArray(pa.scoredRunners) && pa.scoredRunners.length > 0) {
        for (const rawScorer of pa.scoredRunners) {
          const scorerName = typeof rawScorer === 'string' ? rawScorer.trim() : '';
          if (!scorerName) continue;
          runsMap.set(scorerName, (runsMap.get(scorerName) ?? 0) + 1);
          if (
            scorerName !== '一壘跑者' &&
            scorerName !== '二壘跑者' &&
            scorerName !== '三壘跑者'
          ) {
            let scorerEntry = playerMap.get(scorerName);
            if (!scorerEntry) {
              scorerEntry = {
                name: scorerName,
                numbers: [],
                teams: new Set<string>(),
                gameIds: new Set<string>(),
                pas: [],
              };
              playerMap.set(scorerName, scorerEntry);
            }
            scorerEntry.teams.add(teamName);
            scorerEntry.gameIds.add(game.id);
          }
        }
      } else if (pa.result === 'HR') {
        runsMap.set(batterKey, (runsMap.get(batterKey) ?? 0) + 1);
      }
    }
  }

  const rows: CumulativeBatterStatsRow[] = Array.from(playerMap.values()).map((entry) => {
    const base = buildStatsRow(
      0,
      entry.name,
      entry.numbers[entry.numbers.length - 1] ?? '',
      '',
      entry.pas,
      false
    );
    return {
      ...base,
      r: runsMap.get(entry.name) ?? 0,
      games: entry.gameIds.size,
      teamNames: Array.from(entry.teams),
    };
  });

  const totals = rows.reduce<CumulativeBatterStatsRow>(
    (acc, row) => ({
      order: 0,
      name: '全部合計',
      number: '',
      position: '',
      games: gameIdsWithFilteredPas.size,
      teamNames: [],
      pa: acc.pa + row.pa,
      ab: acc.ab + row.ab,
      h: acc.h + row.h,
      singles: acc.singles + row.singles,
      doubles: acc.doubles + row.doubles,
      triples: acc.triples + row.triples,
      hr: acc.hr + row.hr,
      rbi: acc.rbi + row.rbi,
      r: filteredPasAll.reduce((s, p) => s + p.runsScored, 0),
      bb: acc.bb + row.bb,
      hbp: acc.hbp + row.hbp,
      so: acc.so + row.so,
      sf: acc.sf + row.sf,
      sh: acc.sh + row.sh,
      dp: acc.dp + row.dp,
      errors: acc.errors + row.errors,
      avg: 0,
      obp: 0,
      slg: 0,
      ops: 0,
    }),
    {
      order: 0,
      name: '全部合計',
      number: '',
      position: '',
      games: gameIdsWithFilteredPas.size,
      teamNames: [],
      pa: 0,
      ab: 0,
      h: 0,
      singles: 0,
      doubles: 0,
      triples: 0,
      hr: 0,
      rbi: 0,
      r: 0,
      bb: 0,
      hbp: 0,
      so: 0,
      sf: 0,
      sh: 0,
      dp: 0,
      errors: 0,
      avg: 0,
      obp: 0,
      slg: 0,
      ops: 0,
    }
  );

  const totalTb =
    totals.singles + totals.doubles * 2 + totals.triples * 3 + totals.hr * 4;
  totals.avg = totals.ab > 0 ? totals.h / totals.ab : 0;
  const totalObpDenom = totals.ab + totals.bb + totals.hbp + totals.sf;
  totals.obp =
    totalObpDenom > 0 ? (totals.h + totals.bb + totals.hbp) / totalObpDenom : 0;
  totals.slg = totals.ab > 0 ? totalTb / totals.ab : 0;
  totals.ops = totals.obp + totals.slg;

  const teamOptions = Array.from(teamOptionsSet).sort((a, b) =>
    a.localeCompare(b, 'zh-Hant')
  );

  return {
    rows,
    totals,
    gameCountWithPas: gameIdsWithFilteredPas.size,
    totalPas: filteredPasAll.length,
    teamOptions,
  };
}
