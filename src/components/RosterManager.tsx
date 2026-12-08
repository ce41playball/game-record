import { Check, Pencil, Plus, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  addRosterPlayer,
  deleteRosterPlayer,
  updateRosterPlayer,
} from '../lib/gameService';
import type { RosterPlayerDoc } from '../types/baseball';

interface RosterManagerProps {
  uid: string;
  players: RosterPlayerDoc[];
  onNotify: (msg: string) => void;
  onGoToLineup: () => void;
}

const POSITION_OPTIONS = ['投', '捕', '一', '二', '三', '遊', '左', '中', '右', 'DH'] as const;

export function RosterManager({
  uid,
  players,
  onNotify,
  onGoToLineup,
}: RosterManagerProps) {
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [defaultPosition, setDefaultPosition] = useState('');
  const [teamName, setTeamName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [selectedTeamFilter, setSelectedTeamFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNumber, setEditNumber] = useState('');
  const [editPosition, setEditPosition] = useState('');
  const [editTeamName, setEditTeamName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const teamNames = useMemo(() => {
    const set = new Set<string>();
    for (const p of players) {
      if (p.teamName && p.teamName.trim()) {
        set.add(p.teamName.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  }, [players]);

  const hasUnassigned = useMemo(
    () => players.some((p) => !p.teamName || !p.teamName.trim()),
    [players]
  );

  const duplicateNameSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of players) {
      const trimmed = p.name.trim();
      if (!trimmed) continue;
      counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [n, count] of counts.entries()) {
      if (count > 1) dups.add(n);
    }
    return dups;
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return players.filter((p) => {
      if (selectedTeamFilter === 'UNASSIGNED') {
        if (p.teamName && p.teamName.trim()) return false;
      } else if (selectedTeamFilter !== 'ALL') {
        if ((p.teamName || '').trim() !== selectedTeamFilter) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.number.toLowerCase().includes(q) ||
        (p.teamName || '').toLowerCase().includes(q) ||
        (p.defaultPosition || '').toLowerCase().includes(q)
      );
    });
  }, [players, selectedTeamFilter, searchTerm]);

  async function handleAddPlayer(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      onNotify('請輸入球員姓名');
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    try {
      await addRosterPlayer(uid, {
        name: cleanName,
        number,
        defaultPosition,
        teamName,
      });
      setName('');
      setNumber('');
      setDefaultPosition('');
      onNotify(`已登錄球員「${cleanName}」`);
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(player: RosterPlayerDoc) {
    setConfirmDeleteId(null);
    setEditingId(player.id);
    setEditName(player.name);
    setEditNumber(player.number);
    setEditPosition(player.defaultPosition || '');
    setEditTeamName(player.teamName || '');
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function handleSaveEdit(playerId: string) {
    const cleanName = editName.trim();
    if (!cleanName) {
      onNotify('球員姓名不可空白');
      return;
    }
    if (savingEdit) return;
    setSavingEdit(true);
    try {
      await updateRosterPlayer(playerId, {
        name: cleanName,
        number: editNumber,
        defaultPosition: editPosition,
        teamName: editTeamName,
      });
      setEditingId(null);
      onNotify(`已更新球員「${cleanName}」資料`);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(player: RosterPlayerDoc) {
    if (deletingId) return;
    setDeletingId(player.id);
    try {
      await deleteRosterPlayer(player.id);
      setConfirmDeleteId(null);
      if (editingId === player.id) {
        setEditingId(null);
      }
      onNotify(`已刪除球員「${player.name}」`);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* 新增球員登錄表單 */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-emerald-700" />
              <span>球員名單登錄</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              先建立常用球員名單，在「創建比賽」的先發名單輸入即可直接以選單選擇球員姓名（同步帶入背號與守位）
            </p>
          </div>

          <button
            type="button"
            onClick={onGoToLineup}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Users className="w-4 h-4 text-emerald-700" />
            <span>前往創建比賽安排打序</span>
          </button>
        </div>

        <form
          onSubmit={handleAddPlayer}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center"
        >
          <label className="lg:col-span-3 flex items-center gap-2.5">
            <span className="w-[64px] shrink-0 text-xs font-semibold text-slate-700 whitespace-nowrap">
              球員姓名 *
            </span>
            <input
              type="text"
              required
              maxLength={40}
              placeholder="例如：王小明"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-medium text-slate-900 focus:outline-none focus:border-emerald-700"
            />
          </label>

          <label className="lg:col-span-2 flex items-center gap-2.5">
            <span className="w-[64px] lg:w-auto shrink-0 text-xs font-semibold text-slate-700 whitespace-nowrap">
              背號
            </span>
            <input
              type="text"
              maxLength={10}
              placeholder="例如：23"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-emerald-700"
            />
          </label>

          <label className="lg:col-span-2 flex items-center gap-2.5">
            <span className="w-[64px] lg:w-auto shrink-0 text-xs font-semibold text-slate-700 whitespace-nowrap">
              守位
            </span>
            <select
              value={defaultPosition}
              onChange={(e) => setDefaultPosition(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-emerald-700 cursor-pointer"
            >
              <option value="">不指定</option>
              {POSITION_OPTIONS.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>
          </label>

          <label className="lg:col-span-3 flex items-center gap-2.5">
            <span className="w-[64px] shrink-0 text-xs font-semibold text-slate-700 whitespace-nowrap">
              所屬隊伍
            </span>
            <input
              type="text"
              list="roster-team-suggestions"
              maxLength={40}
              placeholder="選填，例如：藍鷹隊"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-emerald-700"
            />
            <datalist id="roster-team-suggestions">
              {teamNames.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>

          <button
            type="submit"
            disabled={submitting || players.length >= 200}
            className="sm:col-span-2 lg:col-span-2 w-full min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? '登錄中...' : '新增球員'}</span>
          </button>
        </form>
      </section>

      {/* 已登錄球員列表 */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">已登錄球員名單</h3>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono-tabular">
              共 {players.length} 位
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜尋姓名、背號或隊伍..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-emerald-700"
            />
          </div>
        </div>

        {(teamNames.length > 0 || hasUnassigned) && players.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedTeamFilter('ALL')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                selectedTeamFilter === 'ALL'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              全部 ({players.length})
            </button>
            {teamNames.map((t) => {
              const count = players.filter((p) => (p.teamName || '').trim() === t).length;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedTeamFilter(t)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    selectedTeamFilter === t
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {t} ({count})
                </button>
              );
            })}
            {hasUnassigned && teamNames.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTeamFilter('UNASSIGNED')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  selectedTeamFilter === 'UNASSIGNED'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                未分組
              </button>
            )}
          </div>
        )}

        {players.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-700">尚未登錄任何球員</p>
            <p className="text-xs text-slate-500">
              請於上方輸入球員姓名、背號與預設守位，建立後即可在「創建比賽」以選單快速安排先發棒次
            </p>
          </div>
        ) : filteredPlayers.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500">
            沒有符合篩選條件的球員
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-200">
            {filteredPlayers.map((player) => {
              const isEditing = editingId === player.id;
              const isConfirmDelete = confirmDeleteId === player.id;

              if (isEditing) {
                return (
                  <div
                    key={player.id}
                    className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-emerald-50/50 -mx-2 px-2 rounded-xl"
                  >
                    <input
                      type="text"
                      aria-label="編輯球員姓名"
                      maxLength={40}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="球員姓名"
                      className="sm:col-span-3 min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:border-emerald-700"
                    />
                    <input
                      type="text"
                      aria-label="編輯背號"
                      maxLength={10}
                      value={editNumber}
                      onChange={(e) => setEditNumber(e.target.value)}
                      placeholder="背號"
                      className="sm:col-span-2 min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-emerald-700"
                    />
                    <select
                      aria-label="編輯預設守位"
                      value={editPosition}
                      onChange={(e) => setEditPosition(e.target.value)}
                      className="sm:col-span-2 min-h-[40px] px-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-emerald-700 cursor-pointer"
                    >
                      <option value="">守位</option>
                      {POSITION_OPTIONS.map((pos) => (
                        <option key={pos} value={pos}>
                          {pos}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      aria-label="編輯所屬隊伍"
                      maxLength={40}
                      value={editTeamName}
                      onChange={(e) => setEditTeamName(e.target.value)}
                      placeholder="所屬隊伍（選填）"
                      className="sm:col-span-3 min-h-[40px] px-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-emerald-700"
                    />
                    <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(player.id)}
                        className="min-h-[38px] px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>儲存</span>
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>取消</span>
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={player.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-11 text-center py-1 rounded-lg bg-slate-100 text-slate-800 font-mono-tabular text-xs font-bold shrink-0">
                      {player.number ? `#${player.number}` : '—'}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-sm font-bold truncate ${
                            duplicateNameSet.has(player.name.trim())
                              ? 'px-2 py-0.5 rounded-md bg-red-600 text-white'
                              : 'text-slate-900'
                          }`}
                        >
                          {player.name}
                        </span>
                        {player.defaultPosition && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                            {player.defaultPosition}
                          </span>
                        )}
                        {player.teamName && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-semibold">
                            {player.teamName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isConfirmDelete ? (
                      <>
                        <button
                          type="button"
                          disabled={deletingId === player.id}
                          onClick={() => handleDelete(player)}
                          className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                        >
                          {deletingId === player.id ? '刪除中...' : '確認刪除'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(player)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>編輯</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(player.id)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>刪除</span>
                        </button>
                      </>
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
