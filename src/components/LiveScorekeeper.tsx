import {
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  advanceBaseRunners,
  BATTING_RESULTS,
  computeTeamStats,
  formatBasesSummary,
  formatHalfInning,
  formatInningLabel,
  inferCurrentBaseRunners,
  RESULT_META_MAP,
  suggestPlayOutcome,
  sumScores,
} from '../lib/baseballEngine';
import {
  recordPlateAppearance,
  undoLastPlateAppearance,
  updateGameTeamsAndLineups,
  updateManualInningState,
} from '../lib/gameService';
import type {
  BasesState,
  BattingResultCode,
  GameDoc,
  HalfInning,
  HitDirection,
  HitType,
  PlateAppearanceDoc,
  RosterPlayerDoc,
  TeamSide,
} from '../types/baseball';
import { BaseballDiamond } from './BaseballDiamond';
import { HitFieldSelector } from './HitFieldSelector';

interface LiveScorekeeperProps {
  game: GameDoc;
  pas: PlateAppearanceDoc[];
  uid: string;
  rosterPlayers?: RosterPlayerDoc[];
  onOpenReport: () => void;
  onNotify: (msg: string) => void;
}

function compareRosterByJersey(a: RosterPlayerDoc, b: RosterPlayerDoc): number {
  const numStrA = a.number.trim();
  const numStrB = b.number.trim();
  const numA = Number.parseInt(numStrA, 10);
  const numB = Number.parseInt(numStrB, 10);
  const hasNumA = numStrA !== '' && !Number.isNaN(numA);
  const hasNumB = numStrB !== '' && !Number.isNaN(numB);
  if (hasNumA && hasNumB) {
    if (numA !== numB) return numA - numB;
    const strCmp = numStrA.localeCompare(numStrB, 'zh-Hant');
    if (strCmp !== 0) return strCmp;
  } else if (hasNumA !== hasNumB) {
    return hasNumA ? -1 : 1;
  }
  return a.name.localeCompare(b.name, 'zh-Hant');
}

type BaseKey = keyof BasesState;
type ScoringCandidateKey = 'third' | 'second' | 'first' | 'batter';
type RunnerOverrides = Partial<Record<BaseKey, string>>;

function suggestScoredRunnerKeys(
  nextRuns: number,
  result: BattingResultCode | null,
  bases: BasesState
): ScoringCandidateKey[] {
  if (nextRuns <= 0) return [];
  const available: ScoringCandidateKey[] = [];
  if (bases.third) available.push('third');
  if (bases.second) available.push('second');
  if (bases.first) available.push('first');
  available.push('batter');
  if (result === 'HR') {
    return available.slice(0, nextRuns);
  }
  return available.slice(0, nextRuns);
}

interface StoredRunnerOverrides {
  inning: number;
  half: HalfInning;
  overrides: RunnerOverrides;
}

interface StoredPlayDraft {
  inning: number;
  half: HalfInning;
  paCount: number;
  selectedResult: BattingResultCode | null;
  hitDirection: HitDirection | null;
  hitType: HitType | null;
  rbi: number;
  runsScored: number;
  scoredRunnerKeys?: ScoringCandidateKey[];
  outsRecorded: number;
  basesAfter: BasesState;
  previewRunnerOverrides: RunnerOverrides;
}

const RUNNER_STORAGE_PREFIX = 'baseball_runner_overrides_';
const DRAFT_STORAGE_PREFIX = 'baseball_play_draft_';

function loadRunnerOverrides(
  gameId: string,
  inning: number,
  half: HalfInning,
  bases: BasesState
): RunnerOverrides {
  try {
    const raw = localStorage.getItem(`${RUNNER_STORAGE_PREFIX}${gameId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<StoredRunnerOverrides>;
    if (parsed.inning !== inning || parsed.half !== half || !parsed.overrides) return {};
    const next: RunnerOverrides = {};
    for (const key of ['first', 'second', 'third'] as const) {
      const val = parsed.overrides[key];
      if (bases[key] && typeof val === 'string' && val.trim()) {
        next[key] = val.trim().slice(0, 40);
      }
    }
    return next;
  } catch {
    return {};
  }
}

function saveRunnerOverrides(
  gameId: string,
  inning: number,
  half: HalfInning,
  overrides: RunnerOverrides
): void {
  try {
    const key = `${RUNNER_STORAGE_PREFIX}${gameId}`;
    if (Object.keys(overrides).length === 0) {
      localStorage.removeItem(key);
    } else {
      const payload: StoredRunnerOverrides = { inning, half, overrides };
      localStorage.setItem(key, JSON.stringify(payload));
    }
  } catch {
    // ignore storage errors
  }
}

function loadPlayDraft(
  gameId: string,
  inning: number,
  half: HalfInning,
  paCount: number
): StoredPlayDraft | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${gameId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPlayDraft>;
    if (parsed.inning !== inning || parsed.half !== half || parsed.paCount !== paCount) {
      return null;
    }
    return {
      inning,
      half,
      paCount,
      selectedResult: parsed.selectedResult ?? null,
      hitDirection: parsed.hitDirection ?? null,
      hitType: parsed.hitType ?? null,
      rbi: typeof parsed.rbi === 'number' ? parsed.rbi : 0,
      runsScored: typeof parsed.runsScored === 'number' ? parsed.runsScored : 0,
      scoredRunnerKeys: Array.isArray(parsed.scoredRunnerKeys) ? parsed.scoredRunnerKeys : [],
      outsRecorded: typeof parsed.outsRecorded === 'number' ? parsed.outsRecorded : 0,
      basesAfter: parsed.basesAfter ?? { first: false, second: false, third: false },
      previewRunnerOverrides: parsed.previewRunnerOverrides ?? {},
    };
  } catch {
    return null;
  }
}

function savePlayDraft(gameId: string, draft: StoredPlayDraft | null): void {
  try {
    const key = `${DRAFT_STORAGE_PREFIX}${gameId}`;
    if (
      !draft ||
      (!draft.selectedResult &&
        !draft.hitDirection &&
        !draft.hitType &&
        Object.keys(draft.previewRunnerOverrides).length === 0)
    ) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(draft));
    }
  } catch {
    // ignore storage errors
  }
}

export function LiveScorekeeper({
  game,
  pas,
  uid,
  rosterPlayers = [],
  onOpenReport,
  onNotify,
}: LiveScorekeeperProps) {
  const [initialDraft] = useState<StoredPlayDraft | null>(() =>
    loadPlayDraft(game.id, game.inning, game.half, game.paCount)
  );
  const [selectedResult, setSelectedResult] = useState<BattingResultCode | null>(
    () => initialDraft?.selectedResult ?? null
  );
  const [hitDirection, setHitDirection] = useState<HitDirection | null>(
    () => initialDraft?.hitDirection ?? null
  );
  const [hitType, setHitType] = useState<HitType | null>(
    () => initialDraft?.hitType ?? null
  );
  const [rbi, setRbi] = useState<number>(() => initialDraft?.rbi ?? 0);
  const [runsScored, setRunsScored] = useState<number>(() => initialDraft?.runsScored ?? 0);
  const [scoredRunnerKeys, setScoredRunnerKeys] = useState<ScoringCandidateKey[]>(
    () => initialDraft?.scoredRunnerKeys ?? []
  );
  const [outsRecorded, setOutsRecorded] = useState<number>(() => initialDraft?.outsRecorded ?? 0);
  const [basesAfter, setBasesAfter] = useState<BasesState>(() =>
    initialDraft
      ? { ...initialDraft.basesAfter }
      : {
          first: game.bases.first,
          second: game.bases.second,
          third: game.bases.third,
        }
  );
  const [submitting, setSubmitting] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [adjustingOuts, setAdjustingOuts] = useState(false);

  // Modal: Block 1 Inning/Half/Outs picker
  const [showInningModal, setShowInningModal] = useState(false);
  const [draftInning, setDraftInning] = useState(game.inning);
  const [draftHalf, setDraftHalf] = useState<HalfInning>(game.half);
  const [draftOuts, setDraftOuts] = useState(game.outs);
  const [maxInningOption, setMaxInningOption] = useState<number>(() => Math.max(9, game.inning));

  // Modal: Block 2 Quick Edit Any Lineup Batter
  const [showBatterModal, setShowBatterModal] = useState(false);
  const [editTarget, setEditTarget] = useState<{ side: TeamSide; index: number }>({
    side: 'away',
    index: 0,
  });
  const [editBatterName, setEditBatterName] = useState('');
  const [editBatterNumber, setEditBatterNumber] = useState('');
  const [pinchRosterId, setPinchRosterId] = useState('');
  const [pinchHitterName, setPinchHitterName] = useState('');
  const [pinchHitterNumber, setPinchHitterNumber] = useState('');
  const [savingBatter, setSavingBatter] = useState(false);

  // Modal: Confirm Undo Last Plate Appearance
  const [showUndoModal, setShowUndoModal] = useState(false);

  // Base Runner Name Overrides & Editor Modal
  const [baseRunnerOverrides, setBaseRunnerOverrides] = useState<RunnerOverrides>(() =>
    loadRunnerOverrides(game.id, game.inning, game.half, game.bases)
  );
  const [previewRunnerOverrides, setPreviewRunnerOverrides] = useState<RunnerOverrides>(
    () => initialDraft?.previewRunnerOverrides ?? {}
  );
  const [editingRunnerBase, setEditingRunnerBase] = useState<BaseKey | null>(null);
  const [draftRunnerName, setDraftRunnerName] = useState('');
  const [pinchRunnerRosterId, setPinchRunnerRosterId] = useState('');
  const [pinchRunnerNumber, setPinchRunnerNumber] = useState('');
  const [isPinchRunner, setIsPinchRunner] = useState(false);
  const [isChangeRunner, setIsChangeRunner] = useState(false);
  const [selectedQuickRunner, setSelectedQuickRunner] = useState<string | null>(null);
  const [savingRunner, setSavingRunner] = useState(false);

  const isCompleted = game.status === 'completed';
  const activeSide: TeamSide = game.half === 'top' ? 'away' : 'home';
  const activeLineup = activeSide === 'away' ? game.awayLineup : game.homeLineup;
  const rawBatterIdx = activeSide === 'away' ? game.awayBatterIndex : game.homeBatterIndex;
  const activeBatterIdx = Math.min(rawBatterIdx, Math.max(0, activeLineup.length - 1));
  const activeBatter = activeLineup[activeBatterIdx] ?? {
    order: activeBatterIdx + 1,
    name: `${activeBatterIdx + 1}棒`,
    number: '',
  };

  const awayTotal = sumScores(game.awayInningScores);
  const homeTotal = sumScores(game.homeInningScores);
  const awayStats = computeTeamStats(game.awayLineup, pas, 'away', { currentBatterOnly: true });
  const homeStats = computeTeamStats(game.homeLineup, pas, 'home', { currentBatterOnly: true });

  const playStateKey = `${game.id}|${game.paCount}|${game.inning}|${game.half}|${game.outs}|${
    game.bases.first ? 1 : 0
  }${game.bases.second ? 1 : 0}${game.bases.third ? 1 : 0}`;
  const prevPlayKeyRef = useRef<string>(playStateKey);
  const isSubmittingPlayRef = useRef<boolean>(false);
  const prevHalfContextRef = useRef<{ id: string; inning: number; half: HalfInning }>({
    id: game.id,
    inning: game.inning,
    half: game.half,
  });

  // Sync Block 4 state only when play/game state actually changes (not on mount or lineup-only updates)
  useEffect(() => {
    if (prevPlayKeyRef.current === playStateKey) return;
    prevPlayKeyRef.current = playStateKey;

    if (isSubmittingPlayRef.current) {
      setRbi(0);
      setRunsScored(0);
      setScoredRunnerKeys([]);
      setOutsRecorded(0);
      setBasesAfter({ ...game.bases });
      return;
    }

    if (selectedResult) {
      const suggested = suggestPlayOutcome(selectedResult, game.bases, game.outs);
      setRbi(suggested.rbi);
      setRunsScored(suggested.runsScored);
      setScoredRunnerKeys(
        suggestScoredRunnerKeys(suggested.runsScored, selectedResult, game.bases)
      );
      setOutsRecorded(suggested.outsRecorded);
      setBasesAfter(suggested.basesAfter);
    } else {
      setRbi(0);
      setRunsScored(0);
      setScoredRunnerKeys([]);
      setOutsRecorded(0);
      setBasesAfter({ ...game.bases });
    }
  }, [playStateKey]);

  // Restore or reset runner overrides only when switching game/inning/half
  useEffect(() => {
    const prev = prevHalfContextRef.current;
    if (prev.id === game.id && prev.inning === game.inning && prev.half === game.half) {
      return;
    }
    prevHalfContextRef.current = { id: game.id, inning: game.inning, half: game.half };
    setBaseRunnerOverrides(loadRunnerOverrides(game.id, game.inning, game.half, game.bases));
    setPreviewRunnerOverrides({});
  }, [game.id, game.inning, game.half]);

  // Persist in-progress play draft across tab navigation
  useEffect(() => {
    savePlayDraft(game.id, {
      inning: game.inning,
      half: game.half,
      paCount: game.paCount,
      selectedResult,
      hitDirection,
      hitType,
      rbi,
      runsScored,
      scoredRunnerKeys,
      outsRecorded,
      basesAfter,
      previewRunnerOverrides,
    });
  }, [
    game.id,
    game.inning,
    game.half,
    game.paCount,
    selectedResult,
    hitDirection,
    hitType,
    rbi,
    runsScored,
    scoredRunnerKeys,
    outsRecorded,
    basesAfter,
    previewRunnerOverrides,
  ]);

  function handleSelectResult(code: BattingResultCode) {
    const getAutoHitType = (r: BattingResultCode | null): HitType | null => {
      if (r === 'GO' || r === 'DP' || r === 'SH') return '滾地';
      if (r === 'FO' || r === 'SF' || r === 'HR') return '高飛';
      return null;
    };

    const prevAutoHitType = getAutoHitType(selectedResult);

    if (selectedResult === code) {
      setSelectedResult(null);
      setPreviewRunnerOverrides({});
      if (prevAutoHitType && hitType === prevAutoHitType) {
        setHitType(null);
      }
      setRbi(0);
      setRunsScored(0);
      setScoredRunnerKeys([]);
      setOutsRecorded(0);
      setBasesAfter({ ...game.bases });
      return;
    }

    const nextAutoHitType = getAutoHitType(code);

    setSelectedResult(code);
    setPreviewRunnerOverrides({});
    if (nextAutoHitType) {
      setHitType(nextAutoHitType);
    } else if (
      code === 'SO' ||
      code === 'BB' ||
      code === 'IBB' ||
      code === 'HBP' ||
      (prevAutoHitType && hitType === prevAutoHitType)
    ) {
      setHitType(null);
    }

    const suggested = suggestPlayOutcome(code, game.bases, game.outs);
    setRbi(suggested.rbi);
    setRunsScored(suggested.runsScored);
    setScoredRunnerKeys(suggestScoredRunnerKeys(suggested.runsScored, code, game.bases));
    setOutsRecorded(suggested.outsRecorded);
    setBasesAfter(suggested.basesAfter);
  }

  function handleToggleBaseAfter(base: keyof BasesState) {
    const willBeOccupied = !basesAfter[base];
    setBasesAfter((prev) => ({ ...prev, [base]: !prev[base] }));
    if (!willBeOccupied) {
      setPreviewRunnerOverrides((prev) => {
        const next = { ...prev };
        delete next[base];
        return next;
      });
      if (!selectedResult) {
        setBaseRunnerOverrides((prev) => {
          const next = { ...prev };
          delete next[base];
          saveRunnerOverrides(game.id, game.inning, game.half, next);
          return next;
        });
      }
    }
  }

  async function handleConfirmPlay() {
    if (!selectedResult || isCompleted || submitting) return;
    const confirmedResult = selectedResult;
    const confirmedBatter = activeBatter;
    const confirmedBasesAfter: BasesState = { ...basesAfter };
    const confirmedPreviewRunners: RunnerOverrides = {
      ...(confirmedBasesAfter.first && previewBaseRunners.first
        ? { first: previewBaseRunners.first }
        : {}),
      ...(confirmedBasesAfter.second && previewBaseRunners.second
        ? { second: previewBaseRunners.second }
        : {}),
      ...(confirmedBasesAfter.third && previewBaseRunners.third
        ? { third: previewBaseRunners.third }
        : {}),
    };

    const confirmedScoredRunners =
      runsScored > 0
        ? scoredRunnerOptions
            .filter((opt) => scoredRunnerKeys.includes(opt.key))
            .map((opt) => opt.name.trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 4)
        : [];

    isSubmittingPlayRef.current = true;
    setSubmitting(true);
    try {
      const { inningChanged, newHalfInningLabel } = await recordPlateAppearance({
        game,
        uid,
        result: confirmedResult,
        hitDirection,
        hitType,
        rbi,
        runsScored,
        scoredRunners: confirmedScoredRunners,
        outsRecorded,
        basesAfter: confirmedBasesAfter,
      });

      const nextBases: BasesState = inningChanged
        ? { first: false, second: false, third: false }
        : confirmedBasesAfter;

      if (inningChanged) {
        setBaseRunnerOverrides({});
        setPreviewRunnerOverrides({});
        saveRunnerOverrides(game.id, game.inning, game.half, {});
        savePlayDraft(game.id, null);
        onNotify(`三出局！已自動換為 ${newHalfInningLabel}`);
      } else {
        setBaseRunnerOverrides(confirmedPreviewRunners);
        setPreviewRunnerOverrides({});
        saveRunnerOverrides(game.id, game.inning, game.half, confirmedPreviewRunners);
        savePlayDraft(game.id, null);
        const label = RESULT_META_MAP[confirmedResult]?.label ?? confirmedResult;
        onNotify(`已記錄 ${confirmedBatter.order}棒 ${confirmedBatter.name}：${label}`);
      }
      setSelectedResult(null);
      setHitDirection(null);
      setHitType(null);
      setRbi(0);
      setRunsScored(0);
      setScoredRunnerKeys([]);
      setOutsRecorded(0);
      setBasesAfter(nextBases);
    } finally {
      isSubmittingPlayRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleUndo() {
    if (pas.length === 0 || isCompleted || undoing) return;
    const lastPa = pas[pas.length - 1];
    setUndoing(true);
    try {
      await undoLastPlateAppearance(game, lastPa);
      setBaseRunnerOverrides({});
      setPreviewRunnerOverrides({});
      saveRunnerOverrides(game.id, game.inning, game.half, {});
      savePlayDraft(game.id, null);
      onNotify(`已撤銷上一筆記錄（第 ${lastPa.seq} 打席 · ${lastPa.batterName}）`);
    } finally {
      setUndoing(false);
    }
  }

  function openInningEditor() {
    setDraftInning(game.inning);
    setDraftHalf(game.half);
    setDraftOuts(game.outs);
    setMaxInningOption(Math.max(9, game.inning));
    setShowInningModal(true);
  }

  async function handleSaveManualInning() {
    await updateManualInningState(game, draftInning, draftHalf, draftOuts, game.bases);
    setShowInningModal(false);
    onNotify(`已切換為 ${formatInningLabel(draftInning)} ${formatHalfInning(draftHalf)}`);
  }

  async function handleAdjustCurrentOuts(targetOuts: number) {
    if (isCompleted || adjustingOuts) return;
    setAdjustingOuts(true);
    try {
      if (targetOuts >= 3) {
        const nextHalf: HalfInning = game.half === 'top' ? 'bottom' : 'top';
        const nextInning = game.half === 'bottom' ? Math.min(game.inning + 1, 20) : game.inning;
        await updateManualInningState(
          game,
          nextInning,
          nextHalf,
          0,
          { first: false, second: false, third: false }
        );
        onNotify(`三出局！已換為 ${formatInningLabel(nextInning)} ${formatHalfInning(nextHalf)}`);
      } else {
        await updateManualInningState(game, game.inning, game.half, targetOuts, game.bases);
        onNotify(`已調整目前出局數為 ${targetOuts} 出局`);
      }
    } finally {
      setAdjustingOuts(false);
    }
  }

  function openBatterEditor(side: TeamSide, index: number) {
    if (isCompleted) return;
    const lineup = side === 'away' ? game.awayLineup : game.homeLineup;
    const target = lineup[index];
    if (!target) return;
    setEditTarget({ side, index });
    setEditBatterName(target.name);
    setEditBatterNumber(target.number);
    setPinchRosterId('');
    setPinchHitterName('');
    setPinchHitterNumber('');
    setShowBatterModal(true);
  }

  async function handleSaveTargetBatter() {
    if (isCompleted) return;
    const trimmedPinchName = pinchHitterName.trim().slice(0, 40);
    const trimmedPinchNumber = pinchHitterNumber.trim().slice(0, 10);
    const hasPinchHitter = Boolean(trimmedPinchName || trimmedPinchNumber);
    const resolvedPinchName =
      trimmedPinchName || (trimmedPinchNumber ? `代打 #${trimmedPinchNumber}` : '');

    setSavingBatter(true);
    try {
      const applySlotUpdate = (p: (typeof game.awayLineup)[number]) =>
        hasPinchHitter
          ? {
              ...p,
              previousPlayers: [
                ...(p.previousPlayers ?? []),
                {
                  name: editBatterName.trim().slice(0, 40) || p.name,
                  number: editBatterNumber.trim().slice(0, 10),
                  position: p.position ?? '',
                  ...(p.enteredInning !== undefined ? { enteredInning: p.enteredInning } : {}),
                  ...(p.enteredAfterSeq !== undefined ? { enteredAfterSeq: p.enteredAfterSeq } : {}),
                },
              ],
              name: resolvedPinchName,
              number: trimmedPinchNumber,
              position: '代打',
              enteredInning: game.inning,
              enteredAfterSeq: game.paCount,
            }
          : {
              ...p,
              name: editBatterName.trim().slice(0, 40) || p.name,
              number: editBatterNumber.trim().slice(0, 10),
            };

      const updatedAway =
        editTarget.side === 'away'
          ? game.awayLineup.map((p, idx) => (idx === editTarget.index ? applySlotUpdate(p) : p))
          : game.awayLineup;

      const updatedHome =
        editTarget.side === 'home'
          ? game.homeLineup.map((p, idx) => (idx === editTarget.index ? applySlotUpdate(p) : p))
          : game.homeLineup;

      await updateGameTeamsAndLineups(
        game.id,
        game.title,
        game.awayTeamName,
        game.homeTeamName,
        updatedAway,
        updatedHome
      );
      setShowBatterModal(false);
      const teamLabel = editTarget.side === 'away' ? game.awayTeamName : game.homeTeamName;
      if (hasPinchHitter) {
        onNotify(
          `已安排代打 ${resolvedPinchName}${trimmedPinchNumber ? ` #${trimmedPinchNumber}` : ''} 接替 ${teamLabel} 第 ${editTarget.index + 1} 棒`
        );
      } else {
        onNotify(`已更新 ${teamLabel} 第 ${editTarget.index + 1} 棒球員資料`);
      }
    } finally {
      setSavingBatter(false);
    }
  }

  const willTriggerInningSwitch = game.outs + outsRecorded >= 3;
  const hitOptions = BATTING_RESULTS.filter((r) => r.category === 'hit');
  const reachOptions = BATTING_RESULTS.filter((r) => r.category === 'reach');
  const outOptions = BATTING_RESULTS.filter((r) => r.category === 'out');
  const recentPas = [...pas].reverse().slice(0, 6);
  const lastPa = pas.length > 0 ? pas[pas.length - 1] : null;
  const editTargetLineup = editTarget.side === 'away' ? game.awayLineup : game.homeLineup;
  const editTargetTeamName = (
    editTarget.side === 'away' ? game.awayTeamName : game.homeTeamName
  ).trim();
  const editPrevPlayers = editTargetLineup[editTarget.index]?.previousPlayers ?? [];

  const pinchRosterGroups = useMemo(() => {
    const teamPlayers = rosterPlayers
      .filter((p) => p.teamName.trim() === editTargetTeamName)
      .sort(compareRosterByJersey);
    const otherPlayers = rosterPlayers
      .filter((p) => p.teamName.trim() !== editTargetTeamName)
      .sort(compareRosterByJersey);
    return { teamPlayers, otherPlayers };
  }, [rosterPlayers, editTargetTeamName]);

  const activeTeamName = (
    activeSide === 'away' ? game.awayTeamName : game.homeTeamName
  ).trim();
  const runnerRosterGroups = useMemo(() => {
    const teamPlayers = rosterPlayers
      .filter((p) => p.teamName.trim() === activeTeamName)
      .sort(compareRosterByJersey);
    const otherPlayers = rosterPlayers
      .filter((p) => p.teamName.trim() !== activeTeamName)
      .sort(compareRosterByJersey);
    return { teamPlayers, otherPlayers };
  }, [rosterPlayers, activeTeamName]);

  const inferredBaseRunners = inferCurrentBaseRunners(game, pas);
  const currentBaseRunners = {
    first:
      (game.bases.first
        ? baseRunnerOverrides.first ?? inferredBaseRunners.first
        : !selectedResult && basesAfter.first
        ? baseRunnerOverrides.first ?? null
        : null) ?? null,
    second:
      (game.bases.second
        ? baseRunnerOverrides.second ?? inferredBaseRunners.second
        : !selectedResult && basesAfter.second
        ? baseRunnerOverrides.second ?? null
        : null) ?? null,
    third:
      (game.bases.third
        ? baseRunnerOverrides.third ?? inferredBaseRunners.third
        : !selectedResult && basesAfter.third
        ? baseRunnerOverrides.third ?? null
        : null) ?? null,
  };
  const rawPreviewBaseRunners = selectedResult
    ? advanceBaseRunners(currentBaseRunners, selectedResult, activeBatter.name, basesAfter)
    : advanceBaseRunners(currentBaseRunners, null, null, basesAfter);
  const previewBaseRunners = {
    first: basesAfter.first ? (previewRunnerOverrides.first ?? rawPreviewBaseRunners.first) : null,
    second: basesAfter.second
      ? (previewRunnerOverrides.second ?? rawPreviewBaseRunners.second)
      : null,
    third: basesAfter.third ? (previewRunnerOverrides.third ?? rawPreviewBaseRunners.third) : null,
  };

  const scoredRunnerOptions: { key: ScoringCandidateKey; tag: string; name: string }[] = [];
  if (game.bases.third) {
    scoredRunnerOptions.push({
      key: 'third',
      tag: '三壘',
      name: (baseRunnerOverrides.third ?? inferredBaseRunners.third) || '三壘跑者',
    });
  }
  if (game.bases.second) {
    scoredRunnerOptions.push({
      key: 'second',
      tag: '二壘',
      name: (baseRunnerOverrides.second ?? inferredBaseRunners.second) || '二壘跑者',
    });
  }
  if (game.bases.first) {
    scoredRunnerOptions.push({
      key: 'first',
      tag: '一壘',
      name: (baseRunnerOverrides.first ?? inferredBaseRunners.first) || '一壘跑者',
    });
  }
  scoredRunnerOptions.push({
    key: 'batter',
    tag: '打者',
    name: activeBatter.name,
  });

  const confirmedScoredCount = scoredRunnerOptions.filter((opt) =>
    scoredRunnerKeys.includes(opt.key)
  ).length;

  function handleToggleScoredRunner(key: ScoringCandidateKey) {
    if (isCompleted) return;
    setScoredRunnerKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((item) => item !== key);
      }
      if (runsScored === 1) {
        return [key];
      }
      return [...prev, key];
    });
  }

  const canConfirmRunnerChange =
    (isPinchRunner && Boolean(draftRunnerName.trim())) ||
    (isChangeRunner &&
      selectedQuickRunner !== null &&
      selectedQuickRunner === draftRunnerName.trim());

  function findRunnerSlotIndex(runnerName: string | null): number {
    if (!runnerName) return -1;
    const directIdx = activeLineup.findIndex((p) => p.name === runnerName);
    if (directIdx !== -1) return directIdx;
    const halfPas = pas.filter(
      (p) => p.inning === game.inning && p.half === game.half && p.teamSide === activeSide
    );
    for (let i = halfPas.length - 1; i >= 0; i--) {
      if (halfPas[i].batterName === runnerName) {
        const idx = halfPas[i].battingOrder - 1;
        if (idx >= 0 && idx < activeLineup.length) return idx;
      }
    }
    return activeLineup.findIndex((p) =>
      p.previousPlayers?.some((prev) => prev.name === runnerName)
    );
  }

  function openRunnerEditor(base: BaseKey) {
    if (isCompleted) return;
    setEditingRunnerBase(base);
    setIsPinchRunner(false);
    setIsChangeRunner(false);
    setSelectedQuickRunner(null);
    setDraftRunnerName('');
    setPinchRunnerRosterId('');
    setPinchRunnerNumber('');
  }

  async function handleSaveRunnerName(customName?: string) {
    if (!editingRunnerBase || savingRunner) return;
    if (customName === undefined && !canConfirmRunnerChange) return;
    const nextName = (customName ?? draftRunnerName).trim().slice(0, 40);
    const currentRunnerName = previewBaseRunners[editingRunnerBase];
    const shouldUpdateLineup = customName === undefined && isPinchRunner && Boolean(nextName);
    const slotIndex = shouldUpdateLineup ? findRunnerSlotIndex(currentRunnerName) : -1;

    setSavingRunner(true);
    try {
      if (
        shouldUpdateLineup &&
        slotIndex !== -1 &&
        activeLineup[slotIndex] &&
        activeLineup[slotIndex].name !== nextName
      ) {
        const applyPinchRunnerUpdate = (p: (typeof game.awayLineup)[number]) => ({
          ...p,
          previousPlayers: [
            ...(p.previousPlayers ?? []),
            {
              name: p.name,
              number: p.number,
              position: p.position ?? '',
              ...(p.enteredInning !== undefined ? { enteredInning: p.enteredInning } : {}),
              ...(p.enteredAfterSeq !== undefined ? { enteredAfterSeq: p.enteredAfterSeq } : {}),
            },
          ],
          name: nextName,
          number: pinchRunnerNumber.trim().slice(0, 10),
          position: '代跑',
          enteredInning: game.inning,
          enteredAfterSeq: game.paCount,
        });

        const updatedAway =
          activeSide === 'away'
            ? game.awayLineup.map((p, idx) => (idx === slotIndex ? applyPinchRunnerUpdate(p) : p))
            : game.awayLineup;
        const updatedHome =
          activeSide === 'home'
            ? game.homeLineup.map((p, idx) => (idx === slotIndex ? applyPinchRunnerUpdate(p) : p))
            : game.homeLineup;

        await updateGameTeamsAndLineups(
          game.id,
          game.title,
          game.awayTeamName,
          game.homeTeamName,
          updatedAway,
          updatedHome
        );
      }

      if (selectedResult) {
        setPreviewRunnerOverrides((prev) => {
          const next = { ...prev };
          if (nextName) next[editingRunnerBase] = nextName;
          else delete next[editingRunnerBase];
          return next;
        });
      } else {
        setBaseRunnerOverrides((prev) => {
          const next = { ...prev };
          if (nextName) next[editingRunnerBase] = nextName;
          else delete next[editingRunnerBase];
          saveRunnerOverrides(game.id, game.inning, game.half, next);
          return next;
        });
      }
      const baseLabel =
        editingRunnerBase === 'first'
          ? '一壘'
          : editingRunnerBase === 'second'
          ? '二壘'
          : '三壘';
      onNotify(
        nextName
          ? `已變更${baseLabel}${isPinchRunner ? '代跑者' : '跑者'}為 ${nextName}`
          : `已恢復${baseLabel}預設跑者`
      );
      setEditingRunnerBase(null);
    } finally {
      setSavingRunner(false);
    }
  }

  function renderRunnerSwitchButton(key: BaseKey, label: string, extraClass = '') {
    const runnerName = previewBaseRunners[key];
    return (
      <button
        key={key}
        type="button"
        disabled={isCompleted}
        onClick={() => openRunnerEditor(key)}
        title={`點擊變更${label}跑者姓名`}
        className={`flex flex-col items-center justify-center gap-0.5 min-w-0 min-h-[44px] px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
          runnerName
            ? 'bg-amber-50 border-amber-300 text-slate-800 hover:border-amber-500'
            : 'bg-white border-dashed border-slate-300 text-slate-500 hover:border-slate-500'
        } ${isCompleted ? 'cursor-default' : 'cursor-pointer'} ${extraClass}`}
      >
        <span className="inline-flex items-center gap-1 font-bold text-amber-900 leading-tight shrink-0">
          <span>{label}</span>
          {!isCompleted && <Pencil className="w-2.5 h-2.5 opacity-60 shrink-0" />}
        </span>
        <span className="w-full truncate text-center leading-tight">
          {runnerName || '設定跑者'}
        </span>
      </button>
    );
  }

  return (
    <div className="space-y-5">
      {isCompleted && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-sm text-amber-950 font-medium">
            本場比賽已結束鎖定，無法再新增或修改打席。您仍可查看統計並匯出 CSV 報表。
          </div>
          <button
            type="button"
            onClick={onOpenReport}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold whitespace-nowrap cursor-pointer"
          >
            前往戰報與匯出
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (Desktop): Block 1 + Block 2 + Recent Logs */}
        <div className="lg:col-span-5 space-y-5">
          {/* 第一區塊：目前進行中的比賽局號、三出局自動更換上下半局 */}
          <section
            aria-label="第一區塊：比賽局數與出局控制"
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-500">
                目前局數與三出局自動換局
              </div>
              {!isCompleted && (
                <button
                  type="button"
                  onClick={openInningEditor}
                  className="min-h-[44px] px-3 rounded-xl border border-yellow-300 bg-yellow-100 hover:bg-yellow-200 text-xs font-semibold text-slate-900 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>調整局數</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Scoreboard Header */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div
                className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 min-w-0 ${
                  game.half === 'top'
                    ? 'border-emerald-700 bg-emerald-50/70'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <span className="text-xs font-semibold text-slate-700 truncate">
                  {game.awayTeamName}
                </span>
                <span className="font-display text-2xl font-extrabold text-slate-900 tabular-nums leading-none shrink-0">
                  {awayTotal}
                </span>
              </div>

              <button
                type="button"
                onClick={() => !isCompleted && openInningEditor()}
                className="px-2.5 py-1 rounded-lg hover:bg-slate-100 transition-colors text-center cursor-pointer shrink-0"
                title="點擊切換局號與上下半局"
              >
                <div className="font-display text-lg font-extrabold text-slate-900 leading-tight whitespace-nowrap">
                  {formatInningLabel(game.inning)}
                  <span className="text-xs font-bold text-emerald-700 ml-1">
                    {game.half === 'top' ? '上' : '下'}
                  </span>
                </div>
                <div
                  className="mt-1 flex items-center justify-center gap-1.5"
                  aria-label={`目前 ${game.outs} 出局`}
                >
                  {[0, 1, 2].map((idx) => {
                    const isOut = idx < game.outs;
                    return (
                      <span
                        key={idx}
                        className={`inline-block w-2.5 h-2.5 rounded-full border-[1.5px] transition-colors ${
                          isOut
                            ? 'bg-orange-700 border-orange-700'
                            : 'bg-transparent border-slate-400'
                        }`}
                      />
                    );
                  })}
                </div>
              </button>

              <div
                className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 min-w-0 ${
                  game.half === 'bottom'
                    ? 'border-emerald-700 bg-emerald-50/70'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <span className="font-display text-2xl font-extrabold text-slate-900 tabular-nums leading-none shrink-0">
                  {homeTotal}
                </span>
                <span className="text-xs font-semibold text-slate-700 truncate text-right">
                  {game.homeTeamName}
                </span>
              </div>
            </div>

          </section>

          {/* 第二區塊：主客隊上陣球員名單（左客隊、中棒次、右主隊） */}
          <section
            aria-label="第二區塊：主客隊打序名單"
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-500">
                主客隊打序（點擊球員可編輯代打）
              </div>
              <span className="font-mono-tabular text-xs text-slate-500">
                {game.paCount} 打席
              </span>
            </div>

            {/* Column Header: Away (Left) | Order (Center) | Home (Right) */}
            <div className="grid grid-cols-[1fr_44px_1fr] items-center gap-1.5 pb-1.5 border-b border-slate-200">
              <div
                className={`text-xs font-bold truncate ${
                  activeSide === 'away' ? 'text-emerald-700' : 'text-slate-600'
                }`}
              >
                客 · {game.awayTeamName}
                {activeSide === 'away' ? '（攻）' : ''}
              </div>
              <div className="text-[11px] font-bold text-slate-500 text-center">
                棒次
              </div>
              <div
                className={`text-xs font-bold text-right truncate ${
                  activeSide === 'home' ? 'text-emerald-700' : 'text-slate-600'
                }`}
              >
                {activeSide === 'home' ? '（攻）' : ''}
                主 · {game.homeTeamName}
              </div>
            </div>

            {/* 1-N Batting Matchup Rows */}
            <div className="space-y-1.5">
              {Array.from(
                { length: Math.max(9, game.awayLineup.length, game.homeLineup.length) },
                (_, idx) => {
                  const hasAwaySlot = idx < game.awayLineup.length;
                  const hasHomeSlot = idx < game.homeLineup.length;
                  const awayPlayer = game.awayLineup[idx];
                  const homePlayer = game.homeLineup[idx];

                  const clampedAwayIdx = Math.min(
                    game.awayBatterIndex,
                    Math.max(0, game.awayLineup.length - 1)
                  );
                  const clampedHomeIdx = Math.min(
                    game.homeBatterIndex,
                    Math.max(0, game.homeLineup.length - 1)
                  );
                  const isAwayCurrent =
                    hasAwaySlot && activeSide === 'away' && idx === clampedAwayIdx;
                  const isHomeCurrent =
                    hasHomeSlot && activeSide === 'home' && idx === clampedHomeIdx;
                  const isAwayNext =
                    hasAwaySlot && activeSide !== 'away' && idx === clampedAwayIdx;
                  const isHomeNext =
                    hasHomeSlot && activeSide !== 'home' && idx === clampedHomeIdx;
                  const awayRowStats = awayStats.rows[idx];
                  const homeRowStats = homeStats.rows[idx];
                  const awayAbH = `${awayRowStats?.ab ?? 0}-${awayRowStats?.h ?? 0}`;
                  const homeAbH = `${homeRowStats?.ab ?? 0}-${homeRowStats?.h ?? 0}`;

                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-[1fr_44px_1fr] items-center gap-1.5"
                    >
                      {/* Left: Away Player */}
                      {hasAwaySlot && awayPlayer ? (
                        <button
                          type="button"
                          disabled={isCompleted}
                          onClick={() => openBatterEditor('away', idx)}
                          className={`min-h-[42px] px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 min-w-0 transition-colors ${
                            isAwayCurrent
                              ? 'bg-emerald-700 border-emerald-800 text-white font-bold'
                              : isAwayNext
                              ? 'bg-slate-100 border-slate-300 text-slate-900 font-semibold'
                              : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
                          } ${isCompleted ? 'cursor-default' : 'cursor-pointer'}`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1 min-w-0">
                              {(awayPlayer.position === '代打' || awayPlayer.position === '代跑') && (
                                <span
                                  className={`px-1 py-0.5 rounded text-[10px] font-bold leading-none shrink-0 ${
                                    isAwayCurrent
                                      ? 'bg-amber-300 text-slate-950'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  代
                                </span>
                              )}
                              <span className="text-xs sm:text-sm truncate">{awayPlayer.name}</span>
                            </span>
                            {awayPlayer.previousPlayers && awayPlayer.previousPlayers.length > 0 && (
                              <span
                                className={`block text-[10px] leading-tight truncate mt-0.5 font-normal ${
                                  isAwayCurrent ? 'text-emerald-100' : 'text-slate-500'
                                }`}
                              >
                                原：{awayPlayer.previousPlayers.map((p) => p.name).join(' → ')}
                              </span>
                            )}
                          </span>
                          <span
                            className={`font-mono-tabular text-[11px] shrink-0 ${
                              isAwayCurrent ? 'text-amber-300 font-bold' : 'text-slate-500'
                            }`}
                            title="打數-安打"
                          >
                            {awayAbH}
                          </span>
                        </button>
                      ) : (
                        <div className="min-h-[42px] px-2.5 py-1.5 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 flex items-center text-xs text-slate-300">
                          —
                        </div>
                      )}

                      {/* Center: Batting Order Divider */}
                      <div
                        className={`h-full min-h-[42px] rounded-lg flex items-center justify-center font-display text-base font-extrabold tabular-nums ${
                          isAwayCurrent || isHomeCurrent
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {idx + 1}
                      </div>

                      {/* Right: Home Player */}
                      {hasHomeSlot && homePlayer ? (
                        <button
                          type="button"
                          disabled={isCompleted}
                          onClick={() => openBatterEditor('home', idx)}
                          className={`min-h-[42px] px-2.5 py-1.5 rounded-lg border text-right flex items-center justify-between gap-1.5 min-w-0 transition-colors ${
                            isHomeCurrent
                              ? 'bg-emerald-700 border-emerald-800 text-white font-bold'
                              : isHomeNext
                              ? 'bg-slate-100 border-slate-300 text-slate-900 font-semibold'
                              : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
                          } ${isCompleted ? 'cursor-default' : 'cursor-pointer'}`}
                        >
                          <span
                            className={`font-mono-tabular text-[11px] shrink-0 ${
                              isHomeCurrent ? 'text-amber-300 font-bold' : 'text-slate-500'
                            }`}
                            title="打數-安打"
                          >
                            {homeAbH}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-end gap-1 min-w-0">
                              <span className="text-xs sm:text-sm truncate">{homePlayer.name}</span>
                              {(homePlayer.position === '代打' || homePlayer.position === '代跑') && (
                                <span
                                  className={`px-1 py-0.5 rounded text-[10px] font-bold leading-none shrink-0 ${
                                    isHomeCurrent
                                      ? 'bg-amber-300 text-slate-950'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  代
                                </span>
                              )}
                            </span>
                            {homePlayer.previousPlayers && homePlayer.previousPlayers.length > 0 && (
                              <span
                                className={`block text-[10px] leading-tight truncate mt-0.5 font-normal ${
                                  isHomeCurrent ? 'text-emerald-100' : 'text-slate-500'
                                }`}
                              >
                                原：{homePlayer.previousPlayers.map((p) => p.name).join(' → ')}
                              </span>
                            )}
                          </span>
                        </button>
                      ) : (
                        <div className="min-h-[42px] px-2.5 py-1.5 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 flex items-center justify-end text-xs text-slate-300">
                          —
                        </div>
                      )}
                    </div>
                  );
                }
              )}
            </div>
          </section>

          {/* 擊球方向與擊球型態 */}
          <section
            aria-label="選擇擊球方向與擊球型態"
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-500">
                擊球方向與型態
              </div>
              <div className="flex items-center gap-2">
                {hitDirection || hitType ? (
                  <>
                    <span className="text-xs font-bold text-emerald-700">
                      已選：{[hitDirection, hitType].filter(Boolean).join(' · ')}
                    </span>
                    {!isCompleted && (
                      <button
                        type="button"
                        onClick={() => {
                          setHitDirection(null);
                          setHitType(null);
                        }}
                        className="px-2 py-0.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer"
                      >
                        清除
                      </button>
                    )}
                  </>
                ) : (
                  <span className="text-xs font-medium text-slate-400">選填</span>
                )}
              </div>
            </div>

            <HitFieldSelector
              hitDirection={hitDirection}
              hitType={hitType}
              onChangeDirection={setHitDirection}
              onChangeType={setHitType}
              disabled={isCompleted}
            />
          </section>

          {/* Recent Plate Appearances + Undo (visible on desktop left col, or bottom on mobile) */}
          <section className="hidden lg:block bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">最近打席記錄</h3>
              {pas.length > 0 && !isCompleted && (
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoing}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{undoing ? '撤銷中...' : '撤銷上一筆'}</span>
                </button>
              )}
            </div>
            {recentPas.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                尚未記錄任何打席，請於右側選擇打擊結果並送出。
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentPas.map((pa) => (
                  <div key={pa.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono-tabular text-slate-400 mr-2">#{pa.seq}</span>
                      <span className="font-semibold text-slate-900">
                        {formatInningLabel(pa.inning)}
                        {pa.half === 'top' ? '上' : '下'} · {pa.battingOrder}棒 {pa.batterName}
                      </span>
                      <p className="text-slate-500 mt-0.5">
                        {pa.rbi > 0 ? `${pa.rbi}打點 · ` : ''}
                        {pa.runsScored > 0 ? `${pa.runsScored}得分 · ` : ''}
                        {pa.outsRecorded > 0 ? `${pa.outsRecorded}出局 · ` : ''}
                        {formatBasesSummary(pa.basesAfter)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-bold text-slate-900 block">
                        {RESULT_META_MAP[pa.result]?.label ?? pa.result}
                      </span>
                      {(pa.hitDirection || pa.hitType) && (
                        <span className="text-[11px] font-medium text-emerald-700 block">
                          {[pa.hitDirection, pa.hitType].filter(Boolean).join('·')}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (Desktop): Block 3 + Block 4 */}
        <div className="lg:col-span-7 space-y-5">
          {/* 第三區塊：選擇打擊結果並能匯出數據統計報告 */}
          <section
            aria-label="第三區塊：打擊結果選擇與統計報表"
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-500">
                  第三區塊 · 選擇打擊結果
                </div>
                <p className="text-xs font-semibold text-emerald-800 truncate mt-0.5">
                  目前打擊：{activeBatter.order ?? activeBatterIdx + 1}棒 {activeBatter.name}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenReport}
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5 text-emerald-700" />
                <span>匯出統計報告</span>
              </button>
            </div>

            {/* Category 1: Hits */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-emerald-800">安打</p>
              <div className="grid grid-cols-4 gap-1.5">
                {hitOptions.map((opt) => {
                  const active = selectedResult === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      disabled={isCompleted}
                      onClick={() => handleSelectResult(opt.code)}
                      className={`min-h-[42px] px-1.5 py-1.5 rounded-lg border text-center transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50 ${
                        active
                          ? 'bg-emerald-700 border-emerald-800 text-white'
                          : 'bg-emerald-50/40 border-emerald-200 text-slate-900 hover:border-emerald-600'
                      }`}
                    >
                      <span className="font-mono-tabular text-[10px] font-bold block leading-none opacity-80">
                        {opt.code}
                      </span>
                      <span className="text-xs font-bold block whitespace-nowrap truncate mt-0.5 leading-tight">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category 2: Walks / Reach */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-amber-800">保送與上壘</p>
              <div className="grid grid-cols-4 gap-1.5">
                {reachOptions.map((opt, idx) => {
                  const active = selectedResult === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      disabled={isCompleted}
                      onClick={() => handleSelectResult(opt.code)}
                      className={`min-h-[42px] px-1.5 py-1.5 rounded-lg border text-center transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50 ${
                        idx === 3 ? 'col-start-1 ' : ''
                      }${
                        active
                          ? 'bg-amber-500 border-amber-700 text-slate-950'
                          : 'bg-amber-50/50 border-amber-200 text-slate-900 hover:border-amber-600'
                      }`}
                    >
                      <span className="font-mono-tabular text-[10px] font-bold block leading-none opacity-75">
                        {opt.code}
                      </span>
                      <span className="text-xs font-bold block whitespace-nowrap truncate mt-0.5 leading-tight">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category 3: Outs / Sacrifices */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-orange-800">出局與推進</p>
              <div className="grid grid-cols-4 gap-1.5">
                {outOptions.map((opt) => {
                  const active = selectedResult === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      disabled={isCompleted}
                      onClick={() => handleSelectResult(opt.code)}
                      className={`min-h-[42px] px-1.5 py-1.5 rounded-lg border text-center transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50 ${
                        active
                          ? 'bg-orange-700 border-orange-900 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-900 hover:border-orange-600'
                      }`}
                    >
                      <span className="font-mono-tabular text-[10px] font-bold block leading-none opacity-75">
                        {opt.code}
                      </span>
                      <span className="text-xs font-bold block whitespace-nowrap truncate mt-0.5 leading-tight">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 第四區塊：紀錄打點數(0~4)、得分數(0~4)、打席後壘包狀況與造成出局數 */}
          <section
            aria-label="第四區塊：打點、得分、壘包與出局數記錄"
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-500">
                打點、得分、壘包狀況與造成出局數
              </div>
              {selectedResult ? (
                <span className="text-xs font-bold text-emerald-700">
                  已選：{RESULT_META_MAP[selectedResult]?.label}
                </span>
              ) : (
                <span className="text-xs font-medium text-slate-400">
                  請先於上方選擇打擊結果
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-start">
              {/* RBI 0-4, Runs 0-4, Outs 0-3 */}
              <div className="space-y-3">
                {/* RBI 0..4 */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-800">打點數 (RBI)</span>
                    <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
                      0 ~ 4 分
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0, 1, 2, 3, 4].map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={isCompleted}
                        onClick={() => setRbi(val)}
                        className={`min-h-[36px] rounded-lg border font-mono-tabular text-sm font-bold transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${
                          rbi === val
                            ? 'bg-emerald-300 border-emerald-600 text-emerald-950'
                            : 'bg-emerald-50/50 border-emerald-200 text-slate-800 hover:border-emerald-500'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Runs 0..4 */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-800">本次得分數</span>
                    <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
                      0 ~ 4 分
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0, 1, 2, 3, 4].map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={isCompleted}
                        onClick={() => {
                          setRunsScored(val);
                          setScoredRunnerKeys(
                            suggestScoredRunnerKeys(val, selectedResult, game.bases)
                          );
                        }}
                        className={`min-h-[36px] rounded-lg border font-mono-tabular text-sm font-bold transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${
                          runsScored === val
                            ? 'bg-yellow-300 border-yellow-600 text-slate-950'
                            : 'bg-yellow-50/60 border-yellow-200 text-slate-800 hover:border-yellow-500'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Outs caused 0..3 */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">造成出局數</span>
                    <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
                      0 ~ 3 出局
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[0, 1, 2, 3].map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={isCompleted}
                        onClick={() => setOutsRecorded(val)}
                        className={`min-h-[36px] rounded-lg border font-mono-tabular text-sm font-bold transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${
                          outsRecorded === val
                            ? 'bg-orange-700 border-orange-900 text-white'
                            : 'bg-white border-slate-300 text-slate-800 hover:border-orange-600'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                  {willTriggerInningSwitch && (
                    <p className="text-xs font-bold text-orange-700 pt-1">
                      累計達三出局 · 送出後將自動切換上下半局並清空壘包
                    </p>
                  )}
                </div>
              </div>

              {/* Post-PA Base Runners */}
              <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-slate-900">打席後壘包狀況</p>
                    <p className="text-xs text-slate-600">點擊一、二、三壘切換佔壘</p>
                  </div>
                  <button
                    type="button"
                    disabled={isCompleted}
                    title="恢復為原本壘包狀況，重新記錄壘包"
                    onClick={() => {
                      setBasesAfter({ ...game.bases });
                      setPreviewRunnerOverrides({});
                      onNotify('已恢復原本壘包狀況');
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    恢復原本壘包
                  </button>
                </div>

                <BaseballDiamond
                  bases={basesAfter}
                  runners={willTriggerInningSwitch ? undefined : previewBaseRunners}
                  interactive={!isCompleted}
                  onToggleBase={handleToggleBaseAfter}
                  size="lg"
                />

                <p className="text-center text-xs font-bold text-slate-800">
                  {willTriggerInningSwitch
                    ? '三出局換局後將自動清空壘包'
                    : formatBasesSummary(basesAfter)}
                </p>

                {!willTriggerInningSwitch &&
                  (basesAfter.first || basesAfter.second || basesAfter.third) && (
                    <div className="flex flex-col items-center gap-1.5 -mt-1">
                      <span className="text-[11px] font-medium text-slate-500">
                        更換代跑者
                      </span>
                      <div className="w-full flex items-center justify-center gap-1.5">
                        {basesAfter.first &&
                          renderRunnerSwitchButton('first', '一壘', 'flex-1 max-w-[140px]')}
                        {basesAfter.second &&
                          renderRunnerSwitchButton('second', '二壘', 'flex-1 max-w-[140px]')}
                        {basesAfter.third &&
                          renderRunnerSwitchButton('third', '三壘', 'flex-1 max-w-[140px]')}
                      </div>
                    </div>
                  )}

                {runsScored > 0 && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-900">
                        回本壘得分球員確認
                      </span>
                      <span
                        className={`font-mono-tabular text-[11px] font-bold ${
                          confirmedScoredCount === runsScored
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        已選 {confirmedScoredCount} / {runsScored} 位
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {scoredRunnerOptions.map((opt) => {
                        const checked = scoredRunnerKeys.includes(opt.key);
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            disabled={isCompleted}
                            onClick={() => handleToggleScoredRunner(opt.key)}
                            aria-pressed={checked}
                            className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 min-w-0 transition-colors cursor-pointer disabled:opacity-50 ${
                              checked
                                ? 'bg-yellow-200 border-yellow-600 text-slate-950 font-bold'
                                : 'bg-white border-slate-300 text-slate-700 hover:border-yellow-500 font-medium'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                checked
                                  ? 'bg-amber-800 border-amber-800 text-white'
                                  : 'bg-white border-slate-400'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                            </span>
                            <span
                              className={`text-[10px] font-bold shrink-0 ${
                                checked ? 'text-amber-950' : 'text-slate-500'
                              }`}
                            >
                              {opt.tag}
                            </span>
                            <span className="truncate">{opt.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Live Current Outs Display & Quick Adjustment for On-Field Situations */}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      目前出局數（突發狀況可調整）
                    </span>
                    <span className="font-mono-tabular text-xs font-bold text-orange-700">
                      {game.outs} / 3 出局
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[0, 1, 2].map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={isCompleted || adjustingOuts}
                        onClick={() => handleAdjustCurrentOuts(val)}
                        className={`min-h-[40px] rounded-lg border font-mono-tabular text-xs font-bold transition-all cursor-pointer active:scale-95 disabled:opacity-50 whitespace-nowrap ${
                          game.outs === val
                            ? 'bg-orange-700 border-orange-900 text-white'
                            : 'bg-white border-slate-300 text-slate-800 hover:border-orange-600'
                        }`}
                      >
                        {val} 出局
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={isCompleted || adjustingOuts}
                      onClick={() => handleAdjustCurrentOuts(3)}
                      className="min-h-[40px] rounded-lg border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-900 text-xs font-bold transition-all cursor-pointer active:scale-95 disabled:opacity-50 whitespace-nowrap"
                    >
                      滿3換局
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Submit & Mobile Undo Row */}
            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={!selectedResult || isCompleted || submitting}
                onClick={handleConfirmPlay}
                className="flex-1 min-h-[52px] px-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-base flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span className="whitespace-nowrap">
                  {submitting
                    ? '寫入雲端中...'
                    : !selectedResult
                    ? `請先選擇打擊結果（${activeBatter.order}棒 ${activeBatter.name}）`
                    : `確認記錄（${activeBatter.order}棒 ${activeBatter.name}）`}
                </span>
              </button>

              {pas.length > 0 && !isCompleted && (
                <button
                  type="button"
                  onClick={() => setShowUndoModal(true)}
                  disabled={undoing}
                  className="lg:hidden min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{undoing ? '撤銷中...' : '撤銷上一筆'}</span>
                </button>
              )}
            </div>
          </section>

          {/* Mobile Recent Plays */}
          <section className="lg:hidden bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">最近打席記錄</h3>
            {recentPas.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 text-center">尚未記錄任何打席</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentPas.map((pa) => (
                  <div key={pa.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono-tabular text-slate-400 mr-1.5">#{pa.seq}</span>
                      <span className="font-semibold text-slate-900">
                        {formatInningLabel(pa.inning)}
                        {pa.half === 'top' ? '上' : '下'} · {pa.battingOrder}棒 {pa.batterName}
                      </span>
                      <p className="text-slate-500 mt-0.5">
                        {pa.rbi > 0 ? `${pa.rbi}打點 · ` : ''}
                        {pa.runsScored > 0 ? `${pa.runsScored}得分 · ` : ''}
                        {pa.outsRecorded > 0 ? `${pa.outsRecorded}出局 · ` : ''}
                        {formatBasesSummary(pa.basesAfter)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-bold text-slate-900 block">
                        {RESULT_META_MAP[pa.result]?.label ?? pa.result}
                      </span>
                      {(pa.hitDirection || pa.hitType) && (
                        <span className="text-[11px] font-medium text-emerald-700 block">
                          {[pa.hitDirection, pa.hitType].filter(Boolean).join('·')}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Modal 1: Manual Inning / Half / Outs Picker */}
      {showInningModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="選擇比賽局號與出局數"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-5 border border-slate-200">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">選擇目前比賽局號</h3>
              <button
                type="button"
                onClick={() => setShowInningModal(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="關閉"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-600">局數（1–9 局及延長賽）</p>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {Array.from({ length: maxInningOption }, (_, i) => i + 1).map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setDraftInning(num)}
                    className={`min-h-[44px] rounded-xl border-2 text-sm font-bold cursor-pointer ${
                      draftInning === num
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-slate-500'
                    }`}
                  >
                    {formatInningLabel(num)}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={maxInningOption >= 20}
                  onClick={() => {
                    const next = Math.min(20, maxInningOption + 1);
                    setMaxInningOption(next);
                    setDraftInning(next);
                  }}
                  className="min-h-[44px] rounded-xl border-2 border-dashed border-emerald-500 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  延長賽＋
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDraftHalf('top')}
                className={`min-h-[48px] rounded-xl border-2 text-sm font-bold cursor-pointer ${
                  draftHalf === 'top'
                    ? 'bg-emerald-700 border-emerald-800 text-white'
                    : 'bg-white border-slate-200 text-slate-800'
                }`}
              >
                上半局（客隊）
              </button>
              <button
                type="button"
                onClick={() => setDraftHalf('bottom')}
                className={`min-h-[48px] rounded-xl border-2 text-sm font-bold cursor-pointer ${
                  draftHalf === 'bottom'
                    ? 'bg-emerald-700 border-emerald-800 text-white'
                    : 'bg-white border-slate-200 text-slate-800'
                }`}
              >
                下半局（主隊）
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-600">目前出局數</p>
              <div className="grid grid-cols-3 gap-2">
                {[0, 1, 2].map((o) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setDraftOuts(o)}
                    className={`min-h-[44px] rounded-xl border-2 font-mono-tabular text-sm font-bold cursor-pointer ${
                      draftOuts === o
                        ? 'bg-orange-700 border-orange-900 text-white'
                        : 'bg-white border-slate-200 text-slate-800'
                    }`}
                  >
                    {o} 出局
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveManualInning}
              className="w-full min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer"
            >
              套用局數設定
            </button>
          </div>
        </div>
      )}

      {/* Modal 2: Quick Edit Active Batter */}
      {showBatterModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="編輯目前打擊球員"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-4 border border-slate-200">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                編輯 {editTarget.side === 'away' ? game.awayTeamName : game.homeTeamName} · 第 {editTarget.index + 1} 棒
              </h3>
              <button
                type="button"
                onClick={() => setShowBatterModal(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="關閉"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="col-span-2 block space-y-1.5">
                <span className="text-xs font-semibold text-slate-700">球員姓名</span>
                <input
                  type="text"
                  maxLength={40}
                  value={editBatterName}
                  onChange={(e) => setEditBatterName(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 text-base font-medium text-slate-900 focus:outline-none focus:border-emerald-700"
                />
              </label>

              <label className="col-span-1 block space-y-1.5">
                <span className="text-xs font-semibold text-slate-700">背號</span>
                <input
                  type="text"
                  maxLength={10}
                  value={editBatterNumber}
                  onChange={(e) => setEditBatterNumber(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 text-base font-mono-tabular text-slate-900 focus:outline-none focus:border-emerald-700"
                />
              </label>
            </div>

            {editPrevPlayers.length > 0 && (
              <p className="text-[11px] text-slate-500 -mt-2">
                代打前出賽選手：{editPrevPlayers.map((p) => p.name).join(' → ')}
              </p>
            )}

            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-800">代打換人（選填）</span>
                <span className="text-[11px] text-slate-500">可從登錄名單選擇或手動輸入</span>
              </div>

              <div className="space-y-2.5">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700">從登錄名單選擇代打球員</span>
                  <div className="relative">
                    <select
                      aria-label="從登錄名單選擇代打球員"
                      value={pinchRosterId}
                      disabled={rosterPlayers.length === 0}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setPinchRosterId(nextId);
                        if (!nextId) {
                          setPinchHitterName('');
                          setPinchHitterNumber('');
                          return;
                        }
                        const picked = rosterPlayers.find((p) => p.id === nextId);
                        if (picked) {
                          setPinchHitterName(picked.name);
                          setPinchHitterNumber(picked.number);
                        }
                      }}
                      className={`w-full min-h-[44px] pl-3 pr-9 rounded-xl border border-amber-300 bg-amber-50/40 text-sm font-medium appearance-none cursor-pointer focus:outline-none focus:border-amber-600 focus:bg-white disabled:opacity-60 disabled:cursor-not-allowed ${
                        pinchRosterId ? 'text-slate-900' : 'text-slate-500'
                      }`}
                    >
                      <option value="">
                        {rosterPlayers.length === 0
                          ? '尚無登錄球員（請於下方手動輸入）'
                          : '— 選擇登錄名單球員（或於下方手動輸入）—'}
                      </option>
                      {pinchRosterGroups.teamPlayers.length > 0 && (
                        <optgroup label={editTargetTeamName || '本隊球員'}>
                          {pinchRosterGroups.teamPlayers.map((rp) => (
                            <option key={rp.id} value={rp.id} className="text-slate-900">
                              {rp.number ? `#${rp.number} ` : ''}
                              {rp.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {pinchRosterGroups.otherPlayers.length > 0 && (
                        <optgroup label="其他登錄球員">
                          {pinchRosterGroups.otherPlayers.map((rp) => (
                            <option key={rp.id} value={rp.id} className="text-slate-900">
                              {rp.number ? `#${rp.number} ` : ''}
                              {rp.name}
                              {rp.teamName ? `（${rp.teamName}）` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="w-4 h-4 text-amber-700 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                    />
                  </div>
                </label>

                <div className="grid grid-cols-3 gap-2.5">
                  <label className="col-span-2 block space-y-1.5">
                    <span className="text-xs font-semibold text-slate-700">代打球員姓名（手動輸入）</span>
                    <input
                      type="text"
                      maxLength={40}
                      placeholder="輸入代打姓名"
                      value={pinchHitterName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPinchHitterName(val);
                        if (pinchRosterId) {
                          const currentPicked = rosterPlayers.find((p) => p.id === pinchRosterId);
                          if (!currentPicked || currentPicked.name !== val) {
                            setPinchRosterId('');
                          }
                        }
                      }}
                      className="w-full min-h-[48px] px-3 rounded-xl border border-amber-300 bg-amber-50/40 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-600 focus:bg-white"
                    />
                  </label>

                  <label className="col-span-1 block space-y-1.5">
                    <span className="text-xs font-semibold text-slate-700">代打背號</span>
                    <input
                      type="text"
                      maxLength={10}
                      placeholder="背號"
                      value={pinchHitterNumber}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPinchHitterNumber(val);
                        if (pinchRosterId) {
                          const currentPicked = rosterPlayers.find((p) => p.id === pinchRosterId);
                          if (!currentPicked || currentPicked.number !== val) {
                            setPinchRosterId('');
                          }
                        }
                      }}
                      className="w-full min-h-[48px] px-3 rounded-xl border border-amber-300 bg-amber-50/40 text-base font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-600 focus:bg-white"
                    />
                  </label>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={savingBatter}
              onClick={handleSaveTargetBatter}
              className={`w-full min-h-[48px] rounded-xl font-bold text-sm cursor-pointer disabled:opacity-50 transition-colors ${
                pinchHitterName.trim() || pinchHitterNumber.trim()
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                  : 'bg-emerald-700 hover:bg-emerald-800 text-white'
              }`}
            >
              {savingBatter
                ? '儲存中...'
                : pinchHitterName.trim() || pinchHitterNumber.trim()
                ? '確認代打上場'
                : '儲存球員資料'}
            </button>
          </div>
        </div>
      )}

      {/* Modal 3: Confirm Undo Last Plate Appearance */}
      {showUndoModal && lastPa && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="確認撤銷上一筆打席"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-4 border border-slate-200">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">確認撤銷上一筆記錄？</h3>
              <button
                type="button"
                disabled={undoing}
                onClick={() => setShowUndoModal(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                aria-label="關閉"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1">
              <p className="text-sm font-bold text-slate-900">
                {formatInningLabel(lastPa.inning)}
                {lastPa.half === 'top' ? '上' : '下'} · {lastPa.battingOrder}棒 {lastPa.batterName}
              </p>
              <p className="text-xs font-semibold text-amber-900">
                結果：{RESULT_META_MAP[lastPa.result]?.label ?? lastPa.result}
                {lastPa.runsScored > 0 ? ` · ${lastPa.runsScored} 得分` : ''}
                {lastPa.outsRecorded > 0 ? ` · ${lastPa.outsRecorded} 出局` : ''}
              </p>
            </div>

            <p className="text-xs text-slate-600">
              確定要撤銷此筆打席記錄嗎？撤銷後將刪除該筆打席並還原局數、出局數與壘包狀況。
            </p>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={undoing}
                onClick={() => setShowUndoModal(false)}
                className="min-h-[48px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={undoing}
                onClick={async () => {
                  await handleUndo();
                  setShowUndoModal(false);
                }}
                className="min-h-[48px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                {undoing ? '撤銷中...' : '確認撤銷'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Edit Base Runner Name (Pinch Runner / Manual Adjustment) */}
      {editingRunnerBase && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="變更壘上跑者姓名"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-4 border border-slate-200">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                變更
                {editingRunnerBase === 'first'
                  ? '一壘'
                  : editingRunnerBase === 'second'
                  ? '二壘'
                  : '三壘'}
                跑者姓名
              </h3>
              <button
                type="button"
                onClick={() => setEditingRunnerBase(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="關閉"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700">
                代跑者姓名（目前跑者：{previewBaseRunners[editingRunnerBase] || '未設定'}）
              </span>
              <div className="flex items-center gap-2.5">
                <label className="min-h-[48px] px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center gap-2 shrink-0 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isPinchRunner}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsPinchRunner(checked);
                      if (checked) {
                        setIsChangeRunner(false);
                        if (selectedQuickRunner) {
                          setSelectedQuickRunner(null);
                          setDraftRunnerName('');
                        }
                      } else {
                        setPinchRunnerRosterId('');
                        setPinchRunnerNumber('');
                      }
                    }}
                    className="w-4 h-4 accent-emerald-700 cursor-pointer"
                  />
                  <span className="text-sm font-bold text-slate-800 whitespace-nowrap">
                    更換代跑
                  </span>
                </label>
                <input
                  type="text"
                  maxLength={40}
                  disabled={!isPinchRunner}
                  placeholder={isPinchRunner ? '輸入代跑者姓名' : '請先勾選左側更換代跑'}
                  value={isPinchRunner ? draftRunnerName : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftRunnerName(val);
                    setSelectedQuickRunner(null);
                    if (pinchRunnerRosterId) {
                      const currentPicked = rosterPlayers.find(
                        (p) => p.id === pinchRunnerRosterId
                      );
                      if (!currentPicked || currentPicked.name !== val) {
                        setPinchRunnerRosterId('');
                        setPinchRunnerNumber('');
                      }
                    }
                  }}
                  aria-label="代跑者姓名"
                  className="flex-1 min-w-0 min-h-[48px] px-3 rounded-xl border border-slate-300 text-base font-medium text-slate-900 focus:outline-none focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                />
              </div>

              <div className="relative">
                <select
                  aria-label="從登錄名單選擇代跑球員"
                  value={isPinchRunner ? pinchRunnerRosterId : ''}
                  disabled={rosterPlayers.length === 0}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setPinchRunnerRosterId(nextId);
                    if (!nextId) {
                      setDraftRunnerName('');
                      setPinchRunnerNumber('');
                      return;
                    }
                    const picked = rosterPlayers.find((p) => p.id === nextId);
                    if (picked) {
                      setIsPinchRunner(true);
                      setIsChangeRunner(false);
                      setSelectedQuickRunner(null);
                      setDraftRunnerName(picked.name);
                      setPinchRunnerNumber(picked.number);
                    }
                  }}
                  className={`w-full min-h-[44px] pl-3 pr-9 rounded-xl border border-slate-300 bg-slate-50 text-sm font-medium appearance-none cursor-pointer focus:outline-none focus:border-emerald-700 focus:bg-white disabled:opacity-60 disabled:cursor-not-allowed ${
                    isPinchRunner && pinchRunnerRosterId ? 'text-slate-900' : 'text-slate-500'
                  }`}
                >
                  <option value="">
                    {rosterPlayers.length === 0
                      ? '尚無登錄球員（請於上方手動輸入）'
                      : '— 或從登錄名單選擇代跑球員 —'}
                  </option>
                  {runnerRosterGroups.teamPlayers.length > 0 && (
                    <optgroup label={activeTeamName || '本隊球員'}>
                      {runnerRosterGroups.teamPlayers.map((rp) => (
                        <option key={rp.id} value={rp.id} className="text-slate-900">
                          {rp.number ? `#${rp.number} ` : ''}
                          {rp.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {runnerRosterGroups.otherPlayers.length > 0 && (
                    <optgroup label="其他登錄球員">
                      {runnerRosterGroups.otherPlayers.map((rp) => (
                        <option key={rp.id} value={rp.id} className="text-slate-900">
                          {rp.number ? `#${rp.number} ` : ''}
                          {rp.name}
                          {rp.teamName ? `（${rp.teamName}）` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <label className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 flex items-center gap-2 shrink-0 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isChangeRunner}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsChangeRunner(checked);
                      if (checked) {
                        setIsPinchRunner(false);
                        setPinchRunnerRosterId('');
                        setPinchRunnerNumber('');
                        setDraftRunnerName(selectedQuickRunner ?? '');
                      } else {
                        setSelectedQuickRunner(null);
                      }
                    }}
                    className="w-4 h-4 accent-emerald-700 cursor-pointer"
                  />
                  <span className="text-sm font-bold text-slate-800 whitespace-nowrap">
                    變更跑者
                  </span>
                </label>
                <span className="text-xs font-semibold text-slate-500">
                  {isChangeRunner
                    ? selectedQuickRunner
                      ? `已選：${selectedQuickRunner}`
                      : '請從下方打序名單選擇球員'
                    : '勾選後可從下方快速帶入打序名單'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {activeLineup.map((p) => (
                  <button
                    key={p.order}
                    type="button"
                    disabled={!isChangeRunner}
                    onClick={() => {
                      setDraftRunnerName(p.name);
                      setSelectedQuickRunner(p.name);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      isChangeRunner && selectedQuickRunner === p.name
                        ? 'bg-amber-100 border-amber-500 text-amber-950 font-bold cursor-pointer'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-400 cursor-pointer'
                    }`}
                  >
                    {p.order}棒 {p.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={savingRunner}
                onClick={() => handleSaveRunnerName('')}
                className="min-h-[48px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                恢復預設
              </button>
              <button
                type="button"
                disabled={savingRunner || !canConfirmRunnerChange}
                onClick={() => handleSaveRunnerName()}
                className="min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {savingRunner ? '儲存中...' : '確認變更'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
