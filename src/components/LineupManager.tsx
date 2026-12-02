import { Check, Minus, Plus, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createDefaultLineup } from '../lib/baseballEngine';
import { createNewGame, updateGameTeamsAndLineups } from '../lib/gameService';
import type { GameDoc, PlayerSlot, TeamSide } from '../types/baseball';

interface LineupManagerProps {
  uid: string;
  game: GameDoc | null;
  onGameCreated: (gameId: string) => void;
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

export function LineupManager({
  uid,
  game,
  onGameCreated,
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
          <h2 className="text-lg font-bold text-slate-900">先發名單輸入</h2>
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

                    <div className="min-w-0">
                      <input
                        type="text"
                        aria-label={`${slot.order}棒球員姓名`}
                        placeholder="球員姓名"
                        disabled={isCompleted}
                        maxLength={40}
                        value={slot.name}
                        onChange={(e) => updateSlot(slot.order, 'name', e.target.value)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-emerald-700 disabled:bg-slate-100"
                      />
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
