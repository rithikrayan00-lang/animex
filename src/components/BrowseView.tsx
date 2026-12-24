import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, RefreshCw, Search, Tv, X } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { useCatalog } from '../context/CatalogContext';
import { fetchAnikotoRecent } from '../lib/anilist';
import { AnikotoPagination, AnimeSeries, Episode } from '../types/anime';
import { AnimeCard } from './AnimeCard';

interface BrowseViewProps {
  onOpenSeries: (anime: AnimeSeries) => void;
  onPlayEpisode: (anime: AnimeSeries, episode: Episode) => void;
}

export const BrowseView: React.FC<BrowseViewProps> = ({
  onOpenSeries,
  onPlayEpisode,
}) => {
  const { watchlist, toggleWatchlist, preferences } = useAppState();
  const {
    catalog,
    anitoonAnime,
    searchLive,
    mergeIntoCatalog,
    isLiveAniList,
    loadingCatalog,
    loadingMore,
    hasMorePages,
    loadMorePages,
    refreshCatalog,
    catalogError,
  } = useCatalog();

  const [browseSource, setBrowseSource] = useState<'merged' | 'anitoon' | 'anikoto'>('merged');
  const [searchText, setSearchText] = useState('');
  const [liveResults, setLiveResults] = useState<AnimeSeries[] | null>(null);
  const [searchingLive, setSearchingLive] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Anikoto paginated recent catalog state
  const [akPage, setAkPage] = useState(1);
  const [akItems, setAkItems] = useState<AnimeSeries[]>([]);
  const [akPagination, setAkPagination] = useState<AnikotoPagination | null>(null);
  const [akLoading, setAkLoading] = useState(false);
  const [akError, setAkError] = useState<string | null>(null);

  // Query merged live anime APIs whenever search text is entered in merged mode
  useEffect(() => {
    if (browseSource !== 'merged') return;
    const q = searchText.trim();
    if (!q) {
      setLiveResults(null);
      setSearchingLive(false);
      setSearchError(null);
      return;
    }

    let cancelled = false;
    setSearchingLive(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      searchLive(q, [])
        .then((results) => {
          if (!cancelled) {
            setLiveResults(results);
            setSearchError(null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setLiveResults(null);
            setSearchError('Could not fetch live results; showing cached catalog.');
          }
        })
        .finally(() => {
          if (!cancelled) setSearchingLive(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchText, searchLive, browseSource]);

  // Load paginated Anikoto recent catalog when viewing Anikoto tab
  useEffect(() => {
    if (browseSource !== 'anikoto') return;
    let cancelled = false;
    setAkLoading(true);
    setAkError(null);
    fetchAnikotoRecent(akPage, 20)
      .then((res) => {
        if (cancelled) return;
        setAkItems(res.items);
        setAkPagination(res.pagination);
        if (res.items.length > 0) {
          mergeIntoCatalog(res.items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAkError('Unable to load this page right now. Please try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setAkLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [browseSource, akPage, mergeIntoCatalog]);

  const filteredShows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (browseSource === 'anitoon') {
      return anitoonAnime.filter((anime) => {
        if (!preferences.matureContent && anime.maturityRating === 'TV-MA') return false;
        if (!q) return true;
        return (
          anime.title.toLowerCase().includes(q) ||
          anime.japaneseTitle.toLowerCase().includes(q) ||
          anime.studio.toLowerCase().includes(q) ||
          anime.tagline.toLowerCase().includes(q) ||
          anime.genres.some((g) => g.toLowerCase().includes(q))
        );
      });
    }

    if (browseSource === 'anikoto') {
      return akItems.filter((anime) => {
        if (!preferences.matureContent && anime.maturityRating === 'TV-MA') return false;
        if (!q) return true;
        return (
          anime.title.toLowerCase().includes(q) ||
          anime.japaneseTitle.toLowerCase().includes(q) ||
          anime.genres.some((g) => g.toLowerCase().includes(q))
        );
      });
    }

    const localMatches = catalog.filter((anime) => {
      if (!preferences.matureContent && anime.maturityRating === 'TV-MA') return false;
      if (
        q &&
        !anime.title.toLowerCase().includes(q) &&
        !anime.japaneseTitle.toLowerCase().includes(q) &&
        !anime.studio.toLowerCase().includes(q) &&
        !anime.genres.some((g) => g.toLowerCase().includes(q)) &&
        !anime.synopsis.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (!liveResults) return localMatches;

    const seen = new Set<string>();
    const combined: AnimeSeries[] = [];
    for (const item of [...liveResults, ...localMatches]) {
      if (!preferences.matureContent && item.maturityRating === 'TV-MA') continue;
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
    return combined;
  }, [browseSource, anitoonAnime, akItems, catalog, liveResults, searchText, preferences.matureContent]);

  const hasSearch = searchText.trim().length > 0;

  const resetSearch = () => {
    setSearchText('');
    setLiveResults(null);
    setSearchError(null);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">
            Browse Anime Catalog
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {browseSource === 'anikoto'
              ? 'Recently added anime series and latest episode releases'
              : browseSource === 'anitoon'
              ? 'Curated seasonal and multi-audio anime catalog'
              : isLiveAniList
              ? 'Unified live anime catalog of series, simulcasts, and theatrical films'
              : 'Search anime titles across the catalog'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {(loadingCatalog || searchingLive || akLoading) && (
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A855F7]" />
              <span>
                {akLoading
                  ? 'Loading page...'
                  : searchingLive
                  ? 'Searching catalog...'
                  : 'Loading catalog...'}
              </span>
            </span>
          )}
          {!loadingCatalog && catalogError && browseSource === 'merged' && (
            <button
              type="button"
              onClick={() => void refreshCatalog()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Live Import</span>
            </button>
          )}
          {hasSearch && (
            <button
              type="button"
              onClick={resetSearch}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A855F7] hover:text-[#C084FC] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear search</span>
            </button>
          )}
          <span className="text-xs font-mono text-zinc-400 tabular-nums">
            {browseSource === 'anikoto' && akPagination
              ? `${akPagination.total.toLocaleString()} total · Page ${akPagination.page}/${akPagination.totalPages}`
              : `${filteredShows.length} titles available`}
          </span>
        </div>
      </div>

      {/* Source Tabs + Search */}
      <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[#08070F] border border-white/10 self-start gap-0.5">
            <button
              type="button"
              onClick={() => setBrowseSource('merged')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                browseSource === 'merged'
                  ? 'bg-[#7C3AED] text-white font-bold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              All Catalog
            </button>
            <button
              type="button"
              onClick={() => setBrowseSource('anitoon')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                browseSource === 'anitoon'
                  ? 'bg-[#7C3AED] text-white font-bold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              Featured
            </button>
            <button
              type="button"
              onClick={() => setBrowseSource('anikoto')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                browseSource === 'anikoto'
                  ? 'bg-[#7C3AED] text-white font-bold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Recently Added</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={
              browseSource === 'anikoto'
                ? 'Filter recently added titles by name or genre...'
                : browseSource === 'anitoon'
                ? 'Filter featured catalog by title, studio, or language...'
                : 'Search any anime title, studio, or keyword...'
            }
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#08070F] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#A855F7]"
          />
        </div>
      </div>

      {browseSource === 'merged' && searchError && (
        <p className="text-xs text-amber-400">{searchError}</p>
      )}
      {browseSource === 'anikoto' && akError && (
        <p className="text-xs text-amber-400">{akError}</p>
      )}

      {/* Results Grid */}
      {akLoading && browseSource === 'anikoto' && akItems.length === 0 ? (
        <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-[#A855F7]" />
          <p className="text-sm text-zinc-400">Loading recently added anime...</p>
        </div>
      ) : filteredShows.length === 0 ? (
        <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-12 text-center space-y-3">
          <p className="text-base font-display font-semibold text-white">
            {hasSearch ? `No anime matched "${searchText}"` : 'No titles found on this page'}
          </p>
          <p className="text-sm text-zinc-400">
            {hasSearch
              ? 'Try another title or clear your search to view more results.'
              : 'Try another page or search for a different title.'}
          </p>
          {hasSearch && (
            <button
              type="button"
              onClick={resetSearch}
              className="mt-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold cursor-pointer"
            >
              Clear Search
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
            {filteredShows.map((anime) => (
              <AnimeCard
                key={anime.id}
                anime={anime}
                inWatchlist={Boolean(watchlist[anime.id])}
                subtitleNote={
                  browseSource === 'anikoto'
                    ? `${anime.audioTracks.includes('dub') ? 'Sub / Dub' : 'Subtitled'}`
                    : browseSource === 'anitoon'
                    ? anime.tagline || (anime.audioTracks.includes('dub') ? 'Multi-Audio' : 'Subtitled')
                    : undefined
                }
                onOpenSeries={onOpenSeries}
                onQuickPlay={(a) => a.episodes[0] && onPlayEpisode(a, a.episodes[0])}
                onToggleWatchlist={toggleWatchlist}
              />
            ))}
          </div>

          {browseSource === 'anikoto' && akPagination && akPagination.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={akLoading || akPage <= 1}
                onClick={() => setAkPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111022] hover:bg-white/[0.06] border border-white/15 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>
              <span className="text-xs font-mono text-zinc-300 tabular-nums px-2">
                Page {akPagination.page} of {akPagination.totalPages}
              </span>
              <button
                type="button"
                disabled={akLoading || akPage >= akPagination.totalPages}
                onClick={() =>
                  setAkPage((p) => Math.min(akPagination.totalPages, p + 1))
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111022] hover:bg-white/[0.06] border border-white/15 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {browseSource === 'merged' && !hasSearch && hasMorePages && (
            <div className="flex justify-center pt-4">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadMorePages()}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#111022] hover:bg-white/[0.06] border border-white/15 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" />
                    <span>Loading more anime...</span>
                  </>
                ) : (
                  <span>Load More Anime</span>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
