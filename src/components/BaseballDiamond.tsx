import type { BaseRunners } from '../lib/baseballEngine';
import type { BasesState } from '../types/baseball';

interface BaseballDiamondProps {
  bases: BasesState;
  runners?: BaseRunners;
  interactive?: boolean;
  onToggleBase?: (base: keyof BasesState) => void;
  size?: 'sm' | 'lg';
}

export function BaseballDiamond({
  bases,
  runners,
  interactive = false,
  onToggleBase,
  size = 'lg',
}: BaseballDiamondProps) {
  if (size === 'sm') {
    return (
      <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-label="壘包狀態簡圖">
        <path d="M32 10 L54 32 L32 54 L10 32 Z" fill="none" stroke="#CBD5E1" strokeWidth="2" />
        {/* 2B */}
        <rect
          x="26"
          y="4"
          width="12"
          height="12"
          rx="1.5"
          transform="rotate(45 32 10)"
          fill={bases.second ? '#F59E0B' : '#FFFFFF'}
          stroke={bases.second ? '#92400E' : '#64748B'}
          strokeWidth="2"
        />
        {/* 3B */}
        <rect
          x="4"
          y="26"
          width="12"
          height="12"
          rx="1.5"
          transform="rotate(45 10 32)"
          fill={bases.third ? '#F59E0B' : '#FFFFFF'}
          stroke={bases.third ? '#92400E' : '#64748B'}
          strokeWidth="2"
        />
        {/* 1B */}
        <rect
          x="48"
          y="26"
          width="12"
          height="12"
          rx="1.5"
          transform="rotate(45 54 32)"
          fill={bases.first ? '#F59E0B' : '#FFFFFF'}
          stroke={bases.first ? '#92400E' : '#64748B'}
          strokeWidth="2"
        />
        {/* Home */}
        <polygon points="32,58 27,53 27,49 37,49 37,53" fill="#0F172A" />
      </svg>
    );
  }

  return (
    <div className="relative w-52 h-48 mx-auto select-none">
      {/* Diamond infield paths */}
      <svg viewBox="0 0 200 180" className="w-full h-full" aria-hidden="true">
        <path
          d="M100 32 L162 94 L100 154 L38 94 Z"
          fill="#ECFDF5"
          stroke="#15803D"
          strokeWidth="2.5"
        />
        <circle cx="100" cy="94" r="10" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1.5" />
        {/* Home Plate */}
        <polygon points="100,164 90,154 90,145 110,145 110,154" fill="#0F172A" />
      </svg>

      {/* 2B Button */}
      <button
        type="button"
        disabled={!interactive}
        onClick={() => interactive && onToggleBase?.('second')}
        aria-pressed={bases.second}
        aria-label="二壘"
        className={`absolute top-1 left-1/2 -translate-x-1/2 min-w-[48px] min-h-[44px] px-2 py-1 rounded-xl font-bold text-xs border-2 transition-all flex flex-col items-center justify-center whitespace-nowrap ${
          bases.second
            ? 'bg-amber-400 border-amber-700 text-slate-950 shadow-sm'
            : 'bg-white border-slate-400 text-slate-700 hover:border-slate-700'
        } ${interactive ? 'cursor-pointer active:scale-95' : 'cursor-default'}`}
      >
        <span>二壘</span>
        {bases.second && runners?.second && (
          <span className="text-[10px] font-semibold leading-tight max-w-[68px] truncate">
            {runners.second}
          </span>
        )}
      </button>

      {/* 3B Button */}
      <button
        type="button"
        disabled={!interactive}
        onClick={() => interactive && onToggleBase?.('third')}
        aria-pressed={bases.third}
        aria-label="三壘"
        className={`absolute top-1/2 left-0 -translate-y-1/2 min-w-[48px] min-h-[44px] px-2 py-1 rounded-xl font-bold text-xs border-2 transition-all flex flex-col items-center justify-center whitespace-nowrap ${
          bases.third
            ? 'bg-amber-400 border-amber-700 text-slate-950 shadow-sm'
            : 'bg-white border-slate-400 text-slate-700 hover:border-slate-700'
        } ${interactive ? 'cursor-pointer active:scale-95' : 'cursor-default'}`}
      >
        <span>三壘</span>
        {bases.third && runners?.third && (
          <span className="text-[10px] font-semibold leading-tight max-w-[68px] truncate">
            {runners.third}
          </span>
        )}
      </button>

      {/* 1B Button */}
      <button
        type="button"
        disabled={!interactive}
        onClick={() => interactive && onToggleBase?.('first')}
        aria-pressed={bases.first}
        aria-label="一壘"
        className={`absolute top-1/2 right-0 -translate-y-1/2 min-w-[48px] min-h-[44px] px-2 py-1 rounded-xl font-bold text-xs border-2 transition-all flex flex-col items-center justify-center whitespace-nowrap ${
          bases.first
            ? 'bg-amber-400 border-amber-700 text-slate-950 shadow-sm'
            : 'bg-white border-slate-400 text-slate-700 hover:border-slate-700'
        } ${interactive ? 'cursor-pointer active:scale-95' : 'cursor-default'}`}
      >
        <span>一壘</span>
        {bases.first && runners?.first && (
          <span className="text-[10px] font-semibold leading-tight max-w-[68px] truncate">
            {runners.first}
          </span>
        )}
      </button>

      <span className="absolute bottom-0 left-1/2 -translate-x-1/2 text-[11px] font-semibold text-slate-600">
        本壘
      </span>
    </div>
  );
}
