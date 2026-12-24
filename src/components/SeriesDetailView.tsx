import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ExternalLink,
  Film,
  FolderPlus,
  Heart,
  LayoutGrid,
  List,
  Loader2,
  Play,
  Quote,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { useCatalog } from '../context/CatalogContext';
import { fetchAnimeQuote } from '../lib/anilist';
import { AnimeQuote, AnimeRating, AnimeSeasonMapping, AnimeSeries, Episode } from '../types/anime';
import { AnimeCard } from './AnimeCard';
import { formatClock } from './AnimePlayer';
import { TrailerPreviewPlayer } from './TrailerPreviewPlayer';

interface SeriesDetailViewProps {
  anime: AnimeSeries;
  onBack: () => void;
  onOpenSeries: (anime: AnimeSeries) => void;
  onPlayEpisode: (anime: AnimeSeries, episode: Episode, startSec?: number) => void;
}

export const SeriesDetailView: React.FC<SeriesDetailViewProps> = ({
  anime: initialAnime,
  onBack,
  onOpenSeries,
  onPlayEpisode,
}) => {
  const {
    user,
    isAdmin,
    watchlist,
    toggleWatchlist,
    toggleFavorite,
    customLists,
    toggleAnimeInCustomList,
    createCustomList,
    progressMap,
    saveEpisodeProgress,
    subscribeAnimeRatings,
    submitAnimeRating,
  } = useAppState();
  const { catalog, findAnimeById, enrichAnimeDetails, loadSeasonAnime } = useCatalog();

  const anime = findAnimeById(initialAnime.id) || initialAnime;

  const [selectedSeason, setSelectedSeason] = useState(1);
  const [episodePage, setEpisodePage] = useState(0);
  const [episodeViewMode, setEpisodeViewMode] = useState<'list' | 'grid'>('list');
  const [showListMenu, setShowListMenu] = useState(false);
  const [quickListName, setQuickListName] = useState('');
  const [showTrailerModal, setShowTrailerModal] = useState(false);
  const [enrichingEpisodes, setEnrichingEpisodes] = useState(false);
  const [switchingSeasonId, setSwitchingSeasonId] = useState<string | null>(null);

  const handleOpenMappedSeason = async (season: AnimeSeasonMapping) => {
    if (season.isCurrent || switchingSeasonId) return;
    setSwitchingSeasonId(season.id);
    try {
      const target = await loadSeasonAnime(season);
      if (target) {
        onOpenSeries(target);
      }
    } finally {
      setSwitchingSeasonId(null);
    }
  };

  // Community ratings & user review state
  const [ratings, setRatings] = useState<AnimeRating[]>([]);
  const [userScore, setUserScore] = useState(5);
  const [userReview, setUserReview] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSavedMsg, setReviewSavedMsg] = useState(false);
  const [seriesQuote, setSeriesQuote] = useState<AnimeQuote | null>(null);

  useEffect(() => {
    setSelectedSeason(1);
    setEpisodePage(0);
    setShowTrailerModal(false);
    setSeriesQuote(null);
    let cancelled = false;
    void fetchAnimeQuote(initialAnime.title).then((q) => {
      if (!cancelled && q?.matchedQuery) {
        setSeriesQuote(q);
      }
    });
    if (initialAnime.sourceType && initialAnime.sourceType !== 'curated') {
      setEnrichingEpisodes(true);
      void enrichAnimeDetails(initialAnime).finally(() =>
        setEnrichingEpisodes(false)
      );
    }
    const unsub = subscribeAnimeRatings(initialAnime.id, (items) => {
      setRatings(items);
      const mine = items.find((r) => r.userId === (user?.uid || 'guest'));
      if (mine) {
        setUserScore(mine.score);
        setUserReview(mine.review);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [initialAnime, enrichAnimeDetails, subscribeAnimeRatings, user?.uid]);

  const seasonNumbers = useMemo(() => {
    const set = new Set<number>(anime.episodes.map((e) => e.seasonNumber));
    return Array.from(set).sort((a, b) => a - b);
  }, [anime.episodes]);

  const activeSeason = seasonNumbers.includes(selectedSeason)
    ? selectedSeason
    : seasonNumbers[0] ?? 1;

  const seasonEpisodes = useMemo(
    () => anime.episodes.filter((e) => e.seasonNumber === activeSeason),
    [anime.episodes, activeSeason]
  );

  const EP_PAGE_SIZE = 100;
  const totalEpPages = Math.max(1, Math.ceil(seasonEpisodes.length / EP_PAGE_SIZE));
  const safeEpPage = Math.min(episodePage, totalEpPages - 1);
  const visibleEpisodes = useMemo(() => {
    if (seasonEpisodes.length <= EP_PAGE_SIZE) return seasonEpisodes;
    const start = safeEpPage * EP_PAGE_SIZE;
    return seasonEpisodes.slice(start, start + EP_PAGE_SIZE);
  }, [seasonEpisodes, safeEpPage]);

  const hasFillerEpisodes = useMemo(
    () => visibleEpisodes.some((ep) => ep.isFiller),
    [visibleEpisodes]
  );

  const referenceLinks = useMemo(() => {
    const out: { site: 'IMDb' | 'AniList'; url: string }[] = [];
    const seen = new Set<string>();
    const addLink = (site: 'IMDb' | 'AniList', rawUrl?: string | null) => {
      if (!rawUrl || seen.has(site)) return;
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'https:') return;
        seen.add(site);
        out.push({ site, url: parsed.toString() });
      } catch {
        // Ignore invalid URLs
      }
    };

    const existingImdb = anime.externalLinks?.find((l) => l.site === 'IMDb')?.url;
    const existingAniList = anime.externalLinks?.find((l) => l.site === 'AniList')?.url;

    addLink(
      'IMDb',
      anime.imdbId && /^tt\d{5,12}$/.test(anime.imdbId)
        ? `https://www.imdb.com/title/${anime.imdbId}`
        : existingImdb
    );
    addLink(
      'AniList',
      anime.anilistId && anime.anilistId > 0
        ? `https://anilist.co/anime/${anime.anilistId}`
        : existingAniList
    );

    return out;
  }, [anime.imdbId, anime.anilistId, anime.externalLinks]);

  const handleSyncEpisodes = () => {
    if (!isAdmin || enrichingEpisodes || anime.sourceType === 'curated') return;
    setEnrichingEpisodes(true);
    void enrichAnimeDetails(anime, true).finally(() =>
      setEnrichingEpisodes(false)
    );
  };

  const relatedShows = useMemo(
    () =>
      catalog
        .filter(
          (other) =>
            other.id !== anime.id &&
            other.genres.some((g) => anime.genres.includes(g))
        )
        .slice(0, 4),
    [catalog, anime]
  );

  const inWatchlist = Boolean(watchlist[anime.id]);
  const isFavorite = Boolean(watchlist[anime.id]?.isFavorite);
  const hasYouTubeTrailer = Boolean(anime.trailer?.site === 'youtube' && anime.trailer?.id);

  // Resume episode detection
  const resumeTarget = useMemo(() => {
    const progs = anime.episodes
      .map((ep) => ({ ep, prog: progressMap[ep.id] }))
      .filter((x) => x.prog && x.prog.progressSeconds > 0);
    if (progs.length === 0) return { ep: anime.episodes[0], startSec: 0 };
    progs.sort((a, b) => (b.prog?.updatedAtMs || 0) - (a.prog?.updatedAtMs || 0));
    const latest = progs[0];
    return {
      ep: latest.ep,
      startSec: latest.prog?.completed ? 0 : latest.prog?.progressSeconds || 0,
    };
  }, [anime.episodes, progressMap]);

  const averageDisplay = useMemo(() => {
    if (ratings.length === 0) return anime.rating.toFixed(1);
    const totalSum =
      anime.rating * anime.ratingCount +
      ratings.reduce((acc, r) => acc + r.score, 0);
    return (totalSum / (anime.ratingCount + ratings.length)).toFixed(1);
  }, [anime.rating, anime.ratingCount, ratings]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReview(true);
    try {
      await submitAnimeRating(anime.id, userScore, userReview);
      setReviewSavedMsg(true);
      setTimeout(() => setReviewSavedMsg(false), 2500);
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="pb-16">
      {/* Series Hero Banner */}
      <section className="relative w-full min-h-[440px] bg-[#08070F] overflow-hidden border-b border-white/[0.08]">
        {(anime.bannerUrl || anime.posterUrl) && (
          <img
            src={anime.bannerUrl || anime.posterUrl}
            alt={anime.title}
            referrerPolicy="no-referrer"
            onError={(e) => {
              const fallback = anime.posterUrl;
              if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                e.currentTarget.src = fallback;
              } else {
                e.currentTarget.style.display = 'none';
              }
            }}
            className="absolute inset-0 w-full h-full object-cover object-[center_22%] opacity-45"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#08070F] via-[#08070F]/75 to-[#08070F]/60" />

        <div className="relative max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-12">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-300 hover:text-white mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Series Overview & Actions */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-start gap-5">
                <div className="hidden sm:block w-28 md:w-36 aspect-[3/4] rounded-xl overflow-hidden bg-[#111022] border border-white/15 shadow-2xl shrink-0">
                  {(anime.posterUrl || anime.bannerUrl) && (
                    <img
                      src={anime.posterUrl || anime.bannerUrl}
                      alt={anime.title}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const fallback = anime.bannerUrl;
                        if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                          e.currentTarget.src = fallback;
                        } else {
                          e.currentTarget.style.display = 'none';
                        }
                      }}
                      className="w-full h-full object-cover object-top"
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-300">
                    <span className="text-[#A855F7] font-semibold">{anime.format}</span>
                    <span aria-hidden="true">·</span>
                    <span>{anime.demographic}</span>
                    <span aria-hidden="true">·</span>
                    <span>{anime.seasonLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{anime.studio}</span>
                    <span aria-hidden="true">·</span>
                    <span>{anime.maturityRating}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {averageDisplay} ({(anime.ratingCount + ratings.length).toLocaleString()} ratings)
                    </span>
                  </div>

                  <div>
                    <h1 className="text-2xl sm:text-4xl font-display font-extrabold text-white text-balance">
                      {anime.title}
                    </h1>
                    <p className="text-sm text-zinc-400 mt-1">{anime.japaneseTitle}</p>
                  </div>
                </div>
              </div>

              <p className="text-sm sm:text-base text-zinc-200 leading-relaxed max-w-3xl">
                {anime.synopsis}
              </p>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-zinc-400">
                <span>
                  <strong className="text-zinc-200 font-medium">Genres:</strong>{' '}
                  {anime.genres.join(', ')}
                </span>
                <span>
                  <strong className="text-zinc-200 font-medium">Director:</strong>{' '}
                  {anime.director}
                </span>
                <span>
                  <strong className="text-zinc-200 font-medium">Audio:</strong>{' '}
                  {anime.audioTracks.includes('dub') ? 'Japanese, English Dub' : 'Japanese'}
                </span>
                {anime.imdbId && (
                  <span>
                    <strong className="text-zinc-200 font-medium">IMDb:</strong>{' '}
                    <span className="font-mono text-zinc-300">{anime.imdbId}</span>
                  </span>
                )}
                {anime.nextAiringEpisode && (
                  <span className="text-[#A855F7] font-medium">
                    Next Ep {anime.nextAiringEpisode.episode} · {anime.simulcastDay} {anime.simulcastTimeJst}
                  </span>
                )}
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex flex-wrap items-center gap-3 relative">
                {resumeTarget.ep && (
                  <button
                    type="button"
                    onClick={() =>
                      onPlayEpisode(anime, resumeTarget.ep, resumeTarget.startSec)
                    }
                    className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {resumeTarget.startSec > 0
                        ? seasonNumbers.length > 1
                          ? `Resume S${resumeTarget.ep.seasonNumber} E${resumeTarget.ep.episodeNumber}`
                          : `Resume Ep ${resumeTarget.ep.episodeNumber}`
                        : seasonNumbers.length > 1
                        ? 'Start Watching S1 E1'
                        : 'Start Watching Ep 1'}
                    </span>
                  </button>
                )}

                {hasYouTubeTrailer && (
                  <button
                    type="button"
                    onClick={() => setShowTrailerModal(true)}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Film className="w-4 h-4 text-[#A855F7]" />
                    <span>Official Trailer</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => toggleWatchlist(anime.id)}
                  className={`inline-flex items-center gap-2 px-4 py-3 rounded-lg border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inWatchlist
                      ? 'bg-[#7C3AED]/15 border-[#A855F7]/60 text-[#A855F7]'
                      : 'bg-[#111022] border-white/15 text-white hover:border-white/35'
                  }`}
                >
                  {inWatchlist ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                  <span>{inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleFavorite(anime.id)}
                  aria-label="Toggle favorite"
                  className={`p-3 rounded-lg border transition-colors cursor-pointer ${
                    isFavorite
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                      : 'bg-[#111022] border-white/15 text-zinc-300 hover:text-white'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowListMenu((s) => !s)}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-[#111022] border border-white/15 hover:border-white/35 text-sm font-medium text-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderPlus className="w-4 h-4" />
                    <span>Add to Collection</span>
                  </button>

                  {showListMenu && (
                    <div className="absolute left-0 top-14 z-30 w-64 bg-[#111022] border border-white/15 rounded-xl p-3 space-y-2 shadow-2xl">
                      <p className="text-xs font-medium text-zinc-400">Your Collections</p>
                      {customLists.map((list) => {
                        const included = list.animeIds.includes(anime.id);
                        return (
                          <button
                            key={list.id}
                            type="button"
                            onClick={() => toggleAnimeInCustomList(list.id, anime.id)}
                            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/5 cursor-pointer"
                          >
                            <span className="truncate">{list.name}</span>
                            {included && <Check className="w-3.5 h-3.5 text-[#A855F7]" />}
                          </button>
                        );
                      })}
                      <div className="pt-2 border-t border-white/10 flex gap-1.5">
                        <input
                          type="text"
                          value={quickListName}
                          onChange={(e) => setQuickListName(e.target.value)}
                          placeholder="New collection..."
                          className="flex-1 px-2.5 py-1.5 rounded bg-[#08070F] border border-white/10 text-xs text-white focus:outline-none focus:border-[#A855F7]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!quickListName.trim()) return;
                            await createCustomList(quickListName, '', anime.id);
                            setQuickListName('');
                          }}
                          className="px-2.5 py-1.5 rounded bg-[#7C3AED] text-white text-xs font-bold cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {referenceLinks.length > 0 && (
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  {referenceLinks.map((link) => (
                    <a
                      key={link.site}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111022] border border-white/10 hover:border-[#A855F7]/60 text-xs font-medium text-zinc-200 hover:text-white transition-colors"
                    >
                      <span>{link.site}</span>
                      <ExternalLink className="w-3 h-3 text-zinc-400" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Auto-Playing 30-Second Trailer Preview Player */}
            <div className="lg:col-span-5">
              <TrailerPreviewPlayer
                anime={anime}
                onOpenFullTrailer={
                  hasYouTubeTrailer ? () => setShowTrailerModal(true) : undefined
                }
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 pt-10 space-y-10">
        {/* Mapped Franchise Seasons */}
        {anime.seasonMappings && anime.seasonMappings.length > 0 && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base sm:text-lg font-display font-bold text-white">
                {anime.seasonMappings.length > 1 ? 'Seasons & Watch Order' : 'Season Mapping'}
              </h2>
              <span className="text-xs font-mono text-zinc-400 tabular-nums">
                {anime.seasonMappings.length}{' '}
                {anime.seasonMappings.length === 1 ? 'entry mapped' : 'entries mapped'}
              </span>
            </div>

            <div className="flex overflow-x-auto overscroll-x-contain gap-3 pb-1 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible shelf-scroll">
              {anime.seasonMappings.map((s) => {
                const isLoading = switchingSeasonId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={s.isCurrent || Boolean(switchingSeasonId)}
                    onClick={() => void handleOpenMappedSeason(s)}
                    className={`w-[72vw] max-w-[280px] shrink-0 sm:w-auto sm:max-w-none flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                      s.isCurrent
                        ? 'bg-[#7C3AED]/12 border-[#A855F7]/70 cursor-default'
                        : 'bg-[#111022] border-white/[0.08] hover:border-[#A855F7]/60 hover:bg-white/[0.03] cursor-pointer disabled:opacity-60'
                    }`}
                  >
                    <div className="relative w-12 h-16 rounded-lg overflow-hidden bg-[#08070F] border border-white/10 shrink-0">
                      {(s.posterUrl || s.bannerUrl) && (
                        <img
                          src={s.posterUrl || s.bannerUrl}
                          alt={s.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      )}
                      {isLoading && (
                        <div className="absolute inset-0 bg-black/65 flex items-center justify-center">
                          <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span
                          className={`font-bold ${
                            s.isCurrent ? 'text-[#A855F7]' : 'text-zinc-200'
                          }`}
                        >
                          {s.label}
                        </span>
                        {s.year && (
                          <>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span className="font-mono text-zinc-400 tabular-nums">{s.year}</span>
                          </>
                        )}
                        {s.episodes ? (
                          <>
                            <span className="text-zinc-600" aria-hidden="true">·</span>
                            <span className="font-mono text-zinc-400 tabular-nums">{s.episodes} ep</span>
                          </>
                        ) : null}
                      </div>
                      <p className="text-xs font-medium text-white truncate">{s.title}</p>
                      <p className="text-[10px] font-mono text-zinc-500 truncate">
                        {s.isCurrent ? 'Current Season' : s.format || 'Related Entry'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Episodes Section */}
        <section className="bg-[#111022] border border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-base sm:text-lg font-display font-bold text-white">
                Episodes
              </h2>
              {isAdmin && anime.sourceType && anime.sourceType !== 'curated' && (
                <button
                  type="button"
                  disabled={enrichingEpisodes}
                  onClick={handleSyncEpisodes}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#08070F] border border-white/10 hover:border-[#A855F7]/60 text-xs text-zinc-300 hover:text-white disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${enrichingEpisodes ? 'animate-spin text-[#A855F7]' : ''}`} />
                  <span>{enrichingEpisodes ? 'Syncing...' : 'Sync Episodes'}</span>
                </button>
              )}
              {hasFillerEpisodes && (
                <span className="text-xs text-amber-300/90">
                  Amber = Filler episode
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {seasonNumbers.length > 1 && (
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#08070F] border border-white/[0.08] rounded-lg">
                  {seasonNumbers.map((sNum) => (
                    <button
                      key={sNum}
                      type="button"
                      onClick={() => {
                        setSelectedSeason(sNum);
                        setEpisodePage(0);
                      }}
                      className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                        activeSeason === sNum
                          ? 'bg-[#7C3AED] text-white font-bold'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      Season {sNum}
                    </button>
                  ))}
                </div>
              )}
              {totalEpPages > 1 && (
                <select
                  aria-label="Episode range"
                  value={safeEpPage}
                  onChange={(e) => setEpisodePage(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-lg bg-[#08070F] border border-white/10 text-xs font-medium text-white focus:outline-none focus:border-[#A855F7] cursor-pointer"
                >
                  {Array.from({ length: totalEpPages }, (_, pageIdx) => {
                    const startEp = seasonEpisodes[pageIdx * EP_PAGE_SIZE]?.episodeNumber ?? pageIdx * EP_PAGE_SIZE + 1;
                    const endEp =
                      seasonEpisodes[
                        Math.min(seasonEpisodes.length - 1, (pageIdx + 1) * EP_PAGE_SIZE - 1)
                      ]?.episodeNumber ?? (pageIdx + 1) * EP_PAGE_SIZE;
                    return (
                      <option key={pageIdx} value={pageIdx}>
                        Ep {startEp}–{endEp}
                      </option>
                    );
                  })}
                </select>
              )}
              <div className="flex items-center p-0.5 bg-[#08070F] border border-white/[0.08] rounded-lg">
                <button
                  type="button"
                  aria-label="Episode list view"
                  onClick={() => setEpisodeViewMode('list')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    episodeViewMode === 'list'
                      ? 'bg-[#7C3AED] text-white font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">List</span>
                </button>
                <button
                  type="button"
                  aria-label="Episode number grid view"
                  onClick={() => setEpisodeViewMode('grid')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    episodeViewMode === 'grid'
                      ? 'bg-[#7C3AED] text-white font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Grid</span>
                </button>
              </div>
              <span className="text-xs font-mono text-zinc-400 tabular-nums whitespace-nowrap">
                {seasonNumbers.length > 1
                  ? `${seasonEpisodes.length} eps (S${activeSeason}) · ${anime.episodes.length} total`
                  : `${seasonEpisodes.length} eps`}
              </span>
            </div>
          </div>

          {episodeViewMode === 'grid' ? (
            <div>
              <div className="p-4 sm:p-5 grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12 gap-2 max-h-[600px] overflow-y-auto">
                {visibleEpisodes.map((ep) => {
                  const prog = progressMap[ep.id];
                  const isInProgress = Boolean(prog && !prog.completed && prog.progressSeconds > 0);
                  const isWatched = Boolean(prog?.completed);
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      title={`${seasonNumbers.length > 1 ? `S${ep.seasonNumber} E${ep.episodeNumber}` : `Ep ${ep.episodeNumber}`}: ${ep.title}${ep.isFiller ? ' (Filler)' : ''}`}
                      onClick={() =>
                        onPlayEpisode(anime, ep, prog && !prog.completed ? prog.progressSeconds : 0)
                      }
                      className={`min-h-[42px] px-2 py-2 rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors cursor-pointer flex items-center justify-center relative ${
                        isInProgress
                          ? 'bg-[#7C3AED] border-[#A855F7] text-white font-bold'
                          : ep.isFiller
                          ? 'bg-amber-500/12 border-amber-500/35 text-amber-200 hover:border-amber-400'
                          : isWatched
                          ? 'bg-[#08070F]/60 border-white/[0.06] text-zinc-500 hover:text-zinc-200 hover:border-white/25'
                          : 'bg-[#08070F] border-white/10 text-zinc-200 hover:border-[#A855F7] hover:text-white'
                      }`}
                    >
                      <span>{ep.episodeNumber}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
          <div className="divide-y divide-white/[0.06] max-h-[600px] overflow-y-auto">
            {visibleEpisodes.map((ep) => {
              const prog = progressMap[ep.id];
              const pct = prog
                ? Math.min(
                    100,
                    Math.round((prog.progressSeconds / Math.max(1, prog.durationSeconds)) * 100)
                  )
                : 0;
              return (
                <div
                  key={ep.id}
                  className="group p-3 sm:px-5 sm:py-3.5 flex items-start gap-3.5 sm:gap-4 hover:bg-white/[0.03] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onPlayEpisode(anime, ep, prog && !prog.completed ? prog.progressSeconds : 0)
                    }
                    className="relative w-28 sm:w-40 aspect-video rounded-lg overflow-hidden bg-[#08070F] border border-white/10 shrink-0 cursor-pointer mt-0.5"
                  >
                    <img
                      src={ep.thumbnailUrl || anime.bannerUrl || anime.posterUrl}
                      alt={ep.title}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const fallback =
                          e.currentTarget.getAttribute('src') !== anime.bannerUrl && anime.bannerUrl
                            ? anime.bannerUrl
                            : anime.posterUrl;
                        if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                          e.currentTarget.src = fallback;
                        } else {
                          e.currentTarget.style.display = 'none';
                        }
                      }}
                      className="w-full h-full object-cover object-[center_20%] group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <Play className="w-4 h-4 text-[#A855F7] fill-current" />
                    </div>
                    {pct > 0 && (
                      <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
                        <div style={{ width: `${pct}%` }} className="h-full bg-[#7C3AED]" />
                      </div>
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono tabular-nums">
                      <span className={prog && !prog.completed && prog.progressSeconds > 0 ? 'text-[#A855F7] font-semibold' : ''}>
                        {seasonNumbers.length > 1
                          ? `S${ep.seasonNumber} E${ep.episodeNumber}`
                          : `Ep ${ep.episodeNumber}`}{' '}
                        · {formatClock(ep.durationSeconds)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{prog?.completed ? 'Watched' : ep.airDate}</span>
                      {ep.isFiller && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300 font-sans font-medium shrink-0">Filler</span>
                        </>
                      )}
                      {ep.isRecap && !ep.isFiller && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-zinc-400 font-sans shrink-0">Recap</span>
                        </>
                      )}
                      {(ep.megaplayId ||
                        ep.embedUrls?.sub ||
                        ep.embedUrls?.dub ||
                        anime.anilistId ||
                        anime.malId) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#A855F7] font-sans font-medium shrink-0">
                            Stream
                            {ep.embedUrls?.sub || ep.embedUrls?.dub
                              ? ep.embedUrls?.sub && ep.embedUrls?.dub
                                ? ' Sub/Dub'
                                : ep.embedUrls?.dub
                                ? ' Dub'
                                : ' Sub'
                              : ''}
                          </span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onPlayEpisode(anime, ep, prog && !prog.completed ? prog.progressSeconds : 0)
                      }
                      className="mt-0.5 text-sm font-display font-semibold text-white group-hover:text-[#A855F7] truncate block w-full text-left cursor-pointer"
                    >
                      {ep.title}
                    </button>
                    {ep.synopsis && (
                      <p className="mt-0.5 text-xs text-zinc-400 line-clamp-1 hidden sm:block">
                        {ep.synopsis}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-center">
                    <button
                      type="button"
                      onClick={() =>
                        onPlayEpisode(
                          anime,
                          ep,
                          prog && !prog.completed ? prog.progressSeconds : 0
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#7C3AED]/15 hover:bg-[#7C3AED] text-[#A855F7] hover:text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>
                        {prog && !prog.completed && prog.progressSeconds > 0 ? 'Resume' : 'Watch'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        saveEpisodeProgress({
                          animeId: anime.id,
                          episodeId: ep.id,
                          seasonNumber: ep.seasonNumber,
                          episodeNumber: ep.episodeNumber,
                          progressSeconds: prog?.completed ? 0 : ep.durationSeconds,
                          durationSeconds: ep.durationSeconds,
                          completed: !prog?.completed,
                        })
                      }
                      title={prog?.completed ? 'Mark Unwatched' : 'Mark Watched'}
                      className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-white/10 hover:border-white/25 text-xs text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className={`w-3.5 h-3.5 ${prog?.completed ? 'text-[#A855F7]' : ''}`} />
                      <span>{prog?.completed ? 'Watched' : 'Mark'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </section>

        {/* Cast & Community Reviews Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Voice Cast & Quote */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-5 space-y-4">
              <h3 className="text-lg font-display font-bold text-white">Voice Cast</h3>
              <div className="divide-y divide-white/[0.06]">
                {anime.cast.map((c) => (
                  <div key={c.character} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-white">{c.character}</p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      JP: {c.voiceActorJa}
                      {c.voiceActorEn ? ` · EN: ${c.voiceActorEn}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {seriesQuote && (
              <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#A855F7]">
                  <Quote className="w-3.5 h-3.5" />
                  <span>Memorable Line</span>
                </div>
                <p className="text-sm text-zinc-200 italic leading-relaxed">
                  &ldquo;{seriesQuote.content}&rdquo;
                </p>
                <p className="text-xs text-zinc-400">
                  — {seriesQuote.character}
                </p>
              </div>
            )}
          </div>

          {/* Community Rating & Review */}
          <div className="lg:col-span-8 bg-[#111022] border border-white/[0.08] rounded-xl p-5 space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold text-white">
                Community Ratings & Reviews
              </h3>
              <span className="text-sm font-mono text-[#A855F7] font-semibold tabular-nums">
                {averageDisplay} / 5.0
              </span>
            </div>

            <form onSubmit={handleSubmitReview} className="space-y-3 pb-5 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-zinc-300">Your Rating:</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`Rate ${star} stars`}
                      onClick={() => setUserScore(star)}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          star <= userScore
                            ? 'text-[#A855F7] fill-[#8B5CF6]'
                            : 'text-zinc-600'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                maxLength={500}
                rows={2}
                value={userReview}
                onChange={(e) => setUserReview(e.target.value)}
                placeholder="Write a quick review for other anime fans (optional)..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08070F] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#A855F7]"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-400">
                  {reviewSavedMsg ? 'Rating saved.' : 'Synced to community ratings when signed in.'}
                </span>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {submittingReview ? 'Saving...' : 'Post Rating'}
                </button>
              </div>
            </form>

            {ratings.length === 0 ? (
              <p className="text-sm text-zinc-400">
                No written reviews yet for this series. Be the first to share your thoughts.
              </p>
            ) : (
              <div className="space-y-4">
                {ratings.slice(0, 5).map((r) => (
                  <div key={r.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">{r.userName}</span>
                      <span className="font-mono text-[#A855F7] tabular-nums">
                        {r.score} / 5
                      </span>
                    </div>
                    {r.review && (
                      <p className="text-sm text-zinc-300 leading-relaxed">{r.review}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Related Series */}
        {relatedShows.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-display font-bold text-white">More Like This</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
              {relatedShows.map((rel) => (
                <AnimeCard
                  key={rel.id}
                  anime={rel}
                  inWatchlist={Boolean(watchlist[rel.id])}
                  onOpenSeries={onOpenSeries}
                  onQuickPlay={(a) => a.episodes[0] && onPlayEpisode(a, a.episodes[0])}
                  onToggleWatchlist={toggleWatchlist}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Official YouTube Trailer Modal */}
      {showTrailerModal && hasYouTubeTrailer && anime.trailer && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowTrailerModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`${anime.title} official trailer`}
        >
          <div
            className="w-full max-w-4xl bg-[#111022] border border-white/15 rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <span className="text-sm font-display font-bold text-white">
                {anime.title} — Official Trailer
              </span>
              <button
                type="button"
                onClick={() => setShowTrailerModal(false)}
                aria-label="Close trailer"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="aspect-video bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${anime.trailer.id}?autoplay=1&rel=0`}
                title={`${anime.title} Official Trailer`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
