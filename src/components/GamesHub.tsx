import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  formatHalfInning,
  formatInningLabel,
  sumScores,
} from '../lib/baseballEngine';
import { deleteGameAndLogs } from '../lib/gameService';
import type { GameDoc } from '../types/baseball';

interface GamesHubProps {
  uid: string;
  games: GameDoc[];
  activeGameId: string | null;
  onSelectGame: (gameId: string) => void;
  onGoToLineupCreate: () => void;
  onNotify: (msg: string) => void;
}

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

  async function handleDeleteGame(gameId: string) {
    setDeletingId(gameId);
    try {
      await deleteGameAndLogs(uid, gameId);
      setConfirmDeleteId(null);
      onNotify('已從雲端刪除該場比賽記錄');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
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
              const awayScore = sumScores(g.awayInningScores);
              const homeScore = sumScores(g.homeInningScores);
              const isConfirming = confirmDeleteId === g.id;

              return (
                <div
                  key={g.id}
                  className={`py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                    isSelected ? 'bg-emerald-50/60 -mx-3 px-3 rounded-xl' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-slate-900 truncate">
                        {g.title}
                      </span>
                      {isSelected && (
                        <span className="text-xs font-bold text-emerald-700 shrink-0">
                          使用中
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 font-mono-tabular">
                      {g.awayTeamName} {awayScore} : {homeScore} {g.homeTeamName} ·{' '}
                      {formatInningLabel(g.inning)} {formatHalfInning(g.half)} ·{' '}
                      {g.status === 'completed' ? '已結束' : '進行中'} · {g.paCount} 打席
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onSelectGame(g.id)}
                          className={`min-h-[44px] px-4 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                            isSelected
                              ? 'bg-slate-900 text-white'
                              : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          {isSelected ? '前往記分' : '載入此場次'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(g.id)}
                          aria-label={`刪除 ${g.title}`}
                          className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 text-slate-500 hover:text-orange-700 hover:border-orange-300 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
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
