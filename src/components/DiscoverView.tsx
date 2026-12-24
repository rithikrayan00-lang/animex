import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  Info,
  Play,
  Quote,
  RefreshCw,
  Sparkles,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { useCatalog } from '../context/CatalogContext';
import { fetchAnimeQuote } from '../lib/anilist';
import { getPersonalizedRecommendations } from '../lib/recommendations';
import { AnimeQuote, AnimeSeries, Episode } from '../types/anime';
import { AnimeCard } from './AnimeCard';
import { formatClock } from './AnimePlayer';

interface DiscoverViewProps {
  onOpenSeries: (anime: AnimeSeries) => void;
  onPlayEpisode: (anime: AnimeSeries, episode: Episode, startSec?: number) => void;
  onNavigateBrowse: () => void;
  onNavigateSimulcasts: () => void;
  onNavigateWatchlist: () => void;
}

function splitHeroTitle(title: string): [string, string] {
  const words = title.trim().split(/\s+/);
  if (words.length <= 1) return [title, ''];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  onOpenSeries,
  onPlayEpisode,
  onNavigateBrowse,
  onNavigateSimulcasts,
  onNavigateWatchlist,
}) => {
  const {
    user,
    signingIn,
    signInWithGoogle,
    watchlist,
    toggleWatchlist,
    progressMap,
    removeEpisodeProgress,
    preferences,
  } = useAppState();
  const {
    catalog,
    trendingAnime,
    simulcastAnime,
    movieAnime,
    ghibliAnime,
    anikotoRecentAnime,
    anitoonAnime,
    loadingCatalog,
    catalogError,
    refreshCatalog,
    isLiveAniList,
    ensureIdsLoaded,
  } = useCatalog();

  const [dailyQuote, setDailyQuote] = useState<AnimeQuote | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);

  const loadFreshQuote = (fresh = false) => {
    setLoadingQuote(true);
    void fetchAnimeQuote(undefined, fresh)
      .then((q) => {
        if (q) setDailyQuote(q);
      })
      .finally(() => setLoadingQuote(false));
  };

  useEffect(() => {
    loadFreshQuote(false);
  }, []);

  useEffect(() => {
    const ids = [
      ...Object.keys(watchlist),
      ...Object.values(progressMap).map((p) => p.animeId),
    ];
    if (ids.length > 0) {
      void ensureIdsLoaded(ids);
    }
  }, [watchlist, progressMap, ensureIdsLoaded]);

  const filterMature = (list: AnimeSeries[]) =>
    preferences.matureContent
      ? list
      : list.filter((a) => a.maturityRating !== 'TV-MA');

  const visibleCatalog = useMemo(
    () => filterMature(catalog),
    [catalog, preferences.matureContent]
  );

  const heroShows = useMemo(() => {
    const pool = filterMature(trendingAnime);
    const withBanner = pool.filter(
      (a) => a.bannerUrl && a.bannerUrl !== a.posterUrl
    );
    const chosen = withBanner.length >= 3 ? withBanner : pool;
    return chosen.slice(0, 5);
  }, [trendingAnime, preferences.matureContent]);

  const [heroIdx, setHeroIdx] = useState(0);
  const activeHero =
    heroShows[heroIdx % Math.max(1, heroShows.length)] || visibleCatalog[0] || null;

  const trendingGridShows = useMemo(() => {
    const base = filterMature(trendingAnime);
    const dedup = new Map<string, AnimeSeries>();
    for (const item of [...base, ...visibleCatalog]) {
      if (!dedup.has(item.id)) dedup.set(item.id, item);
      if (dedup.size >= 8) break;
    }
    return Array.from(dedup.values());
  }, [trendingAnime, visibleCatalog, preferences.matureContent]);

  const recentlyUpdatedCards = useMemo(() => {
    const source =
      anikotoRecentAnime.length > 0
        ? filterMature(anikotoRecentAnime)
        : filterMature(simulcastAnime).length > 0
        ? filterMature(simulcastAnime)
        : visibleCatalog;

    return source.slice(0, 4).map((anime, i) => {
      const latestEp =
        anime.episodes[anime.episodes.length - 1] || anime.episodes[0];
      const epCount =
        anime.nextAiringEpisode && anime.nextAiringEpisode.episode > 1
          ? anime.nextAiringEpisode.episode - 1
          : latestEp?.episodeNumber || anime.episodes.length || 1;
      const metaLabel = anime.nextAiringEpisode?.timeUntilAiring
        ? anime.simulcastDay
          ? `${anime.simulcastDay} · ${anime.simulcastTimeJst || 'Simulcast'}`
          : 'Airing now'
        : anime.audioTracks.includes('dub')
        ? 'Sub & Dub available'
        : `${anime.seasonLabel || anime.releaseYear}`;
      return {
        anime,
        episode: latestEp,
        epLabel: `Ep ${epCount}`,
        metaLabel: metaLabel || (i === 0 ? 'Recently added' : anime.seasonLabel),
      };
    });
  }, [anikotoRecentAnime, simulcastAnime, visibleCatalog, preferences.matureContent]);

  const continueWatchingItems = useMemo(() => {
    return Object.values(progressMap)
      .filter((p) => !p.completed && p.progressSeconds > 0)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((prog) => {
        const anime = visibleCatalog.find((a) => a.id === prog.animeId);
        const episode = anime?.episodes.find((e) => e.id === prog.episodeId);
        if (!anime || !episode) return null;
        return { anime, episode, progress: prog };
      })
      .filter(Boolean) as {
      anime: AnimeSeries;
      episode: Episode;
      progress: { progressSeconds: number; durationSeconds: number };
    }[];
  }, [progressMap, visibleCatalog]);

  const recommendations = useMemo(
    () =>
      getPersonalizedRecommendations(
        catalog,
        progressMap,
        watchlist,
        preferences.matureContent,
        5
      ),
    [catalog, progressMap, watchlist, preferences.matureContent]
  );

  const simulcastShows = useMemo(
    () => filterMature(simulcastAnime),
    [simulcastAnime, preferences.matureContent]
  );

  const spotlightFilm = useMemo(() => {
    const films = filterMature(movieAnime);
    return films.find((m) => m.bannerUrl !== m.posterUrl) || films[0] || visibleCatalog[0];
  }, [movieAnime, visibleCatalog, preferences.matureContent]);

  const ghibliShows = useMemo(
    () => filterMature(ghibliAnime).slice(0, 10),
    [ghibliAnime, preferences.matureContent]
  );

  const featuredAnitoonShows = useMemo(
    () => filterMature(anitoonAnime).slice(0, 10),
    [anitoonAnime, preferences.matureContent]
  );

  if (!activeHero) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white dark:bg-[#111022] border border-purple-200 dark:border-purple-500/20 rounded-2xl p-10 text-center space-y-4">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-zinc-900 dark:text-white">
            {loadingCatalog ? 'Loading live anime catalog...' : 'Live anime catalog unavailable'}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
            {loadingCatalog
              ? 'Syncing trending series, simulcasts, and theatrical releases.'
              : catalogError || 'Unable to reach the live anime catalog right now.'}
          </p>
          {!loadingCatalog && (
            <button
              type="button"
              onClick={() => void refreshCatalog()}
              className="px-5 py-2.5 rounded-lg animex-gradient-btn text-white text-sm font-bold cursor-pointer"
            >
              Retry Catalog Sync
            </button>
          )}
        </div>
      </div>
    );
  }

  const heroInWatchlist = Boolean(watchlist[activeHero.id]);
  const heroFirstEp = activeHero.episodes[0];
  const heroResume = heroFirstEp ? progressMap[heroFirstEp.id] : undefined;
  const heroScore10 = Math.min(10, activeHero.rating * 2).toFixed(1);
  const [heroTitleLead, heroTitleAccent] = splitHeroTitle(activeHero.title);

  return (
    <div className="space-y-8 sm:space-y-10 pb-16 overflow-x-hidden">
      {/* 1. Neon Purple Hero Showcase Carousel */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
        <div className="relative w-full min-h-[420px] sm:min-h-[460px] lg:min-h-[490px] rounded-2xl overflow-hidden bg-[#0E0B1E] border border-purple-500/20 shadow-2xl shadow-purple-950/30 flex items-center">
          {(activeHero.bannerUrl || activeHero.posterUrl) && (
            <img
              src={activeHero.bannerUrl || activeHero.posterUrl}
              alt={activeHero.title}
              referrerPolicy="no-referrer"
              onError={(e) => {
                const fallback = activeHero.posterUrl;
                if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                  e.currentTarget.src = fallback;
                } else {
                  e.currentTarget.style.display = 'none';
                }
              }}
              className="absolute inset-0 w-full h-full object-cover object-[center_22%] transition-opacity duration-500"
            />
          )}

          {/* Sweeping Neon Purple Scrim */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#090714] via-[#090714]/82 to-[#2E1065]/15 pointer-events-none" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090714]/92 via-transparent to-[#090714]/35 pointer-events-none" />

          {/* Floating Slide Arrows */}
          {heroShows.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous featured slide"
                onClick={() =>
                  setHeroIdx((prev) => (prev - 1 + heroShows.length) % heroShows.length)
                }
                className="hidden sm:flex items-center justify-center absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#090714]/70 hover:bg-[#7C3AED] border border-white/15 text-zinc-200 hover:text-white transition-colors cursor-pointer backdrop-blur-md"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Next featured slide"
                onClick={() => setHeroIdx((prev) => (prev + 1) % heroShows.length)}
                className="hidden sm:flex items-center justify-center absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#090714]/70 hover:bg-[#7C3AED] border border-white/15 text-zinc-200 hover:text-white transition-colors cursor-pointer backdrop-blur-md"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          <div className="relative z-10 w-full flex flex-col justify-center px-6 sm:px-14 lg:px-16 pt-10 pb-14">
            <div className="max-w-2xl space-y-3.5 sm:space-y-4">
              {/* Trending Kicker */}
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7C3AED]/85 border border-purple-400/40 text-xs font-semibold text-white w-fit shadow-md shadow-purple-900/40">
                <Flame className="w-3.5 h-3.5 text-fuchsia-200" />
                <span>
                  {activeHero.isSimulcast
                    ? `${activeHero.seasonLabel} Simulcast`
                    : `Trending ${activeHero.format}`}
                </span>
              </div>

              {/* Clean Metadata Details */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-purple-100/90 font-medium">
                <span>{activeHero.genres.slice(0, 3).join(' / ')}</span>
                <span aria-hidden="true" className="text-purple-300/60">·</span>
                <span>
                  {activeHero.audioTracks.includes('dub') ? 'Sub / Dub' : 'Subtitled'}
                </span>
                <span aria-hidden="true" className="text-purple-300/60">·</span>
                <span>{activeHero.studio}</span>
              </div>

              {/* Dramatic Two-Tone Display Headline */}
              <h1 className="text-3xl sm:text-5xl lg:text-[52px] font-display font-extrabold tracking-tight leading-[1.05] text-balance drop-shadow-lg line-clamp-2">
                <span className="text-white">{heroTitleLead}</span>
                {heroTitleAccent && (
                  <>
                    {' '}
                    <span className="animex-title-gradient">{heroTitleAccent}</span>
                  </>
                )}
              </h1>

              {/* Full Synopsis (like previous version) */}
              <p className="text-sm sm:text-[15px] text-zinc-200/90 leading-relaxed line-clamp-3 max-w-xl">
                {activeHero.synopsis || activeHero.tagline}
              </p>

              {/* Rating, Year & Episode Count Row */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-zinc-200 font-medium tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Star className="w-4 h-4 text-[#FACC15] fill-[#FACC15]" />
                  <span className="font-bold text-white">{heroScore10}/10</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-zinc-300">
                  <Calendar className="w-3.5 h-3.5 text-purple-300" />
                  <span>{activeHero.releaseYear}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-zinc-300">
                  <Tv className="w-3.5 h-3.5 text-purple-300" />
                  <span>
                    {activeHero.format === 'Movie'
                      ? 'Feature Film'
                      : `${activeHero.episodes.length} Episodes`}
                  </span>
                </span>
              </div>

              {/* Primary + Secondary CTAs (matching previous version controls) */}
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    heroFirstEp &&
                    onPlayEpisode(
                      activeHero,
                      heroFirstEp,
                      heroResume && !heroResume.completed ? heroResume.progressSeconds : 0
                    )
                  }
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl animex-gradient-btn text-white text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    {heroResume && !heroResume.completed
                      ? `Resume S${heroFirstEp.seasonNumber} E${heroFirstEp.episodeNumber}`
                      : 'Watch Now'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleWatchlist(activeHero.id)}
                  className={`inline-flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer backdrop-blur-sm ${
                    heroInWatchlist
                      ? 'bg-[#7C3AED]/30 border-[#A855F7] text-[#E9D5FF]'
                      : 'bg-[#0B0917]/75 border-white/20 text-white hover:border-purple-400/60'
                  }`}
                >
                  {heroInWatchlist ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>In Watchlist</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4" />
                      <span>Add to Watchlist</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onOpenSeries(activeHero)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-[#191432] border border-white/20 hover:border-purple-400/60 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer backdrop-blur-sm"
                >
                  <Info className="w-4 h-4" />
                  <span>Series Details</span>
                </button>
              </div>
            </div>
          </div>

          {/* Bottom-Left Slide Indicators */}
          {heroShows.length > 1 && (
            <div className="absolute bottom-5 left-6 sm:left-14 lg:left-16 z-20 flex items-center gap-2">
              {heroShows.map((show, idx) => (
                <button
                  key={show.id}
                  type="button"
                  aria-label={`Show featured anime ${show.title}`}
                  onClick={() => setHeroIdx(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === heroIdx % heroShows.length
                      ? 'w-7 bg-[#A855F7]'
                      : 'w-2 bg-white/30 hover:bg-white/55'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
        {/* 2. Main Bento Row 1: Recently Added Anime (9 cols) + Promo CTA Card (3 cols) */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          <div className="xl:col-span-9 flex flex-col space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span className="animex-section-notch" aria-hidden="true" />
                <h2 className="text-xl sm:text-2xl font-display font-bold text-zinc-900 dark:text-white">
                  Recently Added Anime
                </h2>
              </div>
              <button
                type="button"
                onClick={onNavigateBrowse}
                className="text-sm font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:text-[#6D28D9] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View All
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 flex-1">
              {recentlyUpdatedCards.map(({ anime, episode, epLabel, metaLabel }) => (
                <button
                  key={anime.id}
                  type="button"
                  onClick={() => episode && onPlayEpisode(anime, episode)}
                  className="group flex flex-col text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A855F7] rounded-xl"
                >
                  <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#111022] border border-purple-200/70 dark:border-white/[0.08] group-hover:border-[#A855F7]/60 transition-colors">
                    <img
                      src={episode?.thumbnailUrl || anime.bannerUrl || anime.posterUrl}
                      alt={`${anime.title} latest episode`}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const fallback = anime.posterUrl;
                        if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                          e.currentTarget.src = fallback;
                        }
                      }}
                      className="w-full h-full object-cover object-[center_20%] transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#08070F]/80 via-transparent to-transparent" />
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="w-10 h-10 rounded-full animex-gradient-btn text-white flex items-center justify-center">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                    </div>
                    <span className="absolute bottom-2 right-2 px-2.5 py-0.5 rounded-md bg-[#7C3AED] text-[11px] font-bold text-white shadow-md tabular-nums">
                      {epLabel}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-display font-bold text-zinc-900 dark:text-white group-hover:text-[#A855F7] transition-colors truncate">
                    {anime.title}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                    {metaLabel}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Right Promo Card: Watch Anime Without Limits! */}
          <aside className="xl:col-span-3 relative rounded-2xl overflow-hidden bg-gradient-to-br from-[#2E1065] via-[#1B103B] to-[#0D091D] border border-purple-400/25 p-5 sm:p-6 flex flex-col justify-between min-h-[210px] shadow-xl shadow-purple-950/30">
            {/* Decorative Neon Moon & Silhouette SVG */}
            <svg
              viewBox="0 0 260 220"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-90"
            >
              <defs>
                <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#E9D5FF" stopOpacity="0.95" />
                  <stop offset="52%" stopColor="#A855F7" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="205" cy="78" r="88" fill="url(#moonGlow)" />
              <circle cx="205" cy="78" r="46" fill="#C084FC" fillOpacity="0.55" />
              {/* Distant ridge & foreground cliff */}
              <path
                d="M90 220 L145 158 L178 170 L215 135 L260 155 L260 220 Z"
                fill="#110A29"
                fillOpacity="0.88"
              />
              {/* Lone sword silhouette */}
              <path
                d="M196 146 L200 112 L205 112 L208 128 L216 146 L206 142 L204 166 L199 166 L201 144 Z"
                fill="#090616"
              />
              <line x1="184" y1="126" x2="218" y2="112" stroke="#090616" strokeWidth="3" strokeLinecap="round" />
            </svg>

            <div className="relative z-10 space-y-2.5 max-w-[190px]">
              <Crown className="w-7 h-7 text-[#C084FC] fill-[#A855F7]/30" />
              <h3 className="text-xl font-display font-extrabold text-white leading-tight">
                Watch Anime Without Limits!
              </h3>
              <p className="text-xs text-purple-200/85">
                {user
                  ? 'Your watchlist & progress sync automatically.'
                  : 'Join ANIMEX Today'}
              </p>
            </div>

            <div className="relative z-10 pt-4">
              {user ? (
                <button
                  type="button"
                  onClick={onNavigateWatchlist}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg animex-gradient-btn text-white text-xs font-bold cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>My Watchlist</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={signInWithGoogle}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg animex-gradient-btn disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{signingIn ? 'Signing in...' : 'Sign Up'}</span>
                </button>
              )}
            </div>
          </aside>
        </section>

        {/* 3. Trending Anime Full-Width Showcase */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <span className="animex-section-notch" aria-hidden="true" />
              <h2 className="text-xl sm:text-2xl font-display font-bold text-zinc-900 dark:text-white">
                Trending Anime
              </h2>
            </div>
            <button
              type="button"
              onClick={onNavigateBrowse}
              className="inline-flex items-center gap-1 text-sm font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:text-[#6D28D9] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 sm:gap-4">
            {trendingGridShows.map((anime) => (
              <AnimeCard
                key={anime.id}
                anime={anime}
                variant="overlay"
                inWatchlist={Boolean(watchlist[anime.id])}
                onOpenSeries={onOpenSeries}
                onQuickPlay={(a) => a.episodes[0] && onPlayEpisode(a, a.episodes[0])}
                onToggleWatchlist={toggleWatchlist}
              />
            ))}
          </div>
        </section>

        {/* 4. Continue Watching Shelf (when active progress exists) */}
        {continueWatchingItems.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span className="animex-section-notch" aria-hidden="true" />
                <h2 className="text-xl sm:text-2xl font-display font-bold text-zinc-900 dark:text-white">
                  Continue Watching
                </h2>
              </div>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {continueWatchingItems.length} in progress
              </span>
            </div>

            <div className="flex overflow-x-auto overscroll-x-contain snap-x snap-proximity gap-4 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:gap-5 sm:overflow-visible shelf-scroll">
              {continueWatchingItems.slice(0, 6).map(({ anime, episode, progress }) => {
                const pct = Math.min(
                  100,
                  Math.round((progress.progressSeconds / Math.max(1, progress.durationSeconds)) * 100)
                );
                return (
                  <div
                    key={episode.id}
                    className="w-[78vw] max-w-[300px] shrink-0 snap-start sm:w-auto sm:max-w-none group relative bg-white dark:bg-[#111022] border border-purple-200 dark:border-purple-500/20 rounded-xl overflow-hidden hover:border-[#A855F7]/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onPlayEpisode(anime, episode, progress.progressSeconds)
                      }
                      className="w-full text-left cursor-pointer"
                    >
                      <div className="relative aspect-video bg-black overflow-hidden">
                        <img
                          src={episode.thumbnailUrl || anime.bannerUrl || anime.posterUrl}
                          alt={`${anime.title} ${episode.title}`}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const fallback = anime.bannerUrl || anime.posterUrl;
                            if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                              e.currentTarget.src = fallback;
                            }
                          }}
                          className="w-full h-full object-cover object-[center_20%] group-hover:scale-[1.03] transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <div className="w-12 h-12 rounded-full animex-gradient-btn text-white flex items-center justify-center shadow-lg">
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          </div>
                        </div>
                        <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full bg-gradient-to-r from-[#7C3AED] to-[#C084FC]"
                          />
                        </div>
                      </div>

                      <div className="p-4">
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-medium truncate">
                          {anime.title}
                        </p>
                        <p className="mt-1 text-sm font-display font-semibold text-zinc-900 dark:text-white truncate">
                          S{episode.seasonNumber} E{episode.episodeNumber} · {episode.title}
                        </p>
                        <p className="mt-1.5 text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {formatClock(progress.progressSeconds)} /{' '}
                          {formatClock(progress.durationSeconds)}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-label={`Remove ${episode.title} from Continue Watching`}
                      onClick={() => removeEpisodeProgress(episode.id)}
                      className="absolute top-2.5 right-2.5 p-2 rounded-lg bg-black/75 text-zinc-200 hover:text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 5. Recommended For You / Top Rated Picks */}
        {recommendations.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-baseline justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <span className="animex-section-notch mt-1.5" aria-hidden="true" />
                <div>
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-zinc-900 dark:text-white">
                    {recommendations[0].isColdStart
                      ? 'Top Rated Picks'
                      : 'Recommended For You'}
                  </h2>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                    {recommendations[0].isColdStart
                      ? 'Highest-rated live series across Shonen, Seinen, Shojo, and Josei'
                      : 'Ranked by genre, studio, and completion depth from your watch history'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onNavigateBrowse}
                className="text-sm font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:text-[#6D28D9] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore All
              </button>
            </div>

            <div className="flex overflow-x-auto overscroll-x-contain snap-x snap-proximity gap-3.5 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-3 lg:grid-cols-5 sm:gap-5 sm:overflow-visible shelf-scroll">
              {recommendations.map((rec) => (
                <div
                  key={rec.anime.id}
                  className="w-[44vw] max-w-[185px] shrink-0 snap-start sm:w-auto sm:max-w-none"
                >
                  <AnimeCard
                    anime={rec.anime}
                    inWatchlist={Boolean(watchlist[rec.anime.id])}
                    subtitleNote={
                      rec.isColdStart
                        ? rec.reason
                        : `${rec.matchPercent}% match · ${rec.reason}`
                    }
                    onOpenSeries={onOpenSeries}
                    onQuickPlay={(a) => a.episodes[0] && onPlayEpisode(a, a.episodes[0])}
                    onToggleWatchlist={toggleWatchlist}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 6. Live Simulcasts Shelf */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <span className="animex-section-notch mt-1.5" aria-hidden="true" />
              <div>
                <h2 className="text-xl sm:text-2xl font-display font-bold text-zinc-900 dark:text-white">
                  {isLiveAniList ? 'Live Simulcasts Airing Now' : 'Seasonal Simulcasts'}
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                  {isLiveAniList
                    ? 'Currently airing series synced live with Japan broadcast schedules'
                    : 'New episodes streaming within an hour of Japan broadcast'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onNavigateSimulcasts}
              className="text-sm font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:text-[#6D28D9] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              View Schedule
            </button>
          </div>

          <div className="flex overflow-x-auto overscroll-x-contain snap-x snap-proximity gap-3.5 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-3 lg:grid-cols-5 sm:gap-5 sm:overflow-visible shelf-scroll">
            {simulcastShows.slice(0, 5).map((anime) => (
              <div
                key={anime.id}
                className="w-[44vw] max-w-[185px] shrink-0 snap-start sm:w-auto sm:max-w-none"
              >
                <AnimeCard
                  anime={anime}
                  inWatchlist={Boolean(watchlist[anime.id])}
                  onOpenSeries={onOpenSeries}
                  onQuickPlay={(a) => a.episodes[0] && onPlayEpisode(a, a.episodes[0])}
                  onToggleWatchlist={toggleWatchlist}
                />
              </div>
            ))}
          </div>
        </section>

        {/* 7. Asymmetric Feature Film Spotlight */}
        {spotlightFilm && (
          <section className="bg-white dark:bg-[#111022] border border-purple-200 dark:border-purple-500/20 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-lg shadow-purple-950/15">
            <div className="lg:col-span-7 relative min-h-[260px] lg:min-h-[340px] bg-[#08070F]">
              {(spotlightFilm.bannerUrl || spotlightFilm.posterUrl) && (
                <img
                  src={spotlightFilm.bannerUrl || spotlightFilm.posterUrl}
                  alt={spotlightFilm.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const fallback = spotlightFilm.posterUrl;
                    if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                      e.currentTarget.src = fallback;
                    } else {
                      e.currentTarget.style.display = 'none';
                    }
                  }}
                  className="w-full h-full object-cover object-[center_22%]"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-transparent to-white dark:to-[#111022]" />
            </div>
            <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-center space-y-4">
              <div className="text-xs font-semibold text-[#7C3AED] dark:text-[#C084FC]">
                Theatrical Feature · {spotlightFilm.releaseYear} · {spotlightFilm.studio}
              </div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-zinc-900 dark:text-white text-balance">
                {spotlightFilm.title}
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-4">
                {spotlightFilm.synopsis}
              </p>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                {Math.max(60, Math.round((spotlightFilm.episodes[0]?.durationSeconds || 6000) / 60))}m ·{' '}
                {spotlightFilm.audioTracks.includes('dub') ? 'Sub / Dub' : 'Subtitled'} ·{' '}
                {Math.min(10, spotlightFilm.rating * 2).toFixed(1)}/10
              </div>
              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    spotlightFilm.episodes[0] &&
                    onPlayEpisode(spotlightFilm, spotlightFilm.episodes[0])
                  }
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl animex-gradient-btn text-white text-sm font-bold transition-all cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Stream Film</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSeries(spotlightFilm)}
                  className="px-4 py-2.5 rounded-xl border border-purple-300 dark:border-white/20 hover:border-[#A855F7] text-sm font-semibold text-zinc-800 dark:text-white transition-colors cursor-pointer"
                >
                  Details
                </button>
              </div>
            </div>
          </section>
        )}

        {/* 8. Featured Multi-Audio Picks Shelf */}
        {featuredAnitoonShows.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-baseline justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <span className="animex-section-notch mt-1.5" aria-hidden="true" />
                <div>
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-zinc-900 dark:text-white">
                    Featured Multi-Audio Picks
                  </h2>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                    Curated seasonal &amp; multi-audio anime picks
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onNavigateBrowse}
                className="text-sm font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:text-[#6D28D9] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                View All
              </button>
            </div>

            <div className="flex overflow-x-auto overscroll-x-contain snap-x snap-proximity gap-3.5 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-3 lg:grid-cols-5 sm:gap-5 sm:overflow-visible shelf-scroll">
              {featuredAnitoonShows.slice(0, 5).map((anime) => (
                <div
                  key={anime.id}
                  className="w-[44vw] max-w-[185px] shrink-0 snap-start sm:w-auto sm:max-w-none"
                >
                  <AnimeCard
                    anime={anime}
                    inWatchlist={Boolean(watchlist[anime.id])}
                    subtitleNote={anime.tagline || (anime.audioTracks.includes('dub') ? 'Multi-Audio' : 'Subtitled')}
                    onOpenSeries={onOpenSeries}
                    onQuickPlay={(a) => a.episodes[0] && onPlayEpisode(a, a.episodes[0])}
                    onToggleWatchlist={toggleWatchlist}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 9. Studio Ghibli Classics Shelf */}
        {ghibliShows.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-baseline justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <span className="animex-section-notch mt-1.5" aria-hidden="true" />
                <div>
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-zinc-900 dark:text-white">
                    Studio Ghibli Classics
                  </h2>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                    Timeless theatrical features
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onNavigateBrowse}
                className="text-sm font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:text-[#6D28D9] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore All
              </button>
            </div>

            <div className="flex overflow-x-auto overscroll-x-contain snap-x snap-proximity gap-3.5 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-3 lg:grid-cols-5 sm:gap-5 sm:overflow-visible shelf-scroll">
              {ghibliShows.slice(0, 5).map((anime) => (
                <div
                  key={anime.id}
                  className="w-[44vw] max-w-[185px] shrink-0 snap-start sm:w-auto sm:max-w-none"
                >
                  <AnimeCard
                    anime={anime}
                    inWatchlist={Boolean(watchlist[anime.id])}
                    subtitleNote={`${anime.releaseYear} · ${anime.director}`}
                    onOpenSeries={onOpenSeries}
                    onQuickPlay={(a) => a.episodes[0] && onPlayEpisode(a, a.episodes[0])}
                    onToggleWatchlist={toggleWatchlist}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 10. Iconic Anime Quote Strip */}
        {dailyQuote && (
          <section className="bg-white dark:bg-[#111022] border border-purple-200 dark:border-purple-500/20 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="p-2.5 rounded-xl bg-purple-500/15 border border-purple-400/30 text-[#7C3AED] dark:text-[#C084FC] shrink-0">
                <Quote className="w-4 h-4" />
              </div>
              <div className="space-y-1 min-w-0">
                <p className="text-sm sm:text-base text-zinc-800 dark:text-zinc-100 italic leading-relaxed">
                  &ldquo;{dailyQuote.content}&rdquo;
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-semibold text-zinc-900 dark:text-white">{dailyQuote.character}</span>
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#7C3AED] dark:text-[#C084FC] font-medium">{dailyQuote.anime}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={loadingQuote}
              onClick={() => loadFreshQuote(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-purple-50 dark:bg-[#191733] border border-purple-200 dark:border-purple-500/25 hover:border-[#A855F7] text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingQuote ? 'animate-spin text-[#A855F7]' : ''}`}
              />
              <span>New Quote</span>
            </button>
          </section>
        )}
      </div>
    </div>
  );
};
