/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  ClipboardList,
  FolderKanban,
  LogOut,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GamesHub } from './components/GamesHub';
import { LineupManager } from './components/LineupManager';
import { LiveScorekeeper } from './components/LiveScorekeeper';
import { PostGameReport } from './components/PostGameReport';
import { RosterManager } from './components/RosterManager';
import { auth } from './lib/firebase';
import {
  createNewGame,
  subscribeGamePlateAppearances,
  subscribeUserGames,
  subscribeUserRosterPlayers,
} from './lib/gameService';
import type { GameDoc, PlateAppearanceDoc, RosterPlayerDoc } from './types/baseball';

type AppTab = 'record' | 'lineup' | 'roster' | 'report' | 'games';

function ScorekeeperShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [games, setGames] = useState<GameDoc[]>([]);
  const [rosterPlayers, setRosterPlayers] = useState<RosterPlayerDoc[]>([]);
  const [gamesLoaded, setGamesLoaded] = useState(false);
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [pas, setPas] = useState<PlateAppearanceDoc[]>([]);
  const [activeTab, setActiveTab] = useState<AppTab>('record');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const initAttemptedRef = useRef<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3400);
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setGames([]);
        setRosterPlayers([]);
        setPas([]);
        setGamesLoaded(false);
        setActiveGameId(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    setGamesLoaded(false);
    const unsubGames = subscribeUserGames(user.uid, (list) => {
      setGames(list);
      setGamesLoaded(true);
    });
    const unsubRoster = subscribeUserRosterPlayers(user.uid, (list) => {
      setRosterPlayers(list);
    });
    return () => {
      unsubGames();
      unsubRoster();
    };
  }, [user]);

  // Auto-create 1 default game on very first sign-in so default lineups are ready immediately
  useEffect(() => {
    if (!user || !gamesLoaded) return;
    const initKey = `baseball_init_${user.uid}`;
    if (
      games.length === 0 &&
      initAttemptedRef.current !== user.uid &&
      !localStorage.getItem(initKey)
    ) {
      initAttemptedRef.current = user.uid;
      localStorage.setItem(initKey, '1');
      void createNewGame(user.uid, '藍鷹隊', '紅獅隊', '藍鷹隊 vs 紅獅隊').then(
        (id) => {
          setActiveGameId(id);
        }
      );
      return;
    }

    if (games.length > 0) {
      if (!activeGameId || !games.some((g) => g.id === activeGameId)) {
        setActiveGameId(games[0].id);
      }
    } else {
      setActiveGameId(null);
    }
  }, [user, gamesLoaded, games, activeGameId]);

  useEffect(() => {
    if (!user || !activeGameId) {
      setPas([]);
      return;
    }
    const unsub = subscribeGamePlateAppearances(user.uid, activeGameId, (list) => {
      setPas(list);
    });
    return () => unsub();
  }, [user, activeGameId]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm font-semibold text-slate-600">正在載入棒球計分板...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const activeGame = games.find((g) => g.id === activeGameId) ?? null;

  const navItems: { id: AppTab; label: string; mobileLabel: string; icon: typeof ClipboardList }[] = [
    { id: 'record', label: '成績輸入', mobileLabel: '成績輸入', icon: ClipboardList },
    { id: 'report', label: '本場戰報', mobileLabel: '本場戰報', icon: BarChart3 },
    { id: 'lineup', label: '創建比賽', mobileLabel: '創建比賽', icon: Users },
    { id: 'roster', label: '球員登錄', mobileLabel: '球員登錄', icon: UserPlus },
    { id: 'games', label: '比賽查詢', mobileLabel: '比賽查詢', icon: FolderKanban },
  ];

  async function handleSignOut() {
    await signOut(auth);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 lg:pb-10">
      {/* Desktop 3-Zone Top Bar & Mobile Compact Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-12 lg:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => setActiveTab('record')}
            className="font-display text-xl lg:text-2xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            棒球打擊計分板
          </button>

          {/* Zone 2: Desktop Single-Line Nav Links */}
          <nav className="hidden lg:flex items-center gap-6">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-2 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-emerald-700 text-emerald-800'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary User Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>登出</span>
            </button>
          </div>
        </div>
      </header>

      {/* Non-blocking Status Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-14 lg:top-20 left-1/2 -translate-x-1/2 z-40 max-w-md w-[calc(100%-2rem)] bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg text-sm font-semibold text-center"
        >
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6">
        {activeTab === 'roster' ? (
          <RosterManager
            uid={user.uid}
            players={rosterPlayers}
            onNotify={showToast}
            onGoToLineup={() => setActiveTab('lineup')}
          />
        ) : !gamesLoaded ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
            正在同步您的雲端比賽資料...
          </div>
        ) : activeTab === 'lineup' ? (
          <LineupManager
            uid={user.uid}
            game={activeGame}
            rosterPlayers={rosterPlayers}
            onGameCreated={(id) => setActiveGameId(id)}
            onGoToRoster={() => setActiveTab('roster')}
            onNotify={showToast}
          />
        ) : activeTab === 'games' || !activeGame ? (
          <GamesHub
            uid={user.uid}
            games={games}
            activeGameId={activeGameId}
            onSelectGame={(id) => {
              setActiveGameId(id);
              setActiveTab('record');
            }}
            onGoToLineupCreate={() => setActiveTab('lineup')}
            onNotify={showToast}
          />
        ) : activeTab === 'record' ? (
          <LiveScorekeeper
            game={activeGame}
            pas={pas}
            uid={user.uid}
            rosterPlayers={rosterPlayers}
            onOpenReport={() => setActiveTab('report')}
            onNotify={showToast}
          />
        ) : (
          <PostGameReport game={activeGame} pas={pas} onNotify={showToast} />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (64px) */}
      <nav
        aria-label="行動版主要導覽"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  isActive ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.8} />
                <span className="text-[11px] font-bold tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ScorekeeperShell />
    </ErrorBoundary>
  );
}
