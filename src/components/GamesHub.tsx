import { ArrowUpDown, BarChart3, ChevronDown, ChevronUp, Download, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { computeCumulativeBattingStats, formatAvg } from '../lib/baseballEngine';
import { downloadCumulativeStatsCsv } from '../lib/csvExport';
import { deleteGameAndLogs, fetchGamePlateAppearancesOnce } from '../lib/gameService';
import type { GameDoc, PlateAppearanceDoc } from '../types/baseball';

interface GamesHubProps {
  uid: string;
  games: GameDoc[];
  activeGameId: string | null;
  onSelectGame: (gameId: string) => void;
  onGoToLineupCreate: () => void;
  onNotify: (msg: string) => void;
}

type SortKey = 'avg' | 'ops' | 'h' | 'hr' | 'rbi' | 'r' | 'pa' | 'games';

const gamePasCache = new Map<string, { paCount: number; pas: PlateAppearanceDoc[] }>();

export function GamesHub({
  uid,
  games,
  activeGameId,
  onSelectGame,
  onGoToLineupCreate,
  onNotify,
}: GamesHubProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [pasByGame, setPasByGame] = useState<Record<string, PlateAppearanceDoc[]>>({});
  const [loadingStats, setLoadingStats] = useState(false);
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('avg');
  const [showAllPlayers, setShowAllPlayers] = useState(false);

  const loadAllGamePas = useCallback(
    async (forceRefresh = false) => {
      const gamesWithPas = games.filter((g) => g.paCount > 0).slice(0, 50);
      if (gamesWithPas.length === 0) {
        setPasByGame({});
        return;
      }

      const nextMap: Record<string, PlateAppearanceDoc[]> = {};
      const toFetch: GameDoc[] = [];

      for (const g of gamesWithPas) {
        const cacheKey = `${uid}:${g.id}`;
        const cached = gamePasCache.get(cacheKey);
        if (!forceRefresh && cached && cached.paCount === g.paCount) {
          nextMap[g.id] = cached.pas;
        } else {
          toFetch.push(g);
        }
      }

      if (toFetch.length === 0) {
        setPasByGame(nextMap);
        return;
      }

      setLoadingStats(true);
      try {
        const results = await Promise.all(
          toFetch.map(async (g) => {
            const list = await fetchGamePlateAppearancesOnce(uid, g.id);
            gamePasCache.set(`${uid}:${g.id}`, { paCount: g.paCount, pas: list });
            return [g.id, list] as const;
          })
        );
        for (const [id, list] of results) {
          nextMap[id] = list;
        }
        setPasByGame(nextMap);
      } finally {
        setLoadingStats(false);
      }
    },
    [uid, games]
  );

  useEffect(() => {
    void loadAllGamePas(false);
  }, [loadAllGamePas]);

  const scopedGames = useMemo(
    () =>
      statusFilter === 'completed'
        ? games.filter((g) => g.status === 'completed')
        : games,
    [games, statusFilter]
  );

  const cumulative = useMemo(
    () => computeCumulativeBattingStats(scopedGames, pasByGame, teamFilter),
    [scopedGames, pasByGame, teamFilter]
  );

  useEffect(() => {
    if (teamFilter !== 'ALL' && !cumulative.teamOptions.includes(teamFilter)) {
      setTeamFilter('ALL');
    }
  }, [teamFilter, cumulative.teamOptions]);

  const displayedRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = q
      ? cumulative.rows.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.number.toLowerCase().includes(q) ||
            r.teamNames.some((t) => t.toLowerCase().includes(q))
        )
      : [...cumulative.rows];

    filtered.sort((a, b) => {
      if (sortBy === 'avg') {
        if (b.avg !== a.avg) return b.avg - a.avg;
      } else if (sortBy === 'ops') {
        if (b.ops !== a.ops) return b.ops - a.ops;
      } else if (sortBy === 'h') {
        if (b.h !== a.h) return b.h - a.h;
      } else if (sortBy === 'hr') {
        if (b.hr !== a.hr) return b.hr - a.hr;
      } else if (sortBy === 'rbi') {
        if (b.rbi !== a.rbi) return b.rbi - a.rbi;
      } else if (sortBy === 'r') {
        if (b.r !== a.r) return b.r - a.r;
      } else if (sortBy === 'pa') {
        if (b.pa !== a.pa) return b.pa - a.pa;
      } else if (sortBy === 'games') {
        if (b.games !== a.games) return b.games - a.games;
      }
      if (b.h !== a.h) return b.h - a.h;
      if (b.pa !== a.pa) return b.pa - a.pa;
      return a.name.localeCompare(b.name, 'zh-Hant');
    });

    return filtered;
  }, [cumulative.rows, searchTerm, sortBy]);

  async function handleDeleteGame(gameId: string) {
    setDeletingId(gameId);
    try {
      await deleteGameAndLogs(uid, gameId);
      gamePasCache.delete(`${uid}:${gameId}`);
      setConfirmDeleteId(null);
      onNotify('已從雲端刪除該場比賽記錄');
    } finally {
      setDeletingId(null);
    }
  }

  function handleExportCumulativeStats() {
    if (displayedRows.length === 0) return;
    downloadCumulativeStatsCsv({
      rows: displayedRows,
      totals: cumulative.totals,
      gameCountWithPas: cumulative.gameCountWithPas,
      totalPas: cumulative.totalPas,
      statusFilter,
      teamFilter,
      includeTotals: searchTerm.trim() === '',
    });
    onNotify('已匯出累計打擊成績 CSV 檔案');
  }

  return (
    <div className="space-y-6">
      {/* 所有比賽場次累積打擊成績 */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-emerald-700" />
              <span>累計打擊成績</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
              統計 <span className="font-bold text-slate-700">{cumulative.gameCountWithPas}</span> 場有記錄比賽 · 共{' '}
              <span className="font-bold text-slate-700">{cumulative.totalPas}</span> 打席 ·{' '}
              <span className="font-bold text-slate-700">{cumulative.rows.length}</span> 位打者
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingStats || displayedRows.length === 0}
              onClick={handleExportCumulativeStats}
              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              <span>匯出打擊成績</span>
            </button>

            <button
              type="button"
              disabled={loadingStats}
              onClick={() => void loadAllGamePas(true)}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
              <span>{loadingStats ? '統計中...' : '重新整理統計'}</span>
            </button>
          </div>
        </div>

        {/* 篩選與排序控制列 */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  statusFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                全部場次
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('completed')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  statusFilter === 'completed'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                僅已結束
              </button>
            </div>

            {cumulative.teamOptions.length > 0 && (
              <select
                aria-label="依隊伍篩選累積打擊成績"
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-700 cursor-pointer"
              >
                <option value="ALL">全部隊伍</option>
                {cumulative.teamOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial sm:w-52">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="搜尋球員或背號..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-700"
              />
            </div>

            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
              <select
                aria-label="排序累積打擊成績"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-700 cursor-pointer"
              >
                <option value="avg">依打擊率 AVG</option>
                <option value="ops">依 OPS</option>
                <option value="h">依安打數 H</option>
                <option value="hr">依全壘打 HR</option>
                <option value="rbi">依打點 RBI</option>
                <option value="r">依得分 R</option>
                <option value="pa">依打席 PA</option>
                <option value="games">依出賽場次</option>
              </select>
            </label>
          </div>
        </div>

        {loadingStats && cumulative.rows.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            正在彙整所有場次的累積打擊數據...
          </div>
        ) : displayedRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-sm text-slate-500">
            {cumulative.rows.length === 0
              ? '目前所選場次尚無打席記錄，完成打席記錄後即會自動累積統計'
              : '沒有符合搜尋或篩選條件的球員成績'}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto border-t border-slate-200 pt-2">
              <table className="w-full text-[11px] sm:text-sm font-mono-tabular border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] sm:text-xs text-slate-500">
                    <th className="sticky left-0 z-10 bg-white py-2 pr-3 text-left font-sans font-bold whitespace-nowrap border-r border-slate-100">
                      球員
                    </th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">場次</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">PA</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">AB</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap font-bold text-slate-900">H</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">1B</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">2B</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">3B</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">HR</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">RBI</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap font-bold text-amber-800">R</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">BB</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">HBP</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">SO</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap font-bold text-emerald-700">
                      AVG
                    </th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">OBP</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap">SLG</th>
                    <th className="py-2 px-2 text-center whitespace-nowrap font-bold text-slate-900">
                      OPS
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(showAllPlayers ? displayedRows : displayedRows.slice(0, 20)).map((row) => (
                  <tr key={row.name} className="group hover:bg-slate-50">
                    <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 py-2.5 pr-3 font-sans whitespace-nowrap border-r border-slate-100 max-w-[150px] sm:max-w-[200px]">
                      <div className="flex items-center gap-1.5 truncate">
                        {row.number && (
                          <span className="text-[10px] sm:text-xs font-mono-tabular font-bold text-slate-500 shrink-0">
                            #{row.number}
                          </span>
                        )}
                        <span className="font-bold text-slate-900 truncate">{row.name}</span>
                        {teamFilter === 'ALL' && row.teamNames.length > 0 && (
                          <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold shrink-0">
                            {row.teamNames.join(' / ')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center text-slate-600">{row.games}</td>
                    <td className="py-2.5 px-2 text-center text-slate-600">{row.pa}</td>
                    <td className="py-2.5 px-2 text-center text-slate-700">{row.ab}</td>
                    <td className="py-2.5 px-2 text-center font-bold text-slate-900">{row.h}</td>
                    <td className="py-2.5 px-2 text-center text-slate-600">{row.singles}</td>
                    <td className="py-2.5 px-2 text-center text-slate-600">{row.doubles}</td>
                    <td className="py-2.5 px-2 text-center text-slate-600">{row.triples}</td>
                    <td className="py-2.5 px-2 text-center text-slate-700">{row.hr}</td>
                    <td className="py-2.5 px-2 text-center font-semibold text-slate-900">
                      {row.rbi}
                    </td>
                    <td className="py-2.5 px-2 text-center font-semibold text-amber-800">
                      {row.r}
                    </td>
                    <td className="py-2.5 px-2 text-center text-slate-600">{row.bb}</td>
                    <td className="py-2.5 px-2 text-center text-slate-600">{row.hbp}</td>
                    <td className="py-2.5 px-2 text-center text-slate-600">{row.so}</td>
                    <td className="py-2.5 px-2 text-center font-bold text-emerald-700">
                      {formatAvg(row.avg)}
                    </td>
                    <td className="py-2.5 px-2 text-center text-slate-700">
                      {formatAvg(row.obp)}
                    </td>
                    <td className="py-2.5 px-2 text-center text-slate-700">
                      {formatAvg(row.slg)}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-slate-900">
                      {formatAvg(row.ops)}
                    </td>
                  </tr>
                ))}
              </tbody>
              {searchTerm.trim() === '' && (
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                    <td className="sticky left-0 z-10 bg-slate-50 py-2.5 pr-3 font-sans text-slate-900 whitespace-nowrap border-r border-slate-200">
                      全部合計
                    </td>
                    <td className="py-2.5 px-2 text-center text-slate-700">
                      {cumulative.totals.games}
                    </td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.pa}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.ab}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.h}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.singles}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.doubles}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.triples}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.hr}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.rbi}</td>
                    <td className="py-2.5 px-2 text-center text-amber-800">{cumulative.totals.r}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.bb}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.hbp}</td>
                    <td className="py-2.5 px-2 text-center">{cumulative.totals.so}</td>
                    <td className="py-2.5 px-2 text-center text-emerald-700">
                      {formatAvg(cumulative.totals.avg)}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      {formatAvg(cumulative.totals.obp)}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      {formatAvg(cumulative.totals.slg)}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      {formatAvg(cumulative.totals.ops)}
                    </td>
                  </tr>
                </tfoot>
              )}
              </table>
            </div>

            {displayedRows.length > 20 && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setShowAllPlayers((prev) => !prev)}
                  className="min-h-[40px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {showAllPlayers ? (
                    <>
                      <ChevronUp className="w-4 h-4" />
                      <span>收合顯示前 20 位球員</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4" />
                      <span>展開全部（共 {displayedRows.length} 位球員，尚有 {displayedRows.length - 20} 位）</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">雲端比賽場次</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              共 <span className="font-mono-tabular">{games.length}</span> 場記錄
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToLineupCreate}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>建立新比賽與打序</span>
          </button>
        </div>

        {games.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">目前沒有任何雲端比賽記錄</p>
            <button
              type="button"
              onClick={onGoToLineupCreate}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>前往打序頁建立第一場比賽</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {games.map((g) => {
              const isSelected = g.id === activeGameId;
              const isConfirming = confirmDeleteId === g.id;

              return (
                <div
                  key={g.id}
                  className={`py-2 flex flex-wrap sm:flex-nowrap items-center gap-2.5 ${
                    isSelected ? 'bg-emerald-50/60 -mx-3 px-3 rounded-xl' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectGame(g.id)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {isSelected ? '前往記分' : '載入此場次'}
                  </button>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      {g.gameDate && (
                        <span className="text-xs font-mono-tabular font-semibold text-slate-500 shrink-0">
                          {g.gameDate}
                        </span>
                      )}
                      <span className="text-sm sm:text-base font-bold text-slate-900 truncate">
                        {g.title}
                      </span>
                    </div>
                    <div>
                      <span className="inline-block text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                        {g.awayTeamName} vs {g.homeTeamName}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    {!isConfirming ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(g.id)}
                        aria-label={`刪除 ${g.title}`}
                        className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 text-slate-500 hover:text-orange-700 hover:border-orange-300 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === g.id}
                          onClick={() => handleDeleteGame(g.id)}
                          className="min-h-[40px] px-3 rounded-lg bg-orange-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {deletingId === g.id ? '刪除中...' : '確認刪除'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
