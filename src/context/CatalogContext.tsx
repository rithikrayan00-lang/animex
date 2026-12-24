import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  fetchAniListBrowsePage,
  fetchAniListByIds,
  fetchAniListHomeBundle,
  fetchAnikotoSeriesById,
  fetchMergedAnimeDetails,
  searchAniListCatalog,
} from '../lib/anilist';
import { useAppState } from './AppStateContext';
import { AnimeSeasonMapping, AnimeSeries, StudioCatalogOverride } from '../types/anime';

interface CatalogContextValue {
  catalog: AnimeSeries[];
  rawCatalog: AnimeSeries[];
  trendingAnime: AnimeSeries[];
  simulcastAnime: AnimeSeries[];
  movieAnime: AnimeSeries[];
  ghibliAnime: AnimeSeries[];
  anikotoRecentAnime: AnimeSeries[];
  anitoonAnime: AnimeSeries[];
  loadingCatalog: boolean;
  loadingMore: boolean;
  hasMorePages: boolean;
  isLiveAniList: boolean;
  catalogError: string | null;
  refreshCatalog: () => Promise<void>;
  loadMorePages: () => Promise<void>;
  findAnimeById: (id: string) => AnimeSeries | undefined;
  ensureIdsLoaded: (animeIds: string[]) => Promise<void>;
  enrichAnimeDetails: (anime: AnimeSeries, forceRefresh?: boolean) => Promise<AnimeSeries>;
  loadSeasonAnime: (season: AnimeSeasonMapping) => Promise<AnimeSeries | null>;
  searchLive: (searchText: string, genres?: string[]) => Promise<AnimeSeries[]>;
  mergeIntoCatalog: (items: AnimeSeries[]) => void;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

function mergeUnique(primary: AnimeSeries[], secondary: AnimeSeries[]): AnimeSeries[] {
  const seen = new Set<string>();
  const out: AnimeSeries[] = [];
  for (const item of primary) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  for (const item of secondary) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

function applyStudioOverride(
  item: AnimeSeries,
  override?: StudioCatalogOverride
): AnimeSeries {
  if (!override) return item;
  const customLinks =
    override.officialStreamUrl && override.officialStreamSite
      ? [
          {
            site: override.officialStreamSite,
            url: override.officialStreamUrl,
            type: 'STREAMING',
          },
          ...(item.externalLinks || []).filter(
            (l) => l.url !== override.officialStreamUrl
          ),
        ]
      : item.externalLinks;

  return {
    ...item,
    posterUrl: override.posterUrl || item.posterUrl,
    bannerUrl: override.bannerUrl || item.bannerUrl,
    tagline: override.studioNote || item.tagline,
    externalLinks: customLinks,
  };
}

export const CatalogProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { studioOverrides } = useAppState();
  const [liveTrending, setLiveTrending] = useState<AnimeSeries[]>([]);
  const [liveSimulcasts, setLiveSimulcasts] = useState<AnimeSeries[]>([]);
  const [liveMovies, setLiveMovies] = useState<AnimeSeries[]>([]);
  const [liveGhibli, setLiveGhibli] = useState<AnimeSeries[]>([]);
  const [liveAnikotoRecent, setLiveAnikotoRecent] = useState<AnimeSeries[]>([]);
  const [liveAnitoon, setLiveAnitoon] = useState<AnimeSeries[]>([]);
  const [extraLoaded, setExtraLoaded] = useState<AnimeSeries[]>([]);
  const [enrichedById, setEnrichedById] = useState<Record<string, AnimeSeries>>({});
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextPage, setNextPage] = useState(2);
  const [hasMorePages, setHasMorePages] = useState(true);
  const [isLiveAniList, setIsLiveAniList] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const requestedIdsRef = useRef<Set<string>>(new Set());
  const enrichedIdsRef = useRef<Set<string>>(new Set());
  const enrichInFlightRef = useRef<Map<string, Promise<AnimeSeries>>>(new Map());

  const refreshCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const bundle = await fetchAniListHomeBundle();
      setLiveTrending(bundle.trending);
      setLiveSimulcasts(bundle.simulcasts);
      setLiveMovies(bundle.movies);
      setLiveGhibli(bundle.ghibli || []);
      setLiveAnikotoRecent(bundle.anikotoRecent || []);
      setLiveAnitoon(bundle.anitoon || []);
      setIsLiveAniList(
        bundle.trending.length > 0 ||
          bundle.simulcasts.length > 0 ||
          (bundle.ghibli?.length ?? 0) > 0 ||
          (bundle.anikotoRecent?.length ?? 0) > 0 ||
          (bundle.anitoon?.length ?? 0) > 0
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach live anime catalog.';
      setCatalogError(msg);
      console.warn('Live catalog fetch error:', err);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  const mergeIntoCatalog = useCallback((items: AnimeSeries[]) => {
    if (items.length === 0) return;
    setExtraLoaded((prev) => mergeUnique(prev, items));
  }, []);

  const loadMorePages = useCallback(async () => {
    if (loadingMore || !hasMorePages) return;
    setLoadingMore(true);
    setCatalogError(null);
    try {
      const res = await fetchAniListBrowsePage(nextPage, 24);
      if (res.items.length > 0) {
        mergeIntoCatalog(res.items);
        setIsLiveAniList(true);
      }
      setHasMorePages(res.hasNextPage);
      setNextPage((p) => p + 1);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Failed to load more titles.');
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMorePages, nextPage, mergeIntoCatalog]);

  const rawCatalog = useMemo(() => {
    const merged = mergeUnique(
      [
        ...liveTrending,
        ...liveSimulcasts,
        ...liveMovies,
        ...liveGhibli,
        ...liveAnikotoRecent,
        ...liveAnitoon,
        ...extraLoaded,
      ],
      []
    );
    return merged.map((item) => enrichedById[item.id] || item);
  }, [
    liveTrending,
    liveSimulcasts,
    liveMovies,
    liveGhibli,
    liveAnikotoRecent,
    liveAnitoon,
    extraLoaded,
    enrichedById,
  ]);

  const catalog = useMemo(() => {
    return rawCatalog
      .filter((item) => !studioOverrides[item.id]?.hidden)
      .map((item) => applyStudioOverride(item, studioOverrides[item.id]));
  }, [rawCatalog, studioOverrides]);

  const catalogMap = useMemo(() => {
    const map = new Map<string, AnimeSeries>();
    for (const item of catalog) {
      map.set(item.id, item);
    }
    return map;
  }, [catalog]);

  const findAnimeById = useCallback(
    (id: string) => {
      const base = enrichedById[id] || catalogMap.get(id);
      if (!base) return undefined;
      return applyStudioOverride(base, studioOverrides[id]);
    },
    [enrichedById, catalogMap, studioOverrides]
  );

  const ensureIdsLoaded = useCallback(
    async (animeIds: string[]) => {
      const missingAlIds: number[] = [];
      const missingAkIds: number[] = [];
      for (const id of animeIds) {
        if (catalogMap.has(id) || requestedIdsRef.current.has(id)) continue;
        const match = /^al-(\d+)$/.exec(id);
        if (match) {
          requestedIdsRef.current.add(id);
          missingAlIds.push(Number(match[1]));
          continue;
        }
        const akMatch = /^ak-(\d+)$/.exec(id);
        if (akMatch) {
          requestedIdsRef.current.add(id);
          missingAkIds.push(Number(akMatch[1]));
        }
      }
      if (missingAlIds.length > 0) {
        try {
          const fetched = await fetchAniListByIds(missingAlIds);
          if (fetched.length > 0) {
            mergeIntoCatalog(fetched);
          }
        } catch {
          // Ignore transient errors
        }
      }
      if (missingAkIds.length > 0) {
        const akResults = await Promise.allSettled(
          missingAkIds.slice(0, 8).map((akId) => fetchAnikotoSeriesById(akId))
        );
        const found = akResults
          .filter(
            (r): r is PromiseFulfilledResult<{ anime: AnimeSeries; episodes: AnimeSeries['episodes'] }> =>
              r.status === 'fulfilled' && Boolean(r.value.anime)
          )
          .map((r) => r.value.anime);
        if (found.length > 0) {
          mergeIntoCatalog(found);
        }
      }
    },
    [catalogMap, mergeIntoCatalog]
  );

  const enrichAnimeDetails = useCallback(
    async (anime: AnimeSeries, forceRefresh = false): Promise<AnimeSeries> => {
      if (!forceRefresh && enrichedById[anime.id]) return enrichedById[anime.id];
      if (anime.sourceType === 'curated') return anime;
      if (!forceRefresh) {
        const active = enrichInFlightRef.current.get(anime.id);
        if (active) return active;
        if (enrichedIdsRef.current.has(anime.id)) return anime;
      }
      enrichedIdsRef.current.add(anime.id);

      const task = (async () => {
        const details = await fetchMergedAnimeDetails(
          anime.id,
          anime.title,
          forceRefresh,
          anime.anikotoId,
          anime.anilistId
        );
        if (!details) {
          enrichedIdsRef.current.delete(anime.id);
          return anime;
        }

      const baseSubtitles = anime.episodes[0]?.subtitles || [];
      let mergedEpisodes = anime.episodes;

      if (details.episodes.length > 0 && anime.format !== 'Movie') {
        mergedEpisodes = details.episodes.map((rich, idx) => {
          const seasonNum = rich.seasonNumber || 1;
          const epNum = rich.episodeNumber || idx + 1;
          const existing = anime.episodes.find(
            (ep) => ep.seasonNumber === seasonNum && ep.episodeNumber === epNum
          );
          const episodeId =
            existing?.id ||
            (seasonNum === 1
              ? `${anime.id}-e${epNum}`
              : `${anime.id}-s${seasonNum}-e${epNum}`);
          return {
            id: episodeId,
            seasonNumber: seasonNum,
            episodeNumber: epNum,
            title: rich.title || existing?.title || `Episode ${epNum}`,
            synopsis:
              rich.synopsis ||
              existing?.synopsis ||
              anime.synopsis.slice(0, 180) + (anime.synopsis.length > 180 ? '...' : ''),
            durationSeconds: rich.durationSeconds || existing?.durationSeconds || 1440,
            introStartSec: existing?.introStartSec ?? 6,
            introEndSec: existing?.introEndSec ?? 18,
            airDate: rich.airDate || existing?.airDate || anime.seasonLabel,
            thumbnailUrl:
              rich.thumbnailUrl ||
              existing?.thumbnailUrl ||
              anime.bannerUrl ||
              anime.posterUrl,
            isFiller: rich.isFiller ?? existing?.isFiller,
            isRecap: rich.isRecap ?? existing?.isRecap,
            officialUrl: rich.officialUrl ?? existing?.officialUrl,
            officialSite: rich.officialSite ?? existing?.officialSite,
            megaplayId: rich.megaplayId ?? existing?.megaplayId,
            embedUrls: rich.embedUrls ?? existing?.embedUrls,
            subtitles: existing?.subtitles || baseSubtitles,
          };
        });
      } else if (details.episodes.length > 0 && anime.episodes[0]) {
        const rich = details.episodes[0];
        mergedEpisodes = [
          {
            ...anime.episodes[0],
            title: rich.title || anime.episodes[0].title,
            synopsis: rich.synopsis || anime.episodes[0].synopsis,
            airDate: rich.airDate || anime.episodes[0].airDate,
            durationSeconds: rich.durationSeconds || anime.episodes[0].durationSeconds,
            thumbnailUrl: rich.thumbnailUrl || anime.episodes[0].thumbnailUrl,
            isFiller: rich.isFiller ?? anime.episodes[0].isFiller,
            isRecap: rich.isRecap ?? anime.episodes[0].isRecap,
            officialUrl: rich.officialUrl ?? anime.episodes[0].officialUrl,
            officialSite: rich.officialSite ?? anime.episodes[0].officialSite,
            megaplayId: rich.megaplayId ?? anime.episodes[0].megaplayId,
            embedUrls: rich.embedUrls ?? anime.episodes[0].embedUrls,
          },
        ];
      }

      const existingLinks = anime.externalLinks || [];
      const newLinks = details.extraLinks.filter(
        (nl) => !existingLinks.some((el) => el.site === nl.site && el.url === nl.url)
      );

      const mergedSources = Array.from(
        new Set([...(anime.mergedSources || []), ...details.sources])
      );

      const resolvedBannerUrl =
        anime.bannerUrl && anime.bannerUrl !== anime.posterUrl
          ? anime.bannerUrl
          : details.bannerUrl || anime.bannerUrl || anime.posterUrl;
      const resolvedPosterUrl = anime.posterUrl || details.posterUrl || '';

      const updated: AnimeSeries = {
        ...anime,
        posterUrl: resolvedPosterUrl,
        bannerUrl: resolvedBannerUrl,
        anilistId: anime.anilistId || details.anilistId,
        malId: anime.malId || details.malId,
        imdbId: anime.imdbId || details.imdbId,
        anikotoId: anime.anikotoId || details.anikotoId,
        trailer: anime.trailer || details.trailer,
        mergedSources,
        externalLinks: [...existingLinks, ...newLinks],
        episodes: mergedEpisodes,
        seasons: Math.max(
          anime.seasons,
          details.seasonMappings?.filter((s) => s.format === 'TV' || s.format === 'TV_SHORT' || s.format === 'ONA').length || 0,
          ...mergedEpisodes.map((e) => e.seasonNumber)
        ),
        seasonMappings: details.seasonMappings?.length
          ? details.seasonMappings
          : anime.seasonMappings,
      };

        setEnrichedById((prev) => ({ ...prev, [anime.id]: updated }));
        return updated;
      })();

      enrichInFlightRef.current.set(anime.id, task);
      try {
        return await task;
      } finally {
        enrichInFlightRef.current.delete(anime.id);
      }
    },
    [enrichedById]
  );

  const loadSeasonAnime = useCallback(
    async (season: AnimeSeasonMapping): Promise<AnimeSeries | null> => {
      const existing = findAnimeById(season.id) || catalog.find((a) => a.anilistId === season.anilistId);
      if (existing) return existing;
      try {
        const fetched = await fetchAniListByIds([season.anilistId]);
        if (fetched.length > 0) {
          mergeIntoCatalog(fetched);
          return fetched[0];
        }
      } catch {
        // Ignore transient network errors
      }
      return null;
    },
    [findAnimeById, catalog, mergeIntoCatalog]
  );

  const searchLive = useCallback(
    async (searchText: string, genres: string[] = []): Promise<AnimeSeries[]> => {
      const results = await searchAniListCatalog(searchText, genres, 24);
      if (results.length > 0) {
        mergeIntoCatalog(results);
        setIsLiveAniList(true);
      }
      return results;
    },
    [mergeIntoCatalog]
  );

  const trendingAnime = useMemo(() => {
    const baseTrending = liveTrending
      .filter((item) => !studioOverrides[item.id]?.hidden)
      .map((item) => applyStudioOverride(enrichedById[item.id] || item, studioOverrides[item.id]));

    const featuredFromAll = rawCatalog
      .filter(
        (item) =>
          studioOverrides[item.id]?.featured && !studioOverrides[item.id]?.hidden
      )
      .map((item) => applyStudioOverride(item, studioOverrides[item.id]));

    return mergeUnique(featuredFromAll, baseTrending);
  }, [liveTrending, rawCatalog, enrichedById, studioOverrides]);

  const simulcastAnime = useMemo(
    () =>
      liveSimulcasts
        .filter((item) => !studioOverrides[item.id]?.hidden)
        .map((item) =>
          applyStudioOverride(enrichedById[item.id] || item, studioOverrides[item.id])
        ),
    [liveSimulcasts, enrichedById, studioOverrides]
  );

  const movieAnime = useMemo(
    () =>
      liveMovies
        .filter((item) => !studioOverrides[item.id]?.hidden)
        .map((item) =>
          applyStudioOverride(enrichedById[item.id] || item, studioOverrides[item.id])
        ),
    [liveMovies, enrichedById, studioOverrides]
  );

  const ghibliAnime = useMemo(
    () =>
      liveGhibli
        .filter((item) => !studioOverrides[item.id]?.hidden)
        .map((item) =>
          applyStudioOverride(enrichedById[item.id] || item, studioOverrides[item.id])
        ),
    [liveGhibli, enrichedById, studioOverrides]
  );

  const anikotoRecentAnime = useMemo(
    () =>
      liveAnikotoRecent
        .filter((item) => !studioOverrides[item.id]?.hidden)
        .map((item) =>
          applyStudioOverride(enrichedById[item.id] || item, studioOverrides[item.id])
        ),
    [liveAnikotoRecent, enrichedById, studioOverrides]
  );

  const anitoonAnime = useMemo(
    () =>
      liveAnitoon
        .filter((item) => !studioOverrides[item.id]?.hidden)
        .map((item) =>
          applyStudioOverride(enrichedById[item.id] || item, studioOverrides[item.id])
        ),
    [liveAnitoon, enrichedById, studioOverrides]
  );

  const value = useMemo<CatalogContextValue>(
    () => ({
      catalog,
      rawCatalog,
      trendingAnime,
      simulcastAnime,
      movieAnime,
      ghibliAnime,
      anikotoRecentAnime,
      anitoonAnime,
      loadingCatalog,
      loadingMore,
      hasMorePages,
      isLiveAniList,
      catalogError,
      refreshCatalog,
      loadMorePages,
      findAnimeById,
      ensureIdsLoaded,
      enrichAnimeDetails,
      loadSeasonAnime,
      searchLive,
      mergeIntoCatalog,
    }),
    [
      catalog,
      rawCatalog,
      trendingAnime,
      simulcastAnime,
      movieAnime,
      ghibliAnime,
      anikotoRecentAnime,
      anitoonAnime,
      loadingCatalog,
      loadingMore,
      hasMorePages,
      isLiveAniList,
      catalogError,
      refreshCatalog,
      loadMorePages,
      findAnimeById,
      ensureIdsLoaded,
      enrichAnimeDetails,
      loadSeasonAnime,
      searchLive,
      mergeIntoCatalog,
    ]
  );

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  );
};

export function useCatalog() {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog must be used within CatalogProvider');
  return ctx;
}
