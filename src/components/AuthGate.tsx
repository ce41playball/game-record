import { signInWithPopup } from 'firebase/auth';
import { LogIn } from 'lucide-react';
import { useState } from 'react';
import { auth, googleProvider } from '../lib/firebase';

export function AuthGate() {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '登入失敗，請稍後再試';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between px-4 py-8 sm:px-6 lg:px-8">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <span className="font-display text-2xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
          棒球打擊計分板
        </span>
        <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
          高對比日間模式 · 雲端同步
        </span>
      </header>

      <main className="max-w-5xl w-full mx-auto my-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <section className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <p className="text-sm font-semibold text-emerald-700 tracking-wide">
              球場單手計分與賽後打擊統計
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-slate-900 leading-tight text-balance">
              三出局自動換局，每球打擊即時入庫
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              專為戶外棒球場強光環境打造的高對比行動記錄工具。即時追蹤一至九局上下半局、主客隊 1 至 9 棒打序輪替、打點與得分、壘包佔據狀態，並於賽後一鍵匯出完整 CSV 統計報表。
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
              <h2 className="text-sm font-bold text-slate-900">01. 局數與三出局自動換局</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                支援 1 至 9 局及延長賽手動切換，滿三出局自動轉換上下半局並清空壘包。
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
              <h2 className="text-sm font-bold text-slate-900">02. 主客隊棒次自動推進</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                內建先發九人名單，隨時點擊編輯姓名背號，記錄後自動輪替至下一棒。
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
              <h2 className="text-sm font-bold text-slate-900">03. 打擊結果與 CSV 報表</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                涵蓋安打、保送、三振與犧牲打，自動彙整 AVG / OBP / SLG / OPS 並支援匯出。
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
              <h2 className="text-sm font-bold text-slate-900">04. 打點得分與壘包記錄</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                一鍵選取 0–4 分打點與得分、點選互動式壘包圖示及此次造成出局數。
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-center py-2">
              <svg
                viewBox="0 0 120 120"
                className="w-24 h-24"
                aria-hidden="true"
              >
                <rect width="120" height="120" rx="24" fill="#ECFDF5" />
                <path
                  d="M60 18 L102 60 L60 102 L18 60 Z"
                  fill="#FFFFFF"
                  stroke="#15803D"
                  strokeWidth="3"
                />
                <rect x="54" y="12" width="12" height="12" rx="2" transform="rotate(45 60 18)" fill="#F59E0B" stroke="#0F172A" strokeWidth="1.5" />
                <rect x="96" y="54" width="12" height="12" rx="2" transform="rotate(45 102 60)" fill="#F59E0B" stroke="#0F172A" strokeWidth="1.5" />
                <rect x="12" y="54" width="12" height="12" rx="2" transform="rotate(45 18 60)" fill="#FFFFFF" stroke="#475569" strokeWidth="1.5" />
                <polygon points="60,108 53,101 53,95 67,95 67,101" fill="#0F172A" />
              </svg>
            </div>

            <div className="space-y-2 text-center">
              <h2 className="text-xl font-bold text-slate-900">登入帳號開始記錄比賽</h2>
              <p className="text-sm text-slate-600">
                所有比賽場次與逐打席統計將自動保存於您的個人雲端資料庫。
              </p>
            </div>

            {errorMsg && (
              <div className="bg-orange-50 border border-orange-300 text-orange-900 rounded-xl p-3 text-xs leading-relaxed">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full min-h-[52px] rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] disabled:opacity-60 text-white font-semibold text-base flex items-center justify-center gap-2.5 transition-all cursor-pointer"
            >
              <LogIn className="w-5 h-5" />
              <span className="whitespace-nowrap">
                {loading ? '正在連接 Google 帳號...' : '使用 Google 帳號登入'}
              </span>
            </button>
          </div>
        </section>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-500">
        棒球打擊計分板 · 雲端記錄與賽後分析
      </footer>
    </div>
  );
}
