import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Film,
  ImagePlus,
  Loader2,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useCatalog } from '../context/CatalogContext';
import { fetchAniListByIds, traceAnimeScene } from '../lib/anilist';
import { AnimeSeries, Episode, TraceMoeMatch } from '../types/anime';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectSeries: (anime: AnimeSeries) => void;
  onPlayEpisode: (anime: AnimeSeries, episode: Episode) => void;
}

function formatTimestamp(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  isOpen,
  onClose,
  onSelectSeries,
  onPlayEpisode,
}) => {
  const {
    catalog,
    trendingAnime,
    searchLive,
    findAnimeById,
    mergeIntoCatalog,
  } = useCatalog();
  const [searchMode, setSearchMode] = useState<'text' | 'scene'>('text');
  const [queryText, setQueryText] = useState('');
  const [liveHits, setLiveHits] = useState<AnimeSeries[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Scene Finder (Trace.moe) state
  const [sceneUrl, setSceneUrl] = useState('');
  const [scenePreview, setScenePreview] = useState<string | null>(null);
  const [tracingScene, setTracingScene] = useState(false);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [sceneMatches, setSceneMatches] = useState<TraceMoeMatch[]>([]);
  const [openingMatchId, setOpeningMatchId] = useState<number | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (searchMode === 'text') {
        setTimeout(() => inputRef.current?.focus(), 40);
      }
    } else {
      setQueryText('');
      setLiveHits(null);
      setSceneError(null);
    }
  }, [isOpen, searchMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
      } else if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    const q = queryText.trim();
    if (!isOpen || searchMode !== 'text' || !q) {
      setLiveHits(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchLive(q, [])
        .then((res) => {
          if (!cancelled) setLiveHits(res);
        })
        .catch(() => {
          if (!cancelled) setLiveHits(null);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, searchMode, queryText, searchLive]);

  const { matchedSeries, matchedEpisodes } = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) {
      return {
        matchedSeries: trendingAnime.slice(0, 6),
        matchedEpisodes: [] as { anime: AnimeSeries; episode: Episode }[],
      };
    }

    const localHits = catalog.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.japaneseTitle.toLowerCase().includes(q) ||
        a.studio.toLowerCase().includes(q) ||
        a.demographic.toLowerCase().includes(q) ||
        a.seasonLabel.toLowerCase().includes(q) ||
        a.genres.some((g) => g.toLowerCase().includes(q)) ||
        a.synopsis.toLowerCase().includes(q)
    );

    const seen = new Set<string>();
    const combinedSeries: AnimeSeries[] = [];
    for (const item of [...(liveHits || []), ...localHits]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combinedSeries.push(item);
      }
    }

    const epHits: { anime: AnimeSeries; episode: Episode }[] = [];
    for (const anime of combinedSeries.slice(0, 10)) {
      for (const ep of anime.episodes) {
        if (
          ep.title.toLowerCase().includes(q) ||
          ep.synopsis.toLowerCase().includes(q)
        ) {
          epHits.push({ anime, episode: ep });
        }
      }
    }

    return {
      matchedSeries: combinedSeries.slice(0, 8),
      matchedEpisodes: epHits.slice(0, 5),
    };
  }, [queryText, catalog, trendingAnime, liveHits]);

  const runTrace = async (payload: { imageUrl?: string; imageBase64?: string }) => {
    setTracingScene(true);
    setSceneError(null);
    const res = await traceAnimeScene(payload);
    setTracingScene(false);
    if (res.error) {
      setSceneError(res.error);
      setSceneMatches([]);
      return;
    }
    setSceneMatches(res.matches);
    if (res.matches.length === 0) {
      setSceneError('No matching anime scene found for this screenshot.');
    }
  };

  const handleSceneUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = sceneUrl.trim();
    if (!trimmed) return;
    setScenePreview(trimmed);
    void runTrace({ imageUrl: trimmed });
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 7 * 1024 * 1024) {
      setSceneError('Please choose a screenshot smaller than 7 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setScenePreview(dataUrl);
      setSceneUrl('');
      void runTrace({ imageBase64: dataUrl });
    };
    reader.readAsDataURL(file);
  };

  const handleOpenTraceMatch = async (match: TraceMoeMatch, playEpisode: boolean) => {
    setOpeningMatchId(match.anilistId);
    try {
      const targetId = `al-${match.anilistId}`;
      let anime = findAnimeById(targetId);
      if (!anime) {
        const fetched = await fetchAniListByIds([match.anilistId]);
        if (fetched.length > 0) {
          mergeIntoCatalog(fetched);
          anime = fetched[0];
        }
      }
      if (!anime) {
        setSceneError(`Unable to load ${match.title} details right now.`);
        return;
      }

      if (playEpisode) {
        const epNum = Number(match.episode) || 1;
        const matchedEp =
          anime.episodes.find((ep) => ep.episodeNumber === epNum) ||
          anime.episodes[0];
        if (matchedEp) {
          onPlayEpisode(anime, matchedEp);
          onClose();
          return;
        }
      }

      onSelectSeries(anime);
      onClose();
    } finally {
      setOpeningMatchId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center pt-12 sm:pt-20 px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Search anime catalog"
    >
      <div
        className="w-full max-w-2xl bg-[#111022] border border-white/10 rounded-xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mode Switcher Bar */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#08070F]/80 border-b border-white/[0.08]">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#111022] border border-white/10">
            <button
              type="button"
              onClick={() => setSearchMode('text')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                searchMode === 'text'
                  ? 'bg-[#7C3AED] text-white font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search Catalog</span>
            </button>
            <button
              type="button"
              onClick={() => setSearchMode('scene')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                searchMode === 'scene'
                  ? 'bg-[#7C3AED] text-white font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Scene Finder</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {searchMode === 'text' ? (
          <>
            {/* Search Input Row */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
              <Search className="w-5 h-5 text-[#A855F7] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search anime, movies, or episodes..."
                className="w-full bg-transparent text-sm sm:text-base text-white placeholder:text-zinc-500 focus:outline-none"
              />
              {searching && (
                <Loader2 className="w-4 h-4 text-[#A855F7] animate-spin shrink-0" />
              )}
              {queryText && (
                <button
                  type="button"
                  onClick={() => setQueryText('')}
                  className="text-xs text-zinc-400 hover:text-white px-2 py-1 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Text Results */}
            <div className="max-h-[65vh] overflow-y-auto p-4 space-y-5">
              <div>
                <p className="text-xs font-medium text-zinc-400 mb-2.5">
                  {queryText.trim()
                    ? 'Series & Films'
                    : 'Trending Titles'}
                </p>
                {matchedSeries.length === 0 ? (
                  <div className="py-8 text-center text-sm text-zinc-400">
                    {searching
                      ? `Searching live anime databases for "${queryText}"...`
                      : `No titles matched "${queryText}". Try searching Jujutsu Kaisen, Frieren, or Spirited Away.`}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {matchedSeries.map((anime) => (
                      <div
                        key={anime.id}
                        className="flex items-center justify-between gap-4 p-2.5 rounded-lg hover:bg-white/[0.04] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSeries(anime);
                            onClose();
                          }}
                          className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="w-11 h-14 rounded-md overflow-hidden bg-[#191733] shrink-0">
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
                          <div className="min-w-0">
                            <p className="text-sm font-display font-semibold text-white truncate">
                              {anime.title}
                            </p>
                            <p className="text-xs text-zinc-400 truncate mt-0.5">
                              {anime.format} · {anime.genres.slice(0, 2).join(', ')} ·{' '}
                              {anime.studio}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (anime.episodes[0]) {
                              onPlayEpisode(anime, anime.episodes[0]);
                              onClose();
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold shrink-0 cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Watch</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {matchedEpisodes.length > 0 && (
                <div className="pt-3 border-t border-white/[0.08]">
                  <p className="text-xs font-medium text-zinc-400 mb-2.5">
                    Matching Episodes
                  </p>
                  <div className="space-y-1.5">
                    {matchedEpisodes.map(({ anime, episode }) => (
                      <button
                        key={episode.id}
                        type="button"
                        onClick={() => {
                          onPlayEpisode(anime, episode);
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-3 p-2.5 rounded-lg hover:bg-white/[0.04] text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Film className="w-4 h-4 text-[#A855F7] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm text-zinc-100 truncate">
                              S{episode.seasonNumber} E{episode.episodeNumber} — {episode.title}
                            </p>
                            <p className="text-xs text-zinc-400 truncate">{anime.title}</p>
                          </div>
                        </div>
                        <span className="text-xs font-mono text-zinc-400 tabular-nums shrink-0">
                          {Math.floor(episode.durationSeconds / 60)}m
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="max-h-[72vh] overflow-y-auto p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#A855F7]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Powered by Trace.moe Frame Recognition</span>
              </div>
              <p className="text-xs text-zinc-400">
                Upload an anime screenshot or paste an image URL to identify the exact series,
                episode, and timestamp.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <form onSubmit={handleSceneUrlSubmit} className="flex-1 flex gap-2">
                <input
                  type="url"
                  value={sceneUrl}
                  onChange={(e) => setSceneUrl(e.target.value)}
                  placeholder="Paste screenshot image URL (https://...)"
                  className="flex-1 px-3 py-2 rounded-lg bg-[#08070F] border border-white/10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#A855F7]"
                />
                <button
                  type="submit"
                  disabled={tracingScene || !sceneUrl.trim()}
                  className="px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] disabled:opacity-50 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Identify
                </button>
              </form>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFilePick}
                className="hidden"
              />
              <button
                type="button"
                disabled={tracingScene}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#191733] hover:bg-[#231F44] border border-white/10 text-xs font-semibold text-white shrink-0 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#A855F7]" />
                <span>Upload Frame</span>
              </button>
            </div>

            {scenePreview && (
              <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[#08070F] border border-white/[0.08]">
                <img
                  src={scenePreview}
                  alt="Uploaded anime frame"
                  className="w-24 aspect-video rounded object-cover border border-white/10 shrink-0"
                />
                <div className="text-xs text-zinc-400">
                  {tracingScene
                    ? 'Matching frame against indexed anime episodes...'
                    : `Analyzed frame · ${sceneMatches.length} match${
                        sceneMatches.length === 1 ? '' : 'es'
                      } found`}
                </div>
              </div>
            )}

            {tracingScene && (
              <div className="py-6 flex items-center justify-center gap-2 text-sm text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" />
                <span>Scanning anime frames...</span>
              </div>
            )}

            {sceneError && !tracingScene && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                {sceneError}
              </div>
            )}

            {!tracingScene && sceneMatches.length > 0 && (
              <div className="space-y-2.5">
                {sceneMatches.map((match, idx) => {
                  const pct = Math.round(match.similarity * 100);
                  const isBusy = openingMatchId === match.anilistId;
                  return (
                    <div
                      key={`${match.anilistId}-${match.episode}-${match.fromSeconds}-${idx}`}
                      className="p-3 rounded-lg bg-[#08070F] border border-white/[0.08] flex flex-col sm:flex-row gap-3.5 items-start sm:items-center"
                    >
                      <div className="w-full sm:w-36 aspect-video rounded-md overflow-hidden bg-black border border-white/10 shrink-0">
                        {match.videoUrl ? (
                          <video
                            src={match.videoUrl}
                            poster={match.imageUrl}
                            autoPlay
                            loop
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={match.imageUrl}
                            alt={match.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-emerald-400">
                            {pct}% match
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className="font-mono text-zinc-300">
                            {match.episode ? `Episode ${match.episode}` : 'Feature / OVA'} ·{' '}
                            {formatTimestamp(match.fromSeconds)}
                          </span>
                        </div>
                        <p className="text-sm font-display font-semibold text-white truncate">
                          {match.title}
                        </p>
                        {match.nativeTitle && (
                          <p className="text-xs text-zinc-400 truncate">{match.nativeTitle}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOpenTraceMatch(match, true)}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>{isBusy ? 'Loading...' : 'Watch'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOpenTraceMatch(match, false)}
                          className="px-3 py-1.5 rounded-lg border border-white/15 hover:border-white/35 text-xs font-medium text-zinc-200 cursor-pointer"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
