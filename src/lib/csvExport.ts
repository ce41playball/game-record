import type {
  BatterStatsRow,
  CumulativeBatterStatsRow,
  GameDoc,
  PlateAppearanceDoc,
} from '../types/baseball';
import {
  computeTeamStats,
  formatAvg,
  formatBasesSummary,
  formatHalfInning,
  formatInningLabel,
  RESULT_META_MAP,
  sumScores,
} from './baseballEngine';

function csvEscape(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function statsRowsToCsv(teamName: string, rows: BatterStatsRow[], totals: BatterStatsRow): string[] {
  const lines: string[] = [];
  lines.push(`${csvEscape(teamName + ' 打擊統計')}`);
  lines.push('棒次,背號,球員姓名,打席(PA),打數(AB),安打(H),一安(1B),二安(2B),三安(3B),全壘打(HR),打點(RBI),四壞(BB),觸身(HBP),三振(SO),犧牲(SF/SH),雙殺(DP),打擊率(AVG),上壘率(OBP),長打率(SLG),OPS');

  for (const r of rows) {
    lines.push(
      [
        `${r.order}棒`,
        r.number || '-',
        r.name,
        r.pa,
        r.ab,
        r.h,
        r.singles,
        r.doubles,
        r.triples,
        r.hr,
        r.rbi,
        r.bb,
        r.hbp,
        r.so,
        r.sf + r.sh,
        r.dp,
        formatAvg(r.avg),
        formatAvg(r.obp),
        formatAvg(r.slg),
        formatAvg(r.ops),
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  lines.push(
    [
      '合計',
      '-',
      totals.name,
      totals.pa,
      totals.ab,
      totals.h,
      totals.singles,
      totals.doubles,
      totals.triples,
      totals.hr,
      totals.rbi,
      totals.bb,
      totals.hbp,
      totals.so,
      totals.sf + totals.sh,
      totals.dp,
      formatAvg(totals.avg),
      formatAvg(totals.obp),
      formatAvg(totals.slg),
      formatAvg(totals.ops),
    ]
      .map(csvEscape)
      .join(',')
  );

  return lines;
}

export function buildGameCsvContent(game: GameDoc, pas: PlateAppearanceDoc[]): string {
  const awayStats = computeTeamStats(game.awayLineup, pas, 'away', { includeSubstitutes: true });
  const homeStats = computeTeamStats(game.homeLineup, pas, 'home', { includeSubstitutes: true });
  const displayInnings = Math.max(9, game.inning);

  const lines: string[] = [];
  lines.push(`比賽名稱,${csvEscape(game.title)}`);
  lines.push(`比賽狀態,${game.status === 'completed' ? '已結束' : '進行中'}`);
  lines.push(`目前進度,${formatInningLabel(game.inning)} ${formatHalfInning(game.half)} (${game.outs}出局)`);
  lines.push('');

  // Box score
  const inningHeaders = Array.from({ length: displayInnings }, (_, i) => `${i + 1}局`);
  lines.push(['隊伍', ...inningHeaders, '總得分(R)', '總安打(H)'].map(csvEscape).join(','));
  lines.push(
    [
      game.awayTeamName,
      ...Array.from({ length: displayInnings }, (_, i) => game.awayInningScores[i] ?? 0),
      sumScores(game.awayInningScores),
      awayStats.totals.h,
    ]
      .map(csvEscape)
      .join(',')
  );
  lines.push(
    [
      game.homeTeamName,
      ...Array.from({ length: displayInnings }, (_, i) => game.homeInningScores[i] ?? 0),
      sumScores(game.homeInningScores),
      homeStats.totals.h,
    ]
      .map(csvEscape)
      .join(',')
  );
  lines.push('');

  // Team batting stats
  lines.push(...statsRowsToCsv(game.awayTeamName, awayStats.rows, awayStats.totals));
  lines.push('');
  lines.push(...statsRowsToCsv(game.homeTeamName, homeStats.rows, homeStats.totals));
  lines.push('');

  // Play-by-play log
  lines.push('逐打席記錄明細');
  lines.push('序號,局數,半局,隊伍,棒次,背號,球員姓名,打擊結果,代碼,擊球方向,擊球型態,打點(RBI),得分(R),造成出局數,打席後壘包,觸發換局');
  for (const pa of pas) {
    const teamLabel = pa.teamSide === 'away' ? game.awayTeamName : game.homeTeamName;
    const resultLabel = RESULT_META_MAP[pa.result]?.label ?? pa.result;
    lines.push(
      [
        pa.seq,
        formatInningLabel(pa.inning),
        formatHalfInning(pa.half),
        teamLabel,
        `${pa.battingOrder}棒`,
        pa.batterNumber || '-',
        pa.batterName,
        resultLabel,
        pa.result,
        pa.hitDirection || '-',
        pa.hitType || '-',
        pa.rbi,
        pa.runsScored,
        pa.outsRecorded,
        formatBasesSummary(pa.basesAfter),
        pa.inningChanged ? '是(三出局)' : '否',
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function downloadGameCsv(game: GameDoc, pas: PlateAppearanceDoc[]): void {
  const csv = buildGameCsvContent(game, pas);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = (game.title || 'baseball_game').replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]/g, '_');
  const dateTag = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${safeName}_${dateTag}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildGameSummaryText(game: GameDoc, pas: PlateAppearanceDoc[]): string {
  const awayTotal = sumScores(game.awayInningScores);
  const homeTotal = sumScores(game.homeInningScores);
  const awayStats = computeTeamStats(game.awayLineup, pas, 'away', { includeSubstitutes: true });
  const homeStats = computeTeamStats(game.homeLineup, pas, 'home', { includeSubstitutes: true });

  const topHitters = [...awayStats.rows, ...homeStats.rows]
    .filter((r) => r.h > 0 || r.rbi > 0)
    .sort((a, b) => b.h - a.h || b.rbi - a.rbi)
    .slice(0, 5)
    .map(
      (r) =>
        `· ${r.name} (#${r.number || '-'}): ${r.ab}打數 ${r.h}安打${r.hr > 0 ? ` ${r.hr}轟` : ''}${r.rbi > 0 ? ` ${r.rbi}打點` : ''} (打擊率 ${formatAvg(r.avg)})`
    );

  return [
    `【棒球賽事戰報】${game.title}`,
    `比數：${game.awayTeamName} ${awayTotal} : ${homeTotal} ${game.homeTeamName}`,
    `進度：${formatInningLabel(game.inning)} ${formatHalfInning(game.half)}（${game.status === 'completed' ? '已結束' : '進行中'}）`,
    `安打：${game.awayTeamName} ${awayStats.totals.h} 安打 / ${game.homeTeamName} ${homeStats.totals.h} 安打`,
    topHitters.length > 0 ? `\n重點打者表現：\n${topHitters.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildCumulativeStatsCsvContent(options: {
  rows: CumulativeBatterStatsRow[];
  totals: CumulativeBatterStatsRow;
  gameCountWithPas: number;
  totalPas: number;
  statusFilter: 'all' | 'completed';
  teamFilter: string;
  includeTotals: boolean;
}): string {
  const {
    rows,
    totals,
    gameCountWithPas,
    totalPas,
    statusFilter,
    teamFilter,
    includeTotals,
  } = options;

  const lines: string[] = [];
  lines.push('累計打擊成績統計報表');
  lines.push(`統計範圍,${statusFilter === 'completed' ? '僅已結束場次' : '全部場次'}`);
  lines.push(`隊伍篩選,${csvEscape(teamFilter === 'ALL' ? '全部隊伍' : teamFilter)}`);
  lines.push(`統計場次數,${gameCountWithPas}`);
  lines.push(`累計總打席,${totalPas}`);
  lines.push('');

  lines.push(
    '背號,球員姓名,隊伍,出賽場次,打席(PA),打數(AB),安打(H),一安(1B),二安(2B),三安(3B),全壘打(HR),打點(RBI),得分(R),四壞(BB),觸身(HBP),三振(SO),打擊率(AVG),上壘率(OBP),長打率(SLG),OPS'
  );

  for (const r of rows) {
    lines.push(
      [
        r.number || '-',
        r.name,
        r.teamNames.join(' / ') || '-',
        r.games,
        r.pa,
        r.ab,
        r.h,
        r.singles,
        r.doubles,
        r.triples,
        r.hr,
        r.rbi,
        r.r,
        r.bb,
        r.hbp,
        r.so,
        formatAvg(r.avg),
        formatAvg(r.obp),
        formatAvg(r.slg),
        formatAvg(r.ops),
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  if (includeTotals) {
    lines.push(
      [
        '-',
        '全部合計',
        teamFilter === 'ALL' ? '全部隊伍' : teamFilter,
        totals.games,
        totals.pa,
        totals.ab,
        totals.h,
        totals.singles,
        totals.doubles,
        totals.triples,
        totals.hr,
        totals.rbi,
        totals.r,
        totals.bb,
        totals.hbp,
        totals.so,
        formatAvg(totals.avg),
        formatAvg(totals.obp),
        formatAvg(totals.slg),
        formatAvg(totals.ops),
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function downloadCumulativeStatsCsv(options: {
  rows: CumulativeBatterStatsRow[];
  totals: CumulativeBatterStatsRow;
  gameCountWithPas: number;
  totalPas: number;
  statusFilter: 'all' | 'completed';
  teamFilter: string;
  includeTotals: boolean;
}): void {
  const csv = buildCumulativeStatsCsvContent(options);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const teamTag =
    options.teamFilter === 'ALL'
      ? '全部隊伍'
      : options.teamFilter.replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]/g, '_');
  const dateTag = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `累計打擊成績_${teamTag}_${dateTag}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
