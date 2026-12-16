import { Copy, Download, Lock } from 'lucide-react';
import { useState } from 'react';
import {
  computeTeamStats,
  formatAvg,
  formatBasesSummary,
  formatHalfInning,
  formatInningLabel,
  formatPaShortResult,
  partitionSlotPlateAppearances,
  RESULT_META_MAP,
  sumScores,
} from '../lib/baseballEngine';
import { buildGameSummaryText, downloadGameCsv } from '../lib/csvExport';
import { completeGame } from '../lib/gameService';
import type { GameDoc, PlateAppearanceDoc, TeamSide } from '../types/baseball';

interface PostGameReportProps {
  game: GameDoc;
  pas: PlateAppearanceDoc[];
  onNotify: (msg: string) => void;
}

export function PostGameReport({ game, pas, onNotify }: PostGameReportProps) {
  const [selectedTeam, setSelectedTeam] = useState<TeamSide>('away');
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const awayStats = computeTeamStats(game.awayLineup, pas, 'away', { includeSubstitutes: true });
  const homeStats = computeTeamStats(game.homeLineup, pas, 'home', { includeSubstitutes: true });
  const activeStats = selectedTeam === 'away' ? awayStats : homeStats;

  const displayInnings = Math.max(9, game.inning);
  const awayTotal = sumScores(game.awayInningScores);
  const homeTotal = sumScores(game.homeInningScores);

  const substitutePaIds = new Set<string>();
  for (const [side, lineup] of [
    ['away', game.awayLineup] as const,
    ['home', game.homeLineup] as const,
  ]) {
    const sidePas = pas.filter((p) => p.teamSide === side);
    for (const slot of lineup) {
      const slotPas = sidePas.filter((p) => p.battingOrder === slot.order);
      const parts = partitionSlotPlateAppearances(slot, slotPas);
      for (const part of parts) {
        if (part.isSubstitute && part.position !== '代跑') {
          for (const p of part.pas) {
            if (
              (part.enteredAfterSeq === undefined || p.seq > part.enteredAfterSeq) &&
              (part.enteredInning === undefined || p.inning >= part.enteredInning)
            ) {
              substitutePaIds.add(p.id);
            }
          }
        } else if (slot.position === '代打' && (slot.previousPlayers?.length ?? 0) === 0) {
          for (const p of part.pas) {
            if (
              p.batterName === slot.name &&
              p.batterNumber === slot.number &&
              (slot.enteredAfterSeq === undefined || p.seq > slot.enteredAfterSeq) &&
              (slot.enteredInning === undefined || p.inning >= slot.enteredInning)
            ) {
              substitutePaIds.add(p.id);
            }
          }
        }
      }
    }
  }

  function handleExportCsv() {
    downloadGameCsv(game, pas);
    onNotify('已匯出 CSV 統計報表');
  }

  async function handleCopySummary() {
    const text = buildGameSummaryText(game, pas);
    try {
      await navigator.clipboard.writeText(text);
      onNotify('已複製賽後文字戰報摘要');
    } catch {
      onNotify('瀏覽器未允許剪貼簿存取，請使用 CSV 匯出');
    }
  }

  async function handleFinishGame() {
    setFinishing(true);
    try {
      await completeGame(game.id);
      setConfirmFinish(false);
      onNotify('本場比賽已標記為結束並鎖定');
    } finally {
      setFinishing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Export Actions */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{game.title}</h2>
            <p className="text-xs text-slate-500 mt-1">
              {game.status === 'completed' ? '已結束' : '進行中'} ·{' '}
              {formatInningLabel(game.inning)} {formatHalfInning(game.half)} · 共{' '}
              <span className="font-mono-tabular">{pas.length}</span> 打席
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>匯出 CSV 統計報表</span>
            </button>

            <button
              type="button"
              onClick={handleCopySummary}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              <span>複製文字戰報</span>
            </button>

            {game.status === 'in_progress' && !confirmFinish && (
              <button
                type="button"
                onClick={() => setConfirmFinish(true)}
                className="min-h-[44px] px-4 rounded-xl border border-orange-300 bg-orange-50 hover:bg-orange-100 text-orange-900 text-sm font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>結束比賽</span>
              </button>
            )}
          </div>
        </div>

        {confirmFinish && game.status === 'in_progress' && (
          <div className="bg-orange-50 border border-orange-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs sm:text-sm font-semibold text-orange-950">
              確認結束比賽？結束後將鎖定本場次打擊記錄，仍可隨時匯出統計報告。
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmFinish(false)}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={finishing}
                onClick={handleFinishGame}
                className="min-h-[40px] px-4 rounded-lg bg-orange-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {finishing ? '鎖定中...' : '確認結束比賽'}
              </button>
            </div>
          </div>
        )}

        {/* Box Score Table */}
        <div className="overflow-x-auto pt-2 border-t border-slate-100">
          <table className="w-full text-[11px] sm:text-sm font-mono-tabular border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] sm:text-xs text-slate-500">
                <th className="py-1.5 sm:py-2 pr-1.5 sm:pr-4 text-left font-sans font-bold whitespace-nowrap">
                  隊伍
                </th>
                {Array.from({ length: displayInnings }, (_, i) => (
                  <th key={i} className="py-1.5 sm:py-2 px-0.5 sm:px-2 text-center font-semibold">
                    {i + 1}
                  </th>
                ))}
                <th className="py-1.5 sm:py-2 px-1 sm:px-3 text-center font-bold text-slate-900 border-l border-slate-200">
                  R
                </th>
                <th className="py-1.5 sm:py-2 px-1 sm:px-3 text-center font-bold text-slate-900">
                  H
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td
                  title={`客 · ${game.awayTeamName}`}
                  className="py-2 sm:py-3 pr-1.5 sm:pr-4 font-sans font-bold text-slate-900 whitespace-nowrap max-w-[80px] sm:max-w-none truncate"
                >
                  客·{game.awayTeamName}
                </td>
                {Array.from({ length: displayInnings }, (_, i) => {
                  const inningNum = i + 1;
                  const isAwayStarted =
                    inningNum <= game.inning ||
                    (game.awayInningScores[i] ?? 0) > 0 ||
                    pas.some((p) => p.teamSide === 'away' && p.inning === inningNum);
                  return (
                    <td key={i} className="py-2 sm:py-3 px-0.5 sm:px-2 text-center text-slate-700">
                      {isAwayStarted ? (game.awayInningScores[i] ?? 0) : ''}
                    </td>
                  );
                })}
                <td className="py-2 sm:py-3 px-1 sm:px-3 text-center font-bold text-slate-950 bg-slate-50 border-l border-slate-200">
                  {awayTotal}
                </td>
                <td className="py-2 sm:py-3 px-1 sm:px-3 text-center font-bold text-slate-800 bg-slate-50">
                  {awayStats.totals.h}
                </td>
              </tr>
              <tr>
                <td
                  title={`主 · ${game.homeTeamName}`}
                  className="py-2 sm:py-3 pr-1.5 sm:pr-4 font-sans font-bold text-slate-900 whitespace-nowrap max-w-[80px] sm:max-w-none truncate"
                >
                  主·{game.homeTeamName}
                </td>
                {Array.from({ length: displayInnings }, (_, i) => {
                  const inningNum = i + 1;
                  const isHomeStarted =
                    inningNum < game.inning ||
                    (inningNum === game.inning && game.half === 'bottom') ||
                    (game.homeInningScores[i] ?? 0) > 0 ||
                    pas.some((p) => p.teamSide === 'home' && p.inning === inningNum);
                  return (
                    <td key={i} className="py-2 sm:py-3 px-0.5 sm:px-2 text-center text-slate-700">
                      {isHomeStarted ? (game.homeInningScores[i] ?? 0) : ''}
                    </td>
                  );
                })}
                <td className="py-2 sm:py-3 px-1 sm:px-3 text-center font-bold text-slate-950 bg-slate-50 border-l border-slate-200">
                  {homeTotal}
                </td>
                <td className="py-2 sm:py-3 px-1 sm:px-3 text-center font-bold text-slate-800 bg-slate-50">
                  {homeStats.totals.h}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Player Batting Stats Table */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900">個人打擊數據明細</h3>
          <div className="inline-flex p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setSelectedTeam('away')}
              className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                selectedTeam === 'away'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              客隊 · {game.awayTeamName}
            </button>
            <button
              type="button"
              onClick={() => setSelectedTeam('home')}
              className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                selectedTeam === 'home'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              主隊 · {game.homeTeamName}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-[11px] sm:text-sm font-mono-tabular border-collapse">
            <colgroup>
              <col className="w-[33.5%]" />
              <col className="w-[9.5%]" />
              <col className="w-[9.5%]" />
              <col className="w-[9.5%]" />
              <col className="w-[9.5%]" />
              <col className="w-[9.5%]" />
              <col className="w-[9.5%]" />
              <col className="w-[9.5%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-[11px] sm:text-xs">
                <th className="py-2 pr-1 sm:pr-3 text-left font-sans font-bold truncate">
                  棒次/守位/球員
                </th>
                <th className="py-2 px-0 sm:px-1 text-center">AB</th>
                <th className="py-2 px-0 sm:px-1 text-center">H</th>
                <th className="py-2 px-0 sm:px-1 text-center">HR</th>
                <th className="py-2 px-0 sm:px-1 text-center">RBI</th>
                <th className="py-2 px-0 sm:px-1 text-center">BB</th>
                <th className="py-2 px-0 sm:px-1 text-center">SO</th>
                <th className="py-2 px-0 sm:px-1 text-center font-bold text-slate-900">AVG</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeStats.rows.map((r, rIdx) => (
                <tr
                  key={`${r.order}-${rIdx}`}
                  className={r.isSubstitute ? 'bg-amber-50/30 hover:bg-amber-50/60' : 'hover:bg-slate-50'}
                >
                  <td
                    title={`${r.order}棒 ${r.position || '未設定守位'} ${r.name}`}
                    className="py-2 sm:py-2.5 pr-1 sm:pr-3 font-sans whitespace-nowrap truncate"
                  >
                    <span className="font-mono-tabular text-slate-400 mr-1">
                      {r.isSubstitute ? `↳${r.order}棒` : `${r.order}棒`}
                    </span>
                    <span
                      className={`inline-block min-w-[1.25rem] sm:min-w-[1.5rem] text-center text-[10px] sm:text-xs font-semibold mr-1 ${
                        r.position === '代打' || r.position === '代跑'
                          ? 'text-amber-700'
                          : r.position
                          ? 'text-emerald-700'
                          : 'text-slate-300'
                      }`}
                    >
                      {r.position || '—'}
                    </span>
                    <span className="font-semibold text-slate-900">{r.name}</span>
                  </td>
                  <td className="py-2 sm:py-2.5 px-0 sm:px-1 text-center text-slate-700">{r.ab}</td>
                  <td className="py-2 sm:py-2.5 px-0 sm:px-1 text-center font-bold text-slate-900">
                    {r.h}
                  </td>
                  <td className="py-2 sm:py-2.5 px-0 sm:px-1 text-center text-slate-600">{r.hr}</td>
                  <td className="py-2 sm:py-2.5 px-0 sm:px-1 text-center font-semibold text-slate-900">
                    {r.rbi}
                  </td>
                  <td className="py-2 sm:py-2.5 px-0 sm:px-1 text-center text-slate-600">{r.bb}</td>
                  <td className="py-2 sm:py-2.5 px-0 sm:px-1 text-center text-slate-600">{r.so}</td>
                  <td className="py-2 sm:py-2.5 px-0 sm:px-1 text-center font-bold text-emerald-700">
                    {formatAvg(r.avg)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                <td className="py-2.5 sm:py-3 pr-1 sm:pr-3 font-sans text-slate-900 truncate">
                  團隊合計
                </td>
                <td className="py-2.5 sm:py-3 px-0 sm:px-1 text-center">
                  {activeStats.totals.ab}
                </td>
                <td className="py-2.5 sm:py-3 px-0 sm:px-1 text-center">
                  {activeStats.totals.h}
                </td>
                <td className="py-2.5 sm:py-3 px-0 sm:px-1 text-center">
                  {activeStats.totals.hr}
                </td>
                <td className="py-2.5 sm:py-3 px-0 sm:px-1 text-center">
                  {activeStats.totals.rbi}
                </td>
                <td className="py-2.5 sm:py-3 px-0 sm:px-1 text-center">
                  {activeStats.totals.bb}
                </td>
                <td className="py-2.5 sm:py-3 px-0 sm:px-1 text-center">
                  {activeStats.totals.so}
                </td>
                <td className="py-2.5 sm:py-3 px-0 sm:px-1 text-center text-emerald-700">
                  {formatAvg(activeStats.totals.avg)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Home & Away Plate Appearance Results by Inning (Separate Team Blocks) */}
      <section className="space-y-6">
        {(
          [
            {
              side: 'away' as const,
              label: game.awayTeamName,
              lineup: game.awayLineup,
            },
            {
              side: 'home' as const,
              label: game.homeTeamName,
              lineup: game.homeLineup,
            },
          ] as const
        ).map((teamBlock) => {
          const teamPas = pas.filter((p) => p.teamSide === teamBlock.side);
          const inningCount = Math.max(
            displayInnings,
            ...teamPas.map((p) => p.inning)
          );

          const isHitResult = (code: PlateAppearanceDoc['result']) =>
            code === '1B' || code === '2B' || code === '3B' || code === 'HR';
          const isWalkOrSacResult = (code: PlateAppearanceDoc['result']) =>
            code === 'BB' ||
            code === 'IBB' ||
            code === 'HBP' ||
            code === 'SF' ||
            code === 'SH';

          const renderPaTag = (pa: PlateAppearanceDoc) => {
            const styleClass = isHitResult(pa.result)
              ? 'bg-red-50 border-red-200 text-red-600'
              : isWalkOrSacResult(pa.result)
              ? 'bg-yellow-100 border-yellow-300 text-slate-950'
              : 'bg-slate-100 border-slate-200 text-slate-700';
            const fullDetail = [
              `${formatInningLabel(pa.inning)}${pa.half === 'top' ? '上' : '下'}`,
              [pa.hitDirection, pa.hitType].filter(Boolean).join('·'),
              RESULT_META_MAP[pa.result]?.label ?? pa.result,
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <span
                key={pa.id}
                title={fullDetail}
                className={`inline-flex items-center px-1 py-[1px] rounded border text-[11px] sm:text-xs font-bold leading-tight whitespace-nowrap ${styleClass}`}
              >
                {formatPaShortResult(pa)}
              </span>
            );
          };

          return (
            <div
              key={teamBlock.side}
              className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  {teamBlock.label}
                </h3>
                <span className="font-mono-tabular text-xs text-slate-500">
                  共 {teamPas.length} 打席
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-[11px] sm:text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] sm:text-xs text-slate-500">
                      <th className="sticky left-0 z-10 bg-white py-1.5 px-1 w-7 min-w-[28px] text-center font-bold whitespace-nowrap">
                        棒次
                      </th>
                      <th className="sticky left-[28px] z-10 bg-white py-1.5 pr-1.5 pl-1 min-w-[58px] text-left font-bold whitespace-nowrap border-r border-slate-100">
                        球員
                      </th>
                      {Array.from({ length: inningCount }, (_, i) => (
                        <th
                          key={i}
                          className="py-1.5 px-0.5 min-w-[30px] sm:min-w-[36px] text-center font-mono-tabular font-semibold whitespace-nowrap"
                        >
                          {i + 1}局
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Array.from(
                      { length: Math.max(9, teamBlock.lineup.length) },
                      (_, idx) => {
                      const order = idx + 1;
                      const player = teamBlock.lineup[idx] ?? {
                        order,
                        name: `${order}棒`,
                        number: '',
                      };
                      const slotPas = teamPas.filter((p) => p.battingOrder === order);
                      const partitions = partitionSlotPlateAppearances(player, slotPas);
                      return partitions.map((part, partIdx) => (
                        <tr
                          key={`${order}-${partIdx}`}
                          className={`group ${
                            part.isSubstitute
                              ? 'bg-amber-50/30 hover:bg-amber-50/60'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 py-1.5 px-1 text-center font-mono-tabular font-bold text-slate-500 whitespace-nowrap">
                            {partIdx === 0 ? order : '代'}
                          </td>
                          <td
                            title={`${order}棒 ${part.name}`}
                            className="sticky left-[28px] z-10 bg-white group-hover:bg-slate-50 py-1.5 pr-1.5 pl-1 font-semibold text-slate-900 whitespace-nowrap max-w-[84px] sm:max-w-[112px] truncate border-r border-slate-100"
                          >
                            {part.name}
                          </td>
                          {Array.from({ length: inningCount }, (_, i) => {
                            const inningNum = i + 1;
                            const cellPas = part.pas.filter((p) => p.inning === inningNum);
                            return (
                              <td
                                key={inningNum}
                                className="py-1 px-0.5 text-center align-middle"
                              >
                                {cellPas.length > 0 ? (
                                  <div className="inline-flex flex-wrap items-center justify-center gap-0.5">
                                    {cellPas.map(renderPaTag)}
                                  </div>
                                ) : (
                                  <span className="text-slate-200 select-none">
                                    —
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ));
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </section>

      {/* Full Play-by-Play History */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-3">
        <h3 className="text-base font-bold text-slate-900">完整逐打席流水記錄</h3>
        {pas.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">尚無打席記錄</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {pas.map((pa) => {
              const cumulativeOuts = Math.min(
                3,
                (pa.prevState?.outs ?? 0) + pa.outsRecorded
              );
              const details: string[] = [];
              if (pa.rbi > 0) details.push(`打點 ${pa.rbi}`);
              if (pa.runsScored > 0) details.push(`得分 ${pa.runsScored}`);
              details.push(`${cumulativeOuts}出局`);
              details.push(
                pa.inningChanged ? '三出局換局' : formatBasesSummary(pa.basesAfter)
              );
              return (
                <div
                  key={pa.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-sm"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-slate-800">
                      {formatInningLabel(pa.inning)}
                      {pa.half === 'top' ? '上' : '下'}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600">
                      {pa.teamSide === 'away' ? game.awayTeamName : game.homeTeamName}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-900">
                      {pa.battingOrder}棒
                      {substitutePaIds.has(pa.id) && (
                        <span className="text-amber-700 font-bold ml-1">代打</span>
                      )}{' '}
                      {pa.batterName}
                    </span>
                    {pa.prevState?.bases && (
                      <span
                        className={`text-xs font-medium ${
                          pa.prevState.bases.first ||
                          pa.prevState.bases.second ||
                          pa.prevState.bases.third
                            ? 'text-amber-800'
                            : 'text-slate-500'
                        }`}
                      >
                        （{formatBasesSummary(pa.prevState.bases)}）
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 sm:gap-3 flex-wrap text-xs sm:text-sm">
                    <span className="font-bold text-emerald-700">
                      {RESULT_META_MAP[pa.result]?.label ?? pa.result}
                    </span>
                    {(pa.hitDirection || pa.hitType) && (
                      <span className="text-slate-700 font-medium">
                        {[pa.hitDirection, pa.hitType].filter(Boolean).join('·')}
                      </span>
                    )}
                    <span className="text-slate-500 font-mono-tabular">
                      {details.join(' · ')}
                    </span>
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
