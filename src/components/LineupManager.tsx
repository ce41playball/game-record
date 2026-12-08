import { Check, ChevronDown, ListFilter, Minus, Pencil, Plus, RotateCcw, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createDefaultLineup } from '../lib/baseballEngine';
import { createNewGame, updateGameTeamsAndLineups } from '../lib/gameService';
import type { GameDoc, PlayerSlot, RosterPlayerDoc, TeamSide } from '../types/baseball';

interface LineupManagerProps {
  uid: string;
  game: GameDoc | null;
  rosterPlayers: RosterPlayerDoc[];
  onGameCreated: (gameId: string) => void;
  onGoToRoster?: () => void;
  onNotify: (msg: string) => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const POSITION_OPTIONS = ['投', '捕', '一', '二', '三', '遊', '左', '中', '右', 'DH'] as const;

function compareByJerseyNumber(a: RosterPlayerDoc, b: RosterPlayerDoc): number {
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

export function LineupManager({
  uid,
  game,
  rosterPlayers,
  onGameCreated,
  onGoToRoster,
  onNotify,
}: LineupManagerProps) {
  // Game Metadata & Create New Game state
  const [newAwayName, setNewAwayName] = useState(game?.awayTeamName || '藍鷹隊');
  const [newHomeName, setNewHomeName] = useState(game?.homeTeamName || '紅獅隊');
  const [newCustomTitle, setNewCustomTitle] = useState(game?.title ?? '');
  const [newGameDate, setNewGameDate] = useState(game?.gameDate || getTodayDateString());
  const [newVenue, setNewVenue] = useState(game?.venue ?? '');
  const [creating, setCreating] = useState(false);

  // Active Game Lineup Editor state
  const [activeSide, setActiveSide] = useState<TeamSide>(
    game?.half === 'bottom' ? 'home' : 'away'
  );
  const [awayLineup, setAwayLineup] = useState<PlayerSlot[]>(game?.awayLineup ?? []);
  const [homeLineup, setHomeLineup] = useState<PlayerSlot[]>(game?.homeLineup ?? []);
  const [saving, setSaving] = useState(false);
  const [manualInputSlots, setManualInputSlots] = useState<Record<string, boolean>>({});

  const isCompleted = game?.status === 'completed';
  const dirtyRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const latestDraftRef = useRef({
    gameId: game?.id ?? '',
    isCompleted: Boolean(isCompleted),
    title: newCustomTitle,
    awayName: newAwayName,
    homeName: newHomeName,
    awayLineup,
    homeLineup,
    gameDate: newGameDate,
    venue: newVenue,
  });

  latestDraftRef.current = {
    gameId: game?.id ?? '',
    isCompleted: Boolean(isCompleted),
    title: newCustomTitle,
    awayName: newAwayName,
    homeName: newHomeName,
    awayLineup,
    homeLineup,
    gameDate: newGameDate,
    venue: newVenue,
  };

  function flushAutoSave() {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const d = latestDraftRef.current;
    if (!dirtyRef.current || !d.gameId || d.isCompleted) return;
    dirtyRef.current = false;
    void updateGameTeamsAndLineups(
      d.gameId,
      d.title,
      d.awayName,
      d.homeName,
      d.awayLineup,
      d.homeLineup,
      d.gameDate,
      d.venue
    );
  }

  function scheduleAutoSave() {
    dirtyRef.current = true;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      flushAutoSave();
    }, 500);
  }

  useEffect(() => {
    if (!game) return;
    dirtyRef.current = false;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setNewCustomTitle(game.title ?? '');
    setNewGameDate(game.gameDate || getTodayDateString());
    setNewVenue(game.venue ?? '');
    setNewAwayName(game.awayTeamName || '藍鷹隊');
    setNewHomeName(game.homeTeamName || '紅獅隊');
  }, [game?.id]);

  useEffect(() => {
    if (!game || dirtyRef.current) return;
    setAwayLineup(game.awayLineup);
    setHomeLineup(game.homeLineup);
  }, [game?.id, game?.awayLineup, game?.homeLineup]);

  useEffect(() => {
    return () => {
      flushAutoSave();
    };
  }, []);

  async function handleCreateGame(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    dirtyRef.current = false;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setCreating(true);
    try {
      const id = await createNewGame(
        uid,
        newAwayName,
        newHomeName,
        newCustomTitle,
        newGameDate,
        newVenue
      );
      onGameCreated(id);
      onNotify('已建立新比賽，請於下方建檔先發球員資料');
    } finally {
      setCreating(false);
    }
  }

  const currentLineup = activeSide === 'away' ? awayLineup : homeLineup;
  const currentBatterIndex =
    game == null ? 0 : activeSide === 'away' ? game.awayBatterIndex : game.homeBatterIndex;
  const activeTeamName = (activeSide === 'away' ? newAwayName : newHomeName).trim();

  const groupedRoster = useMemo(() => {
    const teamMatched: RosterPlayerDoc[] = [];
    const others: RosterPlayerDoc[] = [];
    for (const p of rosterPlayers) {
      if (activeTeamName && p.teamName.trim() === activeTeamName) {
        teamMatched.push(p);
      } else {
        others.push(p);
      }
    }
    teamMatched.sort(compareByJerseyNumber);
    others.sort(compareByJerseyNumber);
    return { teamMatched, others };
  }, [rosterPlayers, activeTeamName]);

  const duplicateNameSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of currentLineup) {
      const trimmed = s.name.trim();
      if (!trimmed) continue;
      counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [n, count] of counts.entries()) {
      if (count > 1) dups.add(n);
    }
    return dups;
  }, [currentLineup]);

  function updateSlot(
    order: number,
    field: 'name' | 'number' | 'position',
    value: string
  ) {
    const maxLen = field === 'name' ? 40 : field === 'position' ? 12 : 10;
    const updater = (prev: PlayerSlot[]) =>
      prev.map((slot) =>
        slot.order === order
          ? {
              ...slot,
              [field]: value.slice(0, maxLen),
            }
          : slot
      );
    if (activeSide === 'away') {
      setAwayLineup(updater);
    } else {
      setHomeLineup(updater);
    }
    scheduleAutoSave();
  }

  function applyRosterPlayerToSlot(order: number, player: RosterPlayerDoc) {
    const updater = (prev: PlayerSlot[]) =>
      prev.map((slot) =>
        slot.order === order
          ? {
              ...slot,
              name: player.name.slice(0, 40),
              number: player.number ? player.number.slice(0, 10) : slot.number,
              position: player.defaultPosition
                ? player.defaultPosition.slice(0, 12)
                : slot.position ?? '',
            }
          : slot
      );
    if (activeSide === 'away') {
      setAwayLineup(updater);
    } else {
      setHomeLineup(updater);
    }
    scheduleAutoSave();
  }

  function handleAddBatterSlot() {
    if (!game || isCompleted) return;
    if (currentLineup.length >= 30) return;
    const nextOrder = currentLineup.length + 1;
    const teamName =
      activeSide === 'away'
        ? newAwayName.trim() || '客隊'
        : newHomeName.trim() || '主隊';
    const newSlot: PlayerSlot = {
      order: nextOrder,
      name: `${teamName} ${nextOrder}棒`,
      number: String(nextOrder),
      position: '',
    };
    if (activeSide === 'away') {
      setAwayLineup((prev) => [...prev, newSlot]);
    } else {
      setHomeLineup((prev) => [...prev, newSlot]);
    }
    scheduleAutoSave();
    onNotify(`已新增${activeSide === 'away' ? '客隊' : '主隊'}第 ${nextOrder} 棒`);
  }

  function handleRemoveBatterSlot() {
    if (!game || isCompleted) return;
    if (currentLineup.length <= 9) return;
    const removedOrder = currentLineup.length;
    if (activeSide === 'away') {
      setAwayLineup((prev) => prev.slice(0, -1));
    } else {
      setHomeLineup((prev) => prev.slice(0, -1));
    }
    scheduleAutoSave();
    onNotify(`已刪除${activeSide === 'away' ? '客隊' : '主隊'}第 ${removedOrder} 棒`);
  }

  function handleResetTeamLineup() {
    const teamName = activeSide === 'away' ? newAwayName : newHomeName;
    const defaults = createDefaultLineup(teamName || (activeSide === 'away' ? '客隊' : '主隊'));
    if (activeSide === 'away') {
      setAwayLineup(defaults);
    } else {
      setHomeLineup(defaults);
    }
    scheduleAutoSave();
  }

  async function handleSave() {
    if (!game || isCompleted) return;
    dirtyRef.current = false;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setSaving(true);
    try {
      await updateGameTeamsAndLineups(
        game.id,
        newCustomTitle,
        newAwayName,
        newHomeName,
        awayLineup,
        homeLineup,
        newGameDate,
        newVenue
      );
      onNotify('比賽資訊與先發打序已儲存至雲端');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 建立新比賽（移動至打序頁面，可同頁建立並立即建檔先發球員） */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">建立新比賽</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            建立後將立即切換為本頁目前比賽，可直接於下方編輯主客隊 1–9 棒守位、背號與球員姓名
          </p>
        </div>

        <form
          onSubmit={handleCreateGame}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center"
        >
          <label className="sm:col-span-2 lg:col-span-4 flex items-center gap-2.5">
            <span className="w-[68px] shrink-0 text-xs font-semibold text-slate-700 whitespace-nowrap">
              賽事名稱
            </span>
            <input
              type="text"
              maxLength={120}
              placeholder="選填，例如：春季聯盟週日賽"
              value={newCustomTitle}
              onChange={(e) => setNewCustomTitle(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-emerald-700"
            />
          </label>

          <label className="lg:col-span-4 flex items-center gap-2.5">
            <span className="w-[68px] shrink-0 text-xs font-semibold text-slate-700 whitespace-nowrap">
              比賽日期
            </span>
            <input
              type="date"
              maxLength={20}
              value={newGameDate}
              onChange={(e) => setNewGameDate(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-emerald-700"
            />
          </label>

          <label className="lg:col-span-4 flex items-center gap-2.5">
            <span className="w-[68px] shrink-0 text-xs font-semibold text-slate-700 whitespace-nowrap">
              比賽球場
            </span>
            <input
              type="text"
              maxLength={80}
              placeholder="選填，例如：天母棒球場"
              value={newVenue}
              onChange={(e) => setNewVenue(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-emerald-700"
            />
          </label>

          <label className="lg:col-span-5 flex items-center gap-2.5">
            <span className="w-[68px] shrink-0 text-xs font-semibold text-slate-700 whitespace-nowrap">
              客隊名稱
            </span>
            <input
              type="text"
              required
              maxLength={40}
              placeholder="先攻隊伍名稱"
              value={newAwayName}
              onChange={(e) => setNewAwayName(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:border-emerald-700"
            />
          </label>

          <label className="lg:col-span-5 flex items-center gap-2.5">
            <span className="w-[68px] shrink-0 text-xs font-semibold text-slate-700 whitespace-nowrap">
              主隊名稱
            </span>
            <input
              type="text"
              required
              maxLength={40}
              placeholder="後攻隊伍名稱"
              value={newHomeName}
              onChange={(e) => setNewHomeName(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:border-emerald-700"
            />
          </label>

          <button
            type="submit"
            disabled={creating}
            className="sm:col-span-2 lg:col-span-2 w-full min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? '建立中...' : '建立比賽'}</span>
          </button>
        </form>
      </section>

      {game && (
        <section className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">先發名單輸入</h2>
            {onGoToRoster && (
              <button
                type="button"
                onClick={onGoToRoster}
                className="min-h-[36px] px-3 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  {rosterPlayers.length > 0
                    ? `管理球員名單（${rosterPlayers.length} 位）`
                    : '前往登錄球員名單'}
                </span>
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveSide('away')}
                className={`min-h-[40px] px-3.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeSide === 'away'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                客隊 · {newAwayName.trim() || '客隊'}
              </button>
              <button
                type="button"
                onClick={() => setActiveSide('home')}
                className={`min-h-[40px] px-3.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeSide === 'home'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                主隊 · {newHomeName.trim() || '主隊'}
              </button>
            </div>

            {!isCompleted && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetTeamLineup}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>重設預設棒次</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? '儲存中...' : '儲存名單變更'}</span>
                </button>
              </div>
            )}
          </div>

            {/* 表頭：棒次、守位、背號、球員姓名 */}
            <div className="grid grid-cols-[48px_68px_52px_1fr] sm:grid-cols-[60px_84px_72px_1fr] items-center gap-1.5 sm:gap-2 pb-1.5 border-b border-slate-200 text-xs font-bold text-slate-600">
              <div className="text-center">棒次</div>
              <div className="text-center">守位</div>
              <div className="text-center">背號</div>
              <div className="pl-1">球員姓名</div>
            </div>

            <div className="divide-y divide-slate-100">
              {currentLineup.map((slot, idx) => {
                const isCurrentBatter = idx === currentBatterIndex;
                const currentPos = slot.position ?? '';
                const hasCustomPos =
                  currentPos !== '' &&
                  !(POSITION_OPTIONS as readonly string[]).includes(currentPos);
                const slotKey = `${activeSide}_${slot.order}`;
                const useManualInput =
                  rosterPlayers.length === 0 || Boolean(manualInputSlots[slotKey]);
                const matchedRosterPlayer =
                  rosterPlayers.find(
                    (p) =>
                      p.name === slot.name &&
                      activeTeamName !== '' &&
                      p.teamName.trim() === activeTeamName
                  ) ??
                  rosterPlayers.find(
                    (p) => p.name === slot.name && p.number === slot.number
                  ) ??
                  rosterPlayers.find((p) => p.name === slot.name);
                const isDuplicateName = duplicateNameSet.has(slot.name.trim());

                return (
                  <div
                    key={slot.order}
                    className={`py-1.5 grid grid-cols-[48px_68px_52px_1fr] sm:grid-cols-[60px_84px_72px_1fr] items-center gap-1.5 sm:gap-2 ${
                      isCurrentBatter ? 'bg-emerald-50/70 -mx-1.5 px-1.5 rounded-xl' : ''
                    }`}
                  >
                    <div className="text-center">
                      <span
                        className={`font-display text-lg font-bold tabular-nums leading-none block ${
                          isCurrentBatter ? 'text-emerald-700' : 'text-slate-800'
                        }`}
                      >
                        {slot.order}棒
                      </span>
                      {isCurrentBatter && (
                        <span className="text-[10px] font-bold text-emerald-700 block leading-tight mt-0.5">
                          輪值
                        </span>
                      )}
                    </div>

                    <div>
                      <select
                        aria-label={`${slot.order}棒守備位置`}
                        disabled={isCompleted}
                        value={currentPos}
                        onChange={(e) => updateSlot(slot.order, 'position', e.target.value)}
                        className={`w-full min-h-[38px] px-1 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-center focus:outline-none focus:border-emerald-700 disabled:bg-slate-100 cursor-pointer ${
                          currentPos ? 'text-slate-900' : 'text-slate-400'
                        }`}
                      >
                        <option value="">守位</option>
                        {hasCustomPos && <option value={currentPos}>{currentPos}</option>}
                        {POSITION_OPTIONS.map((pos) => (
                          <option key={pos} value={pos} className="text-slate-900">
                            {pos}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <input
                        type="text"
                        aria-label={`${slot.order}棒背號`}
                        placeholder="背號"
                        disabled={isCompleted}
                        maxLength={10}
                        value={slot.number}
                        onChange={(e) => updateSlot(slot.order, 'number', e.target.value)}
                        className="w-full min-h-[38px] px-1.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-mono-tabular text-center text-slate-900 focus:outline-none focus:border-emerald-700 disabled:bg-slate-100"
                      />
                    </div>

                    <div className="min-w-0 flex items-center gap-1">
                      {useManualInput ? (
                        <>
                          <input
                            type="text"
                            aria-label={`${slot.order}棒球員姓名`}
                            placeholder="球員姓名"
                            disabled={isCompleted}
                            maxLength={40}
                            value={slot.name}
                            onChange={(e) => updateSlot(slot.order, 'name', e.target.value)}
                            className={`flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg border text-xs sm:text-sm font-medium focus:outline-none ${
                              isDuplicateName
                                ? 'border-red-700 bg-red-600 text-white placeholder:text-red-100 focus:border-red-800'
                                : 'border-slate-300 bg-white text-slate-900 focus:border-emerald-700 disabled:bg-slate-100'
                            }`}
                          />
                          {rosterPlayers.length > 0 && !isCompleted && (
                            <button
                              type="button"
                              title="改以選單選擇球員"
                              aria-label={`第${slot.order}棒改以選單選擇`}
                              onClick={() =>
                                setManualInputSlots((prev) => ({
                                  ...prev,
                                  [slotKey]: false,
                                }))
                              }
                              className="shrink-0 min-h-[38px] px-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <ListFilter className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">選單</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <div className="relative flex-1 min-w-0">
                            <select
                              aria-label={`${slot.order}棒選擇球員`}
                              disabled={isCompleted}
                              value={matchedRosterPlayer ? matchedRosterPlayer.id : '__current__'}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === '__manual__') {
                                  setManualInputSlots((prev) => ({
                                    ...prev,
                                    [slotKey]: true,
                                  }));
                                  return;
                                }
                                const selected = rosterPlayers.find((p) => p.id === val);
                                if (selected) {
                                  applyRosterPlayerToSlot(slot.order, selected);
                                }
                              }}
                              className={`w-full min-h-[38px] px-2 pr-7 rounded-lg border text-xs sm:text-sm font-medium text-transparent appearance-none focus:outline-none cursor-pointer ${
                                isDuplicateName
                                  ? 'border-red-700 bg-red-600 focus:border-red-800'
                                  : 'border-slate-300 bg-white focus:border-emerald-700 disabled:bg-slate-100'
                              }`}
                            >
                              {!matchedRosterPlayer && (
                                <option value="__current__" className="text-slate-900 bg-white">
                                  {slot.name || '請選擇登錄球員...'}
                                </option>
                              )}
                              {groupedRoster.teamMatched.length > 0 ? (
                                <>
                                  <optgroup
                                    label={`${activeTeamName} 球員`}
                                    className="text-slate-700 bg-white font-semibold"
                                  >
                                    {groupedRoster.teamMatched.map((p) => (
                                      <option
                                        key={p.id}
                                        value={p.id}
                                        className="text-slate-900 bg-white font-medium"
                                      >
                                        {p.number ? `#${p.number} ` : ''}
                                        {p.name}
                                      </option>
                                    ))}
                                  </optgroup>
                                  {groupedRoster.others.length > 0 && (
                                    <optgroup
                                      label="其他登錄球員"
                                      className="text-slate-700 bg-white font-semibold"
                                    >
                                      {groupedRoster.others.map((p) => (
                                        <option
                                          key={p.id}
                                          value={p.id}
                                          className="text-slate-900 bg-white font-medium"
                                        >
                                          {p.number ? `#${p.number} ` : ''}
                                          {p.name}
                                        </option>
                                      ))}
                                    </optgroup>
                                  )}
                                </>
                              ) : (
                                groupedRoster.others.map((p) => (
                                  <option
                                    key={p.id}
                                    value={p.id}
                                    className="text-slate-900 bg-white font-medium"
                                  >
                                    {p.number ? `#${p.number} ` : ''}
                                    {p.name}
                                  </option>
                                ))
                              )}
                              <option value="__manual__" className="text-slate-900 bg-white">
                                手動輸入姓名...
                              </option>
                            </select>
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute inset-y-0 left-0 right-7 flex items-center px-2 text-xs sm:text-sm font-medium truncate ${
                                isDuplicateName
                                  ? 'text-white font-bold'
                                  : slot.name
                                  ? 'text-slate-900'
                                  : 'text-slate-400'
                              }`}
                            >
                              {slot.name || '請選擇登錄球員...'}
                            </span>
                            <ChevronDown
                              aria-hidden="true"
                              className={`pointer-events-none w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 ${
                                isDuplicateName ? 'text-white' : 'text-slate-500'
                              }`}
                            />
                          </div>
                          {!isCompleted && (
                            <button
                              type="button"
                              title="手動輸入球員姓名"
                              aria-label={`第${slot.order}棒手動輸入`}
                              onClick={() =>
                                setManualInputSlots((prev) => ({
                                  ...prev,
                                  [slotKey]: true,
                                }))
                              }
                              className="shrink-0 min-h-[38px] px-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">手動</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {!isCompleted && (
              <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={currentLineup.length >= 30}
                  onClick={handleAddBatterSlot}
                  className="w-full min-h-[42px] px-3 rounded-xl border-2 border-dashed border-emerald-500 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>棒次＋（新增第 {currentLineup.length + 1} 棒）</span>
                </button>

                <button
                  type="button"
                  disabled={currentLineup.length <= 9}
                  onClick={handleRemoveBatterSlot}
                  className="w-full min-h-[42px] px-3 rounded-xl border-2 border-dashed border-rose-400 bg-rose-50/70 hover:bg-rose-100 text-rose-800 text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Minus className="w-4 h-4" />
                  <span>
                    {currentLineup.length > 9
                      ? `棒次－（刪除第 ${currentLineup.length} 棒）`
                      : '棒次－（最少 9 棒）'}
                  </span>
                </button>
              </div>
            )}
          </section>
      )}
    </div>
  );
}
