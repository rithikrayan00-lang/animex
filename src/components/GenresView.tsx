import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2, Play } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { useCatalog } from '../context/CatalogContext';
import { fetchGenreCovers } from '../lib/anilist';
import { ALL_GENRES, AnimeSeries, Episode } from '../types/anime';
import { AnimeCard } from './AnimeCard';

interface GenresViewProps {
  initialGenre?: string | null;
  onOpenSeries: (anime: AnimeSeries) => void;
  onPlayEpisode: (anime: AnimeSeries, episode: Episode) => void;
}

const GENRE_META: Record<string, { tagline: string; accent: string }> = {
  Action: {
    tagline: 'High-stakes battles, swordplay, and kinetic sakuga.',
    accent: 'from-purple-500/30 to-fuchsia-900/20',
  },
  Adventure: {
    tagline: 'Expansive journeys across uncharted realms and skies.',
    accent: 'from-amber-500/30 to-purple-900/20',
  },
  Comedy: {
    tagline: 'Sharp timing, eccentric casts, and lighthearted chaos.',
    accent: 'from-yellow-500/30 to-purple-900/20',
  },
  Drama: {
    tagline: 'Character-driven stories of ambition, loss, and resolve.',
    accent: 'from-indigo-500/30 to-slate-900/20',
  },
  Fantasy: {
    tagline: 'Ancient magic systems, guilds, and mythical worlds.',
    accent: 'from-violet-500/30 to-indigo-900/20',
  },
  Horror: {
    tagline: 'Eerie folklore, curses, and atmospheric dread.',
    accent: 'from-rose-600/30 to-zinc-900/20',
  },
  Mystery: {
    tagline: 'Locked-room puzzles, conspiracies, and hidden truths.',
    accent: 'from-sky-500/30 to-indigo-900/20',
  },
  Psychological: {
    tagline: 'Mind games, fractured memories, and moral tension.',
    accent: 'from-purple-500/30 to-zinc-900/20',
  },
  Romance: {
    tagline: 'Unspoken confessions, summer festivals, and first loves.',
    accent: 'from-pink-500/30 to-purple-900/20',
  },
  'Sci-Fi': {
    tagline: 'Cybernetic cities, orbital frontiers, and time loops.',
    accent: 'from-cyan-500/30 to-indigo-900/20',
  },
  'Slice of Life': {
    tagline: 'Quiet afternoons, seasonal routines, and warm camaraderie.',
    accent: 'from-emerald-500/30 to-teal-900/20',
  },
  Sports: {
    tagline: 'Rivalries, split-second plays, and championship dreams.',
    accent: 'from-violet-500/30 to-fuchsia-900/20',
  },
  Supernatural: {
    tagline: 'Spirit realms, exorcists, and powers beyond the veil.',
    accent: 'from-fuchsia-500/30 to-indigo-900/20',
  },
  Thriller: {
    tagline: 'Relentless suspense and ticking-clock survival.',
    accent: 'from-red-500/30 to-zinc-900/20',
  },
  Mecha: {
    tagline: 'Piloted mobile frames, orbital warfare, and heavy steel.',
    accent: 'from-blue-500/30 to-slate-900/20',
  },
  Music: {
    tagline: 'Rooftop rehearsals, stage lights, and resonant chords.',
    accent: 'from-fuchsia-400/30 to-purple-900/20',
  },
};

const GENRE_LIST = ALL_GENRES.filter((g) => g !== 'All');

export const GenresView: React.FC<GenresViewProps> = ({
  initialGenre = null,
  onOpenSeries,
  onPlayEpisode,
}) => {
  const { watchlist, toggleWatchlist, preferences } = useAppState();
  const { catalog, searchLive, isLiveAniList } = useCatalog();

  const [activeGenre, setActiveGenre] = useState<string | null>(initialGenre);

  useEffect(() => {
    setActiveGenre(initialGenre);
  }, [initialGenre]);
  const [genreLiveShows, setGenreLiveShows] = useState<AnimeSeries[] | null>(null);
  const [loadingGenre, setLoadingGenre] = useState(false);
  const [serverGenreCovers, setServerGenreCovers] = useState<
    Record<string, { coverUrl: string; title: string }>
  >({});

  useEffect(() => {
    let cancelled = false;
    void fetchGenreCovers().then((covers) => {
      if (!cancelled && Object.keys(covers).length > 0) {
        setServerGenreCovers(covers);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleCatalog = useMemo(
    () =>
      preferences.matureContent
        ? catalog
        : catalog.filter((a) => a.maturityRating !== 'TV-MA'),
    [catalog, preferences.matureContent]
  );

  // Fetch live AniList titles whenever a genre is opened
  useEffect(() => {
    if (!activeGenre) {
      setGenreLiveShows(null);
      setLoadingGenre(false);
      return;
    }

    let cancelled = false;
    setLoadingGenre(true);
    searchLive('', [activeGenre])
      .then((results) => {
        if (!cancelled) setGenreLiveShows(results);
      })
      .catch(() => {
        if (!cancelled) setGenreLiveShows(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingGenre(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeGenre, searchLive]);

  const genreCards = useMemo(() => {
    const usedUrls = new Set<string>();
    const usedShowIds = new Set<string>();

    return GENRE_LIST.map((genre) => {
      const matches = visibleCatalog.filter((a) => a.genres.includes(genre));
      const serverCover = serverGenreCovers[genre];

      let coverUrl = '';
      if (serverCover?.coverUrl && !usedUrls.has(serverCover.coverUrl)) {
        coverUrl = serverCover.coverUrl;
        usedUrls.add(coverUrl);
      } else {
        const rankedMatches = [...matches].sort((a, b) => {
          const aPrimary = a.genres[0] === genre ? 1 : 0;
          const bPrimary = b.genres[0] === genre ? 1 : 0;
          const aBanner = a.bannerUrl && a.bannerUrl !== a.posterUrl ? 1 : 0;
          const bBanner = b.bannerUrl && b.bannerUrl !== b.posterUrl ? 1 : 0;
          return bBanner - aBanner || bPrimary - aPrimary || b.rating - a.rating;
        });

        const uniquePick =
          rankedMatches.find(
            (a) =>
              !usedShowIds.has(a.id) &&
              (a.bannerUrl || a.posterUrl) &&
              !usedUrls.has(a.bannerUrl || a.posterUrl)
          ) ||
          rankedMatches.find((a) => !usedUrls.has(a.bannerUrl || a.posterUrl)) ||
          rankedMatches[0];

        if (uniquePick) {
          usedShowIds.add(uniquePick.id);
          coverUrl = uniquePick.bannerUrl || uniquePick.posterUrl || '';
          if (coverUrl) usedUrls.add(coverUrl);
        } else if (serverCover?.coverUrl) {
          coverUrl = serverCover.coverUrl;
        }
      }

      return {
        genre,
        count: matches.length,
        coverUrl,
        meta: GENRE_META[genre] || {
          tagline: `Explore top ${genre} anime series and films.`,
          accent: 'from-[#8B5CF6]/25 to-zinc-900/30',
        },
      };
    });
  }, [visibleCatalog, serverGenreCovers]);

  const activeGenreShows = useMemo(() => {
    if (!activeGenre) return [];
    const localMatches = visibleCatalog.filter((a) =>
      a.genres.includes(activeGenre)
    );
    if (!genreLiveShows) return localMatches;

    const seen = new Set<string>();
    const combined: AnimeSeries[] = [];
    for (const item of [...genreLiveShows, ...localMatches]) {
      if (!preferences.matureContent && item.maturityRating === 'TV-MA') continue;
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
    return combined;
  }, [activeGenre, genreLiveShows, visibleCatalog, preferences.matureContent]);

  const featuredForGenre = activeGenreShows[0];

  if (activeGenre) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 space-y-8 pb-16">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setActiveGenre(null)}
              className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Genres</span>
            </button>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">
              {activeGenre} Anime
            </h1>
            <p className="text-sm text-zinc-400">
              {GENRE_META[activeGenre]?.tagline || `Top ${activeGenre} titles`}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {loadingGenre && (
              <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A855F7]" />
                <span>Loading catalog...</span>
              </span>
            )}
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {activeGenreShows.length} titles
            </span>
          </div>
        </div>

        {/* Quick Genre Switcher Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
          {GENRE_LIST.map((g) => {
            const active = g === activeGenre;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setActiveGenre(g)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#7C3AED] text-white font-bold'
                    : 'bg-[#111022] text-zinc-300 hover:text-white border border-white/[0.08]'
                }`}
              >
                {g}
              </button>
            );
          })}
        </div>

        {/* Featured Spotlight for Selected Genre */}
        {featuredForGenre && (
          <section className="relative rounded-xl overflow-hidden bg-[#111022] border border-white/[0.08] min-h-[240px] flex items-end">
            {(featuredForGenre.bannerUrl || featuredForGenre.posterUrl) && (
              <img
                src={featuredForGenre.bannerUrl || featuredForGenre.posterUrl}
                alt={featuredForGenre.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const fallback = featuredForGenre.posterUrl;
                  if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                    e.currentTarget.src = fallback;
                  } else {
                    e.currentTarget.style.display = 'none';
                  }
                }}
                className="absolute inset-0 w-full h-full object-cover object-[center_22%] opacity-55"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#08070F] via-[#08070F]/75 to-transparent" />
            <div className="relative p-6 sm:p-8 max-w-2xl space-y-3">
              <p className="text-xs font-semibold text-[#A855F7]">
                Top Pick in {activeGenre} · {featuredForGenre.studio}
              </p>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-white">
                {featuredForGenre.title}
              </h2>
              <p className="text-sm text-zinc-300 line-clamp-2">
                {featuredForGenre.synopsis}
              </p>
              <div className="pt-1 flex items-center gap-3">
                {featuredForGenre.episodes[0] && (
                  <button
                    type="button"
                    onClick={() =>
                      onPlayEpisode(featuredForGenre, featuredForGenre.episodes[0])
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Watch E1</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenSeries(featuredForGenre)}
                  className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer"
                >
                  Series Details
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Genre Grid */}
        {activeGenreShows.length === 0 ? (
          <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-12 text-center text-sm text-zinc-400">
            Loading {activeGenre} anime titles...
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
            {activeGenreShows.map((anime) => (
              <AnimeCard
                key={anime.id}
                anime={anime}
                inWatchlist={Boolean(watchlist[anime.id])}
                onOpenSeries={onOpenSeries}
                onQuickPlay={(a) => a.episodes[0] && onPlayEpisode(a, a.episodes[0])}
                onToggleWatchlist={toggleWatchlist}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 space-y-10 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">
            Explore by Genre
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {isLiveAniList
              ? 'Select any genre below to browse anime series and films'
              : 'Select a genre to explore anime series and theatrical features'}
          </p>
        </div>
        <span className="text-xs font-mono text-zinc-400 tabular-nums">
          {genreCards.length} genres
        </span>
      </div>

      {/* Visual Genre Directory Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {genreCards.map(({ genre, count, coverUrl, meta }) => (
          <button
            key={genre}
            type="button"
            onClick={() => setActiveGenre(genre)}
            className="group relative h-48 rounded-xl overflow-hidden bg-[#111022] border border-white/[0.1] hover:border-[#A855F7]/70 text-left transition-all cursor-pointer"
          >
            {coverUrl && (
              <img
                src={coverUrl}
                alt={genre}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="absolute inset-0 w-full h-full object-cover object-[center_22%] opacity-75 group-hover:scale-[1.04] group-hover:opacity-90 transition-all duration-300"
              />
            )}
            <div
              className={`absolute inset-0 bg-gradient-to-br ${meta.accent} opacity-40`}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#08070F] via-[#08070F]/60 to-black/15" />

            <div className="relative h-full p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-lg font-display font-bold text-white drop-shadow group-hover:text-[#A855F7] transition-colors">
                  {genre}
                </span>
                <span className="text-xs font-mono text-zinc-200 tabular-nums drop-shadow">
                  {count > 0 ? `${count}+` : 'Live'}
                </span>
              </div>
              <p className="text-xs text-zinc-200 leading-relaxed line-clamp-2 drop-shadow">
                {meta.tagline}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
