import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  computeNextGameState,
  createDefaultGameData,
  extractStateSnapshot,
} from './baseballEngine';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  BasesState,
  BattingResultCode,
  GameDoc,
  HalfInning,
  HitDirection,
  HitType,
  PlateAppearanceDoc,
  PlayerSlot,
  RosterPlayerDoc,
  TeamSide,
} from '../types/baseball';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function getTimestampMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (ts && typeof ts === 'object' && 'seconds' in ts) {
    const s = (ts as { seconds?: unknown }).seconds;
    if (typeof s === 'number') return s * 1000;
  }
  return 0;
}

function sanitizeLineup(lineup: PlayerSlot[]): PlayerSlot[] {
  return lineup.slice(0, 30).map((p, idx) => {
    const cleanPrev = Array.isArray(p.previousPlayers)
      ? p.previousPlayers.slice(0, 10).map((prev) => ({
          name: (prev.name || `${idx + 1}棒`).trim().slice(0, 40) || `${idx + 1}棒`,
          number: (prev.number || '').trim().slice(0, 10),
          position: (prev.position || '').trim().slice(0, 12),
          ...(typeof prev.enteredInning === 'number' && Number.isFinite(prev.enteredInning)
            ? { enteredInning: Math.max(1, Math.min(20, Math.trunc(prev.enteredInning))) }
            : {}),
          ...(typeof prev.enteredAfterSeq === 'number' && Number.isFinite(prev.enteredAfterSeq)
            ? { enteredAfterSeq: Math.max(0, Math.min(500, Math.trunc(prev.enteredAfterSeq))) }
            : {}),
        }))
      : [];
    return {
      order: idx + 1,
      name: (p.name || `${idx + 1}棒`).trim().slice(0, 40) || `${idx + 1}棒`,
      number: (p.number || '').trim().slice(0, 10),
      position: (p.position || '').trim().slice(0, 12),
      ...(typeof p.enteredInning === 'number' && Number.isFinite(p.enteredInning)
        ? { enteredInning: Math.max(1, Math.min(20, Math.trunc(p.enteredInning))) }
        : {}),
      ...(typeof p.enteredAfterSeq === 'number' && Number.isFinite(p.enteredAfterSeq)
        ? { enteredAfterSeq: Math.max(0, Math.min(500, Math.trunc(p.enteredAfterSeq))) }
        : {}),
      ...(cleanPrev.length > 0 ? { previousPlayers: cleanPrev } : {}),
    };
  });
}

export function subscribeUserGames(
  uid: string,
  onData: (games: GameDoc[]) => void
): () => void {
  const path = 'games';
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: GameDoc[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<GameDoc, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeGamePlateAppearances(
  uid: string,
  gameId: string,
  onData: (pas: PlateAppearanceDoc[]) => void
): () => void {
  const path = `games/${gameId}/plateAppearances`;
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PlateAppearanceDoc[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<PlateAppearanceDoc, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => a.seq - b.seq);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function fetchGamePlateAppearancesOnce(
  uid: string,
  gameId: string
): Promise<PlateAppearanceDoc[]> {
  const path = `games/${gameId}/plateAppearances`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));
  try {
    const snapshot = await getDocs(q);
    const list: PlateAppearanceDoc[] = snapshot.docs.map((d) => ({
      ...(d.data() as Omit<PlateAppearanceDoc, 'id'>),
      id: d.id,
    }));
    list.sort((a, b) => a.seq - b.seq);
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createNewGame(
  uid: string,
  awayTeamName: string,
  homeTeamName: string,
  title?: string,
  gameDate?: string,
  venue?: string
): Promise<string> {
  const gameId = makeSafeId('game');
  const path = `games/${gameId}`;
  const payload = {
    ...createDefaultGameData(uid, awayTeamName, homeTeamName, title, gameDate, venue),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'games', gameId), payload);
    return gameId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface RecordPlateAppearanceInput {
  game: GameDoc;
  uid: string;
  result: BattingResultCode;
  hitDirection?: HitDirection | null;
  hitType?: HitType | null;
  rbi: number;
  runsScored: number;
  scoredRunners?: string[];
  outsRecorded: number;
  basesAfter: BasesState;
}

export async function recordPlateAppearance({
  game,
  uid,
  result,
  hitDirection,
  hitType,
  rbi,
  runsScored,
  scoredRunners,
  outsRecorded,
  basesAfter,
}: RecordPlateAppearanceInput): Promise<{ inningChanged: boolean; newHalfInningLabel: string }> {
  const paId = makeSafeId('pa');
  const path = `games/${game.id}/plateAppearances/${paId}`;

  const activeSide: TeamSide = game.half === 'top' ? 'away' : 'home';
  const lineup = activeSide === 'away' ? game.awayLineup : game.homeLineup;
  const rawBatterIndex = activeSide === 'away' ? game.awayBatterIndex : game.homeBatterIndex;
  const batterIndex = Math.min(rawBatterIndex, Math.max(0, lineup.length - 1));
  const batter = lineup[batterIndex] ?? { order: batterIndex + 1, name: `${batterIndex + 1}棒`, number: '' };

  const cleanRbi = Math.max(0, Math.min(4, Math.trunc(rbi)));
  const cleanRuns = Math.max(0, Math.min(4, Math.trunc(runsScored)));
  const cleanOuts = Math.max(0, Math.min(3, Math.trunc(outsRecorded)));
  const cleanScoredRunners =
    cleanRuns > 0 && Array.isArray(scoredRunners)
      ? scoredRunners
          .map((n) => (typeof n === 'string' ? n.trim().slice(0, 40) : ''))
          .filter(Boolean)
          .slice(0, 4)
      : [];

  const prevState = extractStateSnapshot(game);
  const { nextState, inningChanged, newHalfInningLabel } = computeNextGameState(
    game,
    cleanRuns,
    cleanOuts,
    basesAfter
  );

  const paPayload = {
    ownerId: uid,
    gameId: game.id,
    seq: game.paCount + 1,
    inning: game.inning,
    half: game.half,
    teamSide: activeSide,
    battingOrder: batter.order,
    batterName: (batter.name || `${batter.order}棒`).slice(0, 40),
    batterNumber: (batter.number || '').slice(0, 10),
    result,
    ...(hitDirection ? { hitDirection } : {}),
    ...(hitType ? { hitType } : {}),
    rbi: cleanRbi,
    runsScored: cleanRuns,
    ...(cleanScoredRunners.length > 0 ? { scoredRunners: cleanScoredRunners } : {}),
    outsRecorded: cleanOuts,
    basesAfter: {
      first: Boolean(basesAfter.first),
      second: Boolean(basesAfter.second),
      third: Boolean(basesAfter.third),
    },
    inningChanged,
    prevState,
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'games', game.id, 'plateAppearances', paId), paPayload);
    batch.update(doc(db, 'games', game.id), {
      inning: nextState.inning,
      half: nextState.half,
      outs: nextState.outs,
      bases: nextState.bases,
      awayBatterIndex: nextState.awayBatterIndex,
      homeBatterIndex: nextState.homeBatterIndex,
      awayInningScores: nextState.awayInningScores,
      homeInningScores: nextState.homeInningScores,
      paCount: nextState.paCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { inningChanged, newHalfInningLabel };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function undoLastPlateAppearance(
  game: GameDoc,
  lastPa: PlateAppearanceDoc
): Promise<void> {
  const path = `games/${game.id}/plateAppearances/${lastPa.id}`;
  const ps = lastPa.prevState;

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'games', game.id, 'plateAppearances', lastPa.id));
    batch.update(doc(db, 'games', game.id), {
      inning: ps.inning,
      half: ps.half,
      outs: ps.outs,
      bases: ps.bases,
      awayBatterIndex: ps.awayBatterIndex,
      homeBatterIndex: ps.homeBatterIndex,
      awayInningScores: ps.awayInningScores,
      homeInningScores: ps.homeInningScores,
      paCount: ps.paCount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateGameTeamsAndLineups(
  gameId: string,
  title: string,
  awayTeamName: string,
  homeTeamName: string,
  awayLineup: PlayerSlot[],
  homeLineup: PlayerSlot[],
  gameDate?: string,
  venue?: string
): Promise<void> {
  const path = `games/${gameId}`;
  const cleanAway = awayTeamName.trim().slice(0, 40) || '客隊';
  const cleanHome = homeTeamName.trim().slice(0, 40) || '主隊';
  const cleanTitle = title.trim().slice(0, 120) || `${cleanAway} vs ${cleanHome}`;

  const updates: Record<string, unknown> = {
    title: cleanTitle,
    awayTeamName: cleanAway,
    homeTeamName: cleanHome,
    awayLineup: sanitizeLineup(awayLineup),
    homeLineup: sanitizeLineup(homeLineup),
    updatedAt: serverTimestamp(),
  };
  if (gameDate !== undefined) {
    updates.gameDate = gameDate.trim().slice(0, 20);
  }
  if (venue !== undefined) {
    updates.venue = venue.trim().slice(0, 80);
  }

  try {
    await updateDoc(doc(db, 'games', gameId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateManualInningState(
  game: GameDoc,
  inning: number,
  half: HalfInning,
  outs: number,
  bases: BasesState
): Promise<void> {
  const path = `games/${game.id}`;
  const cleanInning = Math.max(1, Math.min(20, Math.trunc(inning)));
  const cleanOuts = Math.max(0, Math.min(2, Math.trunc(outs)));

  const awayScores = [...game.awayInningScores];
  const homeScores = [...game.homeInningScores];
  while (awayScores.length < cleanInning) awayScores.push(0);
  while (homeScores.length < cleanInning) homeScores.push(0);

  try {
    await updateDoc(doc(db, 'games', game.id), {
      inning: cleanInning,
      half,
      outs: cleanOuts,
      bases: {
        first: Boolean(bases.first),
        second: Boolean(bases.second),
        third: Boolean(bases.third),
      },
      awayInningScores: awayScores,
      homeInningScores: homeScores,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeGame(gameId: string): Promise<void> {
  const path = `games/${gameId}`;
  try {
    await updateDoc(doc(db, 'games', gameId), {
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGameAndLogs(uid: string, gameId: string): Promise<void> {
  const paPath = `games/${gameId}/plateAppearances`;
  try {
    const q = query(collection(db, paPath), where('ownerId', '==', uid));
    const snapshot = await getDocs(q);
    const docs = snapshot.docs;

    // Delete in batches of <= 400; final batch deletes parent game doc so !existsAfter() passes
    const chunkSize = 400;
    if (docs.length === 0) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'games', gameId));
      await batch.commit();
      return;
    }

    for (let i = 0; i < docs.length; i += chunkSize) {
      const chunk = docs.slice(i, i + chunkSize);
      const isLast = i + chunkSize >= docs.length;
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.delete(d.ref);
      }
      if (isLast) {
        batch.delete(doc(db, 'games', gameId));
      } else {
        batch.update(doc(db, 'games', gameId), { updatedAt: serverTimestamp() });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `games/${gameId}`);
  }
}

const VALID_ROSTER_POSITIONS = new Set([
  '',
  '投',
  '捕',
  '一',
  '二',
  '三',
  '遊',
  '左',
  '中',
  '右',
  'DH',
]);

function sanitizeRosterInput(input: {
  name: string;
  number: string;
  defaultPosition: string;
  teamName: string;
}) {
  const cleanName = input.name.trim().slice(0, 40);
  const cleanNumber = input.number.trim().slice(0, 10);
  const rawPos = input.defaultPosition.trim();
  const cleanPosition = VALID_ROSTER_POSITIONS.has(rawPos) ? rawPos : '';
  const cleanTeamName = input.teamName.trim().slice(0, 40);
  return {
    name: cleanName,
    number: cleanNumber,
    defaultPosition: cleanPosition,
    teamName: cleanTeamName,
  };
}

export function subscribeUserRosterPlayers(
  uid: string,
  onData: (players: RosterPlayerDoc[]) => void
): () => void {
  const path = 'rosterPlayers';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: RosterPlayerDoc[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<RosterPlayerDoc, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => {
        const teamCmp = (a.teamName || '').localeCompare(b.teamName || '', 'zh-Hant');
        if (teamCmp !== 0) return teamCmp;
        const numA = Number.parseInt(a.number, 10);
        const numB = Number.parseInt(b.number, 10);
        if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
          return numA - numB;
        }
        return a.name.localeCompare(b.name, 'zh-Hant');
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addRosterPlayer(
  uid: string,
  input: { name: string; number: string; defaultPosition: string; teamName: string }
): Promise<string> {
  const clean = sanitizeRosterInput(input);
  if (!clean.name) {
    throw new Error('請輸入球員姓名');
  }
  const playerId = makeSafeId('player');
  const path = `rosterPlayers/${playerId}`;
  try {
    await setDoc(doc(db, 'rosterPlayers', playerId), {
      ownerId: uid,
      name: clean.name,
      number: clean.number,
      defaultPosition: clean.defaultPosition,
      teamName: clean.teamName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return playerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRosterPlayer(
  playerId: string,
  input: { name: string; number: string; defaultPosition: string; teamName: string }
): Promise<void> {
  const clean = sanitizeRosterInput(input);
  if (!clean.name) {
    throw new Error('請輸入球員姓名');
  }
  const path = `rosterPlayers/${playerId}`;
  try {
    await updateDoc(doc(db, 'rosterPlayers', playerId), {
      name: clean.name,
      number: clean.number,
      defaultPosition: clean.defaultPosition,
      teamName: clean.teamName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRosterPlayer(playerId: string): Promise<void> {
  const path = `rosterPlayers/${playerId}`;
  try {
    await deleteDoc(doc(db, 'rosterPlayers', playerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
