import React, { useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { Megaphone, X } from 'lucide-react';
import { BrowseView } from './components/BrowseView';
import { DiscoverView } from './components/DiscoverView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GenresView } from './components/GenresView';
import { SearchModal } from './components/SearchModal';
import { SeriesDetailView } from './components/SeriesDetailView';
import { SimulcastsView } from './components/SimulcastsView';
import { StudioView } from './components/StudioView';
import { AnimexCrest, NavTab, TopNav } from './components/TopNav';
import { WatchWorkspace } from './components/WatchWorkspace';
import { WatchlistView } from './components/WatchlistView';
import { ProfileModal } from './components/ProfileModal';
import { SettingsView } from './components/SettingsView';
import { AppStateProvider, useAppState } from './context/AppStateContext';
import { CatalogProvider } from './context/CatalogContext';
import { AnimeSeries, Episode } from './types/anime';

type ActiveRoute =
  | { kind: 'tab'; tab: NavTab }
  | { kind: 'series'; anime: AnimeSeries; previousTab: NavTab }
  | {
      kind: 'watch';
      anime: AnimeSeries;
      episode: Episode;
      startSec: number;
      previousTab: NavTab;
    };

const THEME_KEY = 'animex_theme_v1';

function AppShell() {
  const { authError, isAdmin, studioBanner } = useAppState();
  const [route, setRoute] = useState<ActiveRoute>({ kind: 'tab', tab: 'discover' });
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [dismissedBannerAt, setDismissedBannerAt] = useState<number | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    if (authError) {
      setProfileOpen(true);
    }
  }, [authError]);

  const activeTab: NavTab =
    route.kind === 'tab' ? route.tab : route.previousTab;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigateTab = (tab: NavTab) => {
    if (tab === 'studio' && !isAdmin) return;
    setRoute({ kind: 'tab', tab });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSeries = (anime: AnimeSeries) => {
    setRoute({ kind: 'series', anime, previousTab: activeTab });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const playEpisode = (anime: AnimeSeries, episode: Episode, startSec = 0) => {
    setRoute({
      kind: 'watch',
      anime,
      episode,
      startSec,
      previousTab: activeTab,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F5F3FF] dark:bg-[#08070F] text-zinc-900 dark:text-[#F5F3FF] flex flex-col transition-colors">
      <TopNav
        activeTab={activeTab}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onNavigate={navigateTab}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
      />

      {studioBanner?.active && dismissedBannerAt !== studioBanner.updatedAtMs && (
        <div className="bg-purple-500/12 border-b border-purple-500/30 px-4 sm:px-8 py-2.5">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0 text-xs sm:text-sm">
              <Megaphone className="w-4 h-4 text-[#A855F7] shrink-0" />
              <span className="font-semibold text-zinc-900 dark:text-white shrink-0">
                {studioBanner.title}
              </span>
              {studioBanner.message && (
                <span className="text-zinc-600 dark:text-zinc-300 truncate">{studioBanner.message}</span>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss announcement"
              onClick={() => setDismissedBannerAt(studioBanner.updatedAtMs)}
              className="p-1 rounded text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {route.kind === 'watch' && (
          <WatchWorkspace
            anime={route.anime}
            episode={route.episode}
            initialTimeSec={route.startSec}
            onBackToSeries={() =>
              setRoute({
                kind: 'series',
                anime: route.anime,
                previousTab: route.previousTab,
              })
            }
            onSelectEpisode={(ep) => playEpisode(route.anime, ep, 0)}
            onSwitchSeries={(nextAnime, nextEp) =>
              playEpisode(nextAnime, nextEp || nextAnime.episodes[0], 0)
            }
          />
        )}

        {route.kind === 'series' && (
          <SeriesDetailView
            anime={route.anime}
            onBack={() => navigateTab(route.previousTab)}
            onOpenSeries={openSeries}
            onPlayEpisode={playEpisode}
          />
        )}

        {route.kind === 'tab' && route.tab === 'discover' && (
          <DiscoverView
            onOpenSeries={openSeries}
            onPlayEpisode={playEpisode}
            onNavigateBrowse={() => navigateTab('browse')}
            onNavigateSimulcasts={() => navigateTab('simulcasts')}
            onNavigateWatchlist={() => navigateTab('watchlist')}
          />
        )}

        {route.kind === 'tab' && route.tab === 'browse' && (
          <BrowseView onOpenSeries={openSeries} onPlayEpisode={playEpisode} />
        )}

        {route.kind === 'tab' && route.tab === 'genres' && (
          <GenresView
            onOpenSeries={openSeries}
            onPlayEpisode={playEpisode}
          />
        )}

        {route.kind === 'tab' && route.tab === 'simulcasts' && (
          <SimulcastsView onOpenSeries={openSeries} onPlayEpisode={playEpisode} />
        )}

        {route.kind === 'tab' && route.tab === 'watchlist' && (
          <WatchlistView
            onOpenSeries={openSeries}
            onPlayEpisode={playEpisode}
            onNavigateBrowse={() => navigateTab('browse')}
          />
        )}

        {route.kind === 'tab' && route.tab === 'settings' && <SettingsView />}

        {route.kind === 'tab' && route.tab === 'studio' && (
          <StudioView onBackToDiscover={() => navigateTab('discover')} />
        )}
      </main>

      <footer className="border-t border-purple-200/70 dark:border-purple-500/15 bg-white/80 dark:bg-[#08070F] py-8 px-4 sm:px-8 transition-colors">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-3">
            <AnimexCrest className="w-6 h-6 shrink-0" />
            <span className="font-display font-bold text-sm text-zinc-900 dark:text-white">
              ANIME<span className="text-[#8B5CF6] dark:text-[#A855F7]">X</span>
            </span>
            <span>Curated Anime, Simulcasts & Theatrical Features</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => navigateTab('browse')}
              className="hover:text-[#7C3AED] dark:hover:text-[#C084FC] cursor-pointer"
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => navigateTab('genres')}
              className="hover:text-[#7C3AED] dark:hover:text-[#C084FC] cursor-pointer"
            >
              Genres
            </button>
            <button
              type="button"
              onClick={() => navigateTab('watchlist')}
              className="hover:text-[#7C3AED] dark:hover:text-[#C084FC] cursor-pointer"
            >
              Watchlist
            </button>
            <button
              type="button"
              onClick={() => navigateTab('settings')}
              className="hover:text-[#7C3AED] dark:hover:text-[#C084FC] cursor-pointer"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="hover:text-[#7C3AED] dark:hover:text-[#C084FC] cursor-pointer"
            >
              Profile
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigateTab('studio')}
                className="hover:text-[#7C3AED] dark:hover:text-[#C084FC] cursor-pointer"
              >
                Admin Studio
              </button>
            )}
          </div>
        </div>
        <div className="max-w-[1440px] mx-auto mt-6 pt-5 border-t border-purple-200/50 dark:border-purple-500/10 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-500">
          <p>&copy; {new Date().getFullYear()} ANIMEX. All rights reserved.</p>
          <p>Stream responsibly.</p>
        </div>
      </footer>

      <SearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectSeries={openSeries}
        onPlayEpisode={playEpisode}
      />

      <ProfileModal
        isOpen={profileOpen}
        onClose={() => setProfileOpen(false)}
        onOpenStudio={() => navigateTab('studio')}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppStateProvider>
        <CatalogProvider>
          <AppShell />
        </CatalogProvider>
      </AppStateProvider>
      <Analytics />
    </ErrorBoundary>
  );
}
