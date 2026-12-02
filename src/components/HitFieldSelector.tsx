import type { HitDirection, HitType } from '../types/baseball';

interface HitFieldSelectorProps {
  hitDirection: HitDirection | null;
  hitType: HitType | null;
  onChangeDirection: (dir: HitDirection | null) => void;
  onChangeType: (type: HitType | null) => void;
  disabled?: boolean;
}

const DIRECTION_ZONES: Array<{
  code: HitDirection;
  label: string;
  left: string;
  top: string;
}> = [
  { code: '左', label: '左外野', left: '23%', top: '28%' },
  { code: '中', label: '中外野', left: '50%', top: '19%' },
  { code: '右', label: '右外野', left: '77%', top: '28%' },
  { code: '遊', label: '游擊', left: '39%', top: '41.5%' },
  { code: '二', label: '二壘', left: '61%', top: '41.5%' },
  { code: '三', label: '三壘', left: '27.5%', top: '59%' },
  { code: '一', label: '一壘', left: '72.5%', top: '59%' },
  { code: '投', label: '投手', left: '50%', top: '61.5%' },
  { code: '捕', label: '捕手', left: '50%', top: '90%' },
];

const HIT_TYPES: HitType[] = ['滾地', '平飛', '高飛'];

export function HitFieldSelector({
  hitDirection,
  hitType,
  onChangeDirection,
  onChangeType,
  disabled = false,
}: HitFieldSelectorProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-4 items-center">
      {/* 擊球方向：棒球場底圖 + 9 方位方形按鈕 */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-bold text-slate-700">擊球方向（點擊球場方位，可重複點擊取消）</p>
        <div className="relative w-full max-w-[320px] mx-auto aspect-[320/250] rounded-2xl border border-slate-200 bg-white overflow-hidden select-none">
          {/* 標準比例棒球場底圖 SVG */}
          <svg
            viewBox="0 0 320 250"
            className="w-full h-full block pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              {/* 球場草皮直條紋 */}
              <pattern id="turfStripes" width="20" height="20" patternUnits="userSpaceOnUse">
                <rect width="10" height="20" fill="#5ab262" />
                <rect x="10" width="10" height="20" fill="#4fa657" />
              </pattern>
            </defs>

            {/* 白色底背景 */}
            <rect width="320" height="250" fill="#ffffff" />

            {/* 外野全壘打牆外深色邊框 */}
            <path
              d="M 160 220 L 22 82 A 195 195 0 0 1 298 82 Z"
              fill="#2b5e32"
            />

            {/* 警戒區紅土（外野牆內緣） */}
            <path
              d="M 160 216 L 28.5 84.5 A 186 186 0 0 1 291.5 84.5 Z"
              fill="#d5a672"
            />

            {/* 界內外野草皮條紋（內縮 10px 留出警戒區） */}
            <path
              d="M 160 216 L 35.5 91.5 A 176 176 0 0 1 284.5 91.5 Z"
              fill="url(#turfStripes)"
            />

            {/* 外野全壘打牆邊線 */}
            <path
              d="M 28.5 84.5 A 186 186 0 0 1 291.5 84.5"
              fill="none"
              stroke="#eab308"
              strokeWidth="2.5"
            />

            {/* 本壘周圍紅土圓區（含界外部分） */}
            <circle cx="160" cy="216" r="22" fill="#e5be8a" />

            {/* 內野紅土扇形（以投手丘為圓心畫出標準弧線，含一、三壘包後方） */}
            <path
              d="M 160 216 L 78.35 134.35 A 84 84 0 0 1 241.65 134.35 Z"
              fill="#e5be8a"
            />

            {/* 內野草皮菱形 */}
            <polygon
              points="160,104 208,152 160,200 112,152"
              fill="url(#turfStripes)"
            />

            {/* 壘間跑壘線（微透明白線） */}
            <line
              x1="96"
              y1="152"
              x2="160"
              y2="88"
              stroke="#ffffff"
              strokeOpacity="0.55"
              strokeWidth="1.5"
            />
            <line
              x1="160"
              y1="88"
              x2="224"
              y2="152"
              stroke="#ffffff"
              strokeOpacity="0.55"
              strokeWidth="1.5"
            />

            {/* 一、三壘界外白線（從本壘延伸至全壘打牆標竿） */}
            <line x1="160" y1="216" x2="28.5" y2="84.5" stroke="#ffffff" strokeWidth="2.2" />
            <line x1="160" y1="216" x2="291.5" y2="84.5" stroke="#ffffff" strokeWidth="2.2" />

            {/* 投手丘與投手板 */}
            <circle cx="160" cy="154" r="13" fill="#d9ab71" stroke="#b9874e" strokeWidth="1" />
            <rect x="154" y="152.5" width="12" height="3" rx="0.8" fill="#ffffff" />

            {/* 一壘、二壘、三壘包 */}
            <rect
              x="219"
              y="147"
              width="10"
              height="10"
              transform="rotate(45 224 152)"
              fill="#ffffff"
              stroke="#cbd5e1"
              strokeWidth="0.8"
            />
            <rect
              x="155"
              y="83"
              width="10"
              height="10"
              transform="rotate(45 160 88)"
              fill="#ffffff"
              stroke="#cbd5e1"
              strokeWidth="0.8"
            />
            <rect
              x="91"
              y="147"
              width="10"
              height="10"
              transform="rotate(45 96 152)"
              fill="#ffffff"
              stroke="#cbd5e1"
              strokeWidth="0.8"
            />

            {/* 本壘板 */}
            <polygon
              points="160,221 154,215 154,210 166,210 166,215"
              fill="#ffffff"
              stroke="#cbd5e1"
              strokeWidth="0.8"
            />
          </svg>

          {/* 9 個擊球方位方形觸控按鈕 */}
          {DIRECTION_ZONES.map((zone) => {
            const active = hitDirection === zone.code;
            return (
              <button
                key={zone.code}
                type="button"
                disabled={disabled}
                onClick={() => onChangeDirection(active ? null : zone.code)}
                title={zone.label}
                aria-label={`擊球方向：${zone.label}（${zone.code}）`}
                aria-pressed={active}
                style={{ left: zone.left, top: zone.top }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-lg border-2 font-bold text-sm flex items-center justify-center transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${
                  active
                    ? 'bg-emerald-800 border-white text-white shadow-md ring-2 ring-emerald-950/60 scale-105 z-10'
                    : 'bg-white/95 border-slate-800/75 text-slate-900 hover:border-emerald-800 hover:bg-emerald-50 shadow-sm'
                }`}
              >
                {zone.code}
              </button>
            );
          })}
        </div>
      </div>

      {/* 擊球型態：滾地、平飛、高飛 */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-bold text-slate-700">擊球型態</p>
        <div className="grid grid-cols-3 sm:grid-cols-1 gap-2">
          {HIT_TYPES.map((type) => {
            const active = hitType === type;
            return (
              <button
                key={type}
                type="button"
                disabled={disabled}
                onClick={() => onChangeType(active ? null : type)}
                aria-pressed={active}
                className={`min-h-[44px] px-3 rounded-xl border text-sm font-bold transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50 ${
                  active
                    ? 'bg-emerald-700 border-emerald-900 text-white shadow-xs'
                    : 'bg-slate-50 border-slate-200 text-slate-900 hover:border-emerald-600'
                }`}
              >
                {type}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
