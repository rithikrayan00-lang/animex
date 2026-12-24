import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Captions,
  Check,
  ExternalLink,
  Eye,
  Film,
  LayoutGrid,
  Lightbulb,
  Link2,
  List,
  Loader2,
  LogIn,
  MessageSquare,
  Mic,
  Pencil,
  Play,
  ThumbsUp,
  Trash2,
  Tv,
} from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { useCatalog } from '../context/CatalogContext';
import { getCharacterAvatar } from '../data/characterAvatars';
import { AnimeSeasonMapping, AnimeSeries, Episode, EpisodeComment } from '../types/anime';
import { AnimePlayer, formatClock } from './AnimePlayer';

const CUSTOM_STREAMS_KEY = 'animex_custom_episode_streams_v1';

function extractYouTubeId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts');
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{6,20}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function getSafeMegaPlayUrl(
  anime: AnimeSeries,
  ep: Episode,
  audio: 'sub' | 'dub'
): string | null {
  const hasExplicitEmbeds = Boolean(ep.embedUrls?.sub || ep.embedUrls?.dub);
  const candidate = ep.embedUrls?.[audio];
  if (candidate) {
    try {
      const parsed = new URL(candidate.trim());
      if (
        parsed.protocol === 'https:' &&
        parsed.hostname.toLowerCase() === 'megaplay.buzz' &&
        parsed.pathname.startsWith('/stream/')
      ) {
        return parsed.toString();
      }
    } catch {
      return null;
    }
  }
  // Respect explicit Anikoto sub-only metadata without fabricating a missing dub URL
  if (hasExplicitEmbeds) {
    return null;
  }
  if (audio === 'sub') {
    const cleanId = ep.megaplayId ? ep.megaplayId.trim() : '';
    if (cleanId && /^\d{1,12}$/.test(cleanId)) {
      return `https://megaplay.buzz/stream/s-2/${cleanId}/sub`;
    }
  }

  // Fallback directly to MegaPlay's MyAnimeList / AniList stream routes for instant playback
  const epNum = Math.floor(Number(ep.episodeNumber) || 0);
  if (epNum > 0) {
    const shMatch = /^sh-(\d+)$/.exec(anime.id);
    const malId = anime.malId || (shMatch ? Number(shMatch[1]) : 0);
    if (Number.isInteger(malId) && malId > 0) {
      return `https://megaplay.buzz/stream/mal/${malId}/${epNum}/${audio}`;
    }
    const alMatch = /^al-(\d+)$/.exec(anime.id);
    const aniId = anime.anilistId || (alMatch ? Number(alMatch[1]) : 0);
    if (Number.isInteger(aniId) && aniId > 0) {
      return `https://megaplay.buzz/stream/ani/${aniId}/${epNum}/${audio}`;
    }
  }
  return null;
}

function hasMegaPlayStream(anime: AnimeSeries, ep: Episode): boolean {
  return Boolean(
    getSafeMegaPlayUrl(anime, ep, 'sub') || getSafeMegaPlayUrl(anime, ep, 'dub')
  );
}

type MegaPlayServerKey = 'vidstream-2' | 'hd-2' | 'vidstream-1';
const AUTOPLAY_PREF_KEY = 'animex_player_autoplay_v1';

const MEGAPLAY_SERVERS: { key: MegaPlayServerKey; label: string }[] = [
  { key: 'vidstream-2', label: 'Vidstream-2' },
  { key: 'hd-2', label: 'HD-2' },
  { key: 'vidstream-1', label: 'Vidstream-1' },
];

function buildMegaPlayServerUrl(
  baseUrl: string,
  server: MegaPlayServerKey,
  anime: AnimeSeries,
  ep: Episode,
  audio: 'sub' | 'dub'
): string {
  try {
    let target = baseUrl;
    if (server === 'vidstream-1') {
      // Offer the alternate MAL / AniList route as a distinct fallback server when available
      const shMatch = /^sh-(\d+)$/.exec(anime.id);
      const malId = anime.malId || (shMatch ? Number(shMatch[1]) : 0);
      const alMatch = /^al-(\d+)$/.exec(anime.id);
      const aniId = anime.anilistId || (alMatch ? Number(alMatch[1]) : 0);
      const epNum = Math.floor(Number(ep.episodeNumber) || 0);
      const isAnikotoS2 = baseUrl.includes('/stream/s-2/');
      if (!isAnikotoS2 && epNum > 0) {
        if (baseUrl.includes('/stream/ani/') && Number.isInteger(malId) && malId > 0) {
          target = `https://megaplay.buzz/stream/mal/${malId}/${epNum}/${audio}`;
        } else if (baseUrl.includes('/stream/mal/') && Number.isInteger(aniId) && aniId > 0) {
          target = `https://megaplay.buzz/stream/ani/${aniId}/${epNum}/${audio}`;
        } else {
          const u = new URL(baseUrl);
          u.searchParams.set('s', 'bcdn');
          return u.toString();
        }
      } else {
        const u = new URL(baseUrl);
        u.searchParams.set('s', 'bcdn');
        return u.toString();
      }
    } else if (server === 'hd-2') {
      const u = new URL(baseUrl);
      u.searchParams.set('s', 'tcdn');
      return u.toString();
    }
    const parsed = new URL(target);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'megaplay.buzz' &&
      parsed.pathname.startsWith('/stream/')
    ) {
      return parsed.toString();
    }
  } catch {
    return baseUrl;
  }
  return baseUrl;
}

interface WatchWorkspaceProps {
  anime: AnimeSeries;
  episode: Episode;
  initialTimeSec: number;
  onBackToSeries: () => void;
  onSelectEpisode: (ep: Episode) => void;
  onSwitchSeries?: (anime: AnimeSeries, episode?: Episode) => void;
}

export const WatchWorkspace: React.FC<WatchWorkspaceProps> = ({
  anime: initialAnime,
  episode: initialEpisode,
  initialTimeSec,
  onBackToSeries,
  onSelectEpisode,
  onSwitchSeries,
}) => {
  const {
    user,
    signingIn,
    signInWithGoogle,
    preferences,
    updatePreferences,
    watchlist,
    toggleWatchlist,
    progressMap,
    saveEpisodeProgress,
    subscribeEpisodeComments,
    postComment,
    editComment,
    deleteComment,
    toggleCommentLike,
  } = useAppState();
  const { findAnimeById, enrichAnimeDetails, loadSeasonAnime } = useCatalog();
  const [switchingSeasonId, setSwitchingSeasonId] = useState<string | null>(null);

  const anime = findAnimeById(initialAnime.id) || initialAnime;
  const episode =
    anime.episodes.find(
      (ep) =>
        ep.id === initialEpisode.id ||
        (ep.seasonNumber === initialEpisode.seasonNumber &&
          ep.episodeNumber === initialEpisode.episodeNumber)
    ) || initialEpisode;

  const megaplaySubUrl = getSafeMegaPlayUrl(anime, episode, 'sub');
  const megaplayDubUrl = getSafeMegaPlayUrl(anime, episode, 'dub');
  const hasMegaplay = Boolean(megaplaySubUrl || megaplayDubUrl);

  const [theaterMode, setTheaterMode] = useState(false);
  const [lightsOff, setLightsOff] = useState(false);
  const [autoPlay, setAutoPlay] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTOPLAY_PREF_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [megaplayServer, setMegaplayServer] = useState<MegaPlayServerKey>('vidstream-2');
  const [playerMode, setPlayerMode] = useState<
    'megaplay' | 'interactive' | 'trailer' | 'custom'
  >('interactive');
  const [megaplayAudio, setMegaplayAudio] = useState<'sub' | 'dub'>(
    preferences.preferredAudio === 'dub' ? 'dub' : 'sub'
  );
  const [queueSeason, setQueueSeason] = useState<number>(episode.seasonNumber);
  const [queueViewMode, setQueueViewMode] = useState<'list' | 'grid'>(() =>
    anime.episodes.length > 24 ? 'grid' : 'list'
  );
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [customStreamUrl, setCustomStreamUrl] = useState<string | null>(null);
  const [customUrlError, setCustomUrlError] = useState<string | null>(null);
  const [comments, setComments] = useState<EpisodeComment[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [postingComment, setPostingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [editSpoiler, setEditSpoiler] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [latestPlaySec, setLatestPlaySec] = useState(initialTimeSec);
  const manualModeEpRef = useRef<string | null>(null);
  const isNestedFrame = useMemo(() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const hasYouTubeTrailer = Boolean(anime.trailer?.site === 'youtube' && anime.trailer?.id);
  const activeAudioLabel: 'sub' | 'dub' =
    megaplayAudio === 'dub' && megaplayDubUrl
      ? 'dub'
      : megaplaySubUrl
      ? 'sub'
      : 'dub';
  const baseActiveMegaplayUrl =
    activeAudioLabel === 'dub' ? megaplayDubUrl : megaplaySubUrl;
  const activeMegaplayUrl = baseActiveMegaplayUrl
    ? buildMegaPlayServerUrl(
        baseActiveMegaplayUrl,
        megaplayServer,
        anime,
        episode,
        activeAudioLabel
      )
    : null;

  const toggleAutoPlay = () => {
    setAutoPlay((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AUTOPLAY_PREF_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!lightsOff) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightsOff(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightsOff]);

  const selectPlayerMode = (
    mode: 'megaplay' | 'interactive' | 'trailer' | 'custom'
  ) => {
    manualModeEpRef.current = episode.id;
    setPlayerMode(mode);
  };

  useEffect(() => {
    const preferred = preferences.preferredAudio === 'dub' ? 'dub' : 'sub';
    if (preferred === 'dub' && megaplayDubUrl) {
      setMegaplayAudio('dub');
    } else if (preferred === 'sub' && megaplaySubUrl) {
      setMegaplayAudio('sub');
    } else if (megaplaySubUrl) {
      setMegaplayAudio('sub');
    } else if (megaplayDubUrl) {
      setMegaplayAudio('dub');
    }
  }, [episode.id, preferences.preferredAudio, megaplaySubUrl, megaplayDubUrl]);

  useEffect(() => {
    setQueueSeason(episode.seasonNumber);
    setCustomUrlError(null);
    const isManualForEp = manualModeEpRef.current === episode.id;
    try {
      const raw = localStorage.getItem(CUSTOM_STREAMS_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      const saved = map[episode.id] || null;
      setCustomStreamUrl(saved);
      setCustomUrlInput(saved || '');
      if (!isManualForEp) {
        if (hasMegaplay) {
          setPlayerMode('megaplay');
        } else if (saved) {
          setPlayerMode('custom');
        } else {
          setPlayerMode('interactive');
        }
      }
    } catch {
      setCustomStreamUrl(null);
      setCustomUrlInput('');
      if (!isManualForEp) {
        setPlayerMode(hasMegaplay ? 'megaplay' : 'interactive');
      }
    }
    if (initialAnime.sourceType && initialAnime.sourceType !== 'curated') {
      void enrichAnimeDetails(initialAnime);
    }
  }, [
    initialAnime,
    episode.id,
    episode.seasonNumber,
    enrichAnimeDetails,
    hasMegaplay,
  ]);

  useEffect(() => {
    const unsub = subscribeEpisodeComments(anime.id, episode.id, setComments);
    return () => unsub();
  }, [anime.id, episode.id, subscribeEpisodeComments]);

  const seasonNumbers = useMemo(() => {
    const set = new Set<number>(anime.episodes.map((e) => e.seasonNumber));
    return Array.from(set).sort((a, b) => a - b);
  }, [anime.episodes]);

  const activeQueueSeason = seasonNumbers.includes(queueSeason)
    ? queueSeason
    : seasonNumbers[0] ?? 1;

  const queueEpisodes = useMemo(
    () => anime.episodes.filter((e) => e.seasonNumber === activeQueueSeason),
    [anime.episodes, activeQueueSeason]
  );

  const QUEUE_PAGE_SIZE = 100;
  const totalQueuePages = Math.max(1, Math.ceil(queueEpisodes.length / QUEUE_PAGE_SIZE));
  const currentEpQueueIdx = queueEpisodes.findIndex((e) => e.id === episode.id);
  const [queuePage, setQueuePage] = useState(0);

  useEffect(() => {
    if (currentEpQueueIdx >= 0) {
      setQueuePage(Math.floor(currentEpQueueIdx / QUEUE_PAGE_SIZE));
    } else {
      setQueuePage(0);
    }
  }, [currentEpQueueIdx, activeQueueSeason]);

  const safeQueuePage = Math.min(queuePage, totalQueuePages - 1);
  const visibleQueueEpisodes = useMemo(() => {
    if (queueEpisodes.length <= QUEUE_PAGE_SIZE) return queueEpisodes;
    const start = safeQueuePage * QUEUE_PAGE_SIZE;
    return queueEpisodes.slice(start, start + QUEUE_PAGE_SIZE);
  }, [queueEpisodes, safeQueuePage]);

  const currentIndex = anime.episodes.findIndex((e) => e.id === episode.id);
  const nextEpisode =
    currentIndex >= 0 && currentIndex + 1 < anime.episodes.length
      ? anime.episodes[currentIndex + 1]
      : null;

  const inWatchlist = Boolean(watchlist[anime.id]);
  const myUid = user?.uid || 'guest';

  const handleProgressTick = (seconds: number, completed: boolean) => {
    setLatestPlaySec(seconds);
    void saveEpisodeProgress({
      animeId: anime.id,
      episodeId: episode.id,
      seasonNumber: episode.seasonNumber,
      episodeNumber: episode.episodeNumber,
      progressSeconds: seconds,
      durationSeconds: episode.durationSeconds,
      completed,
    });
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setPostingComment(true);
    try {
      await postComment(anime.id, episode.id, commentBody, isSpoiler, latestPlaySec);
      setCommentBody('');
      setIsSpoiler(false);
    } finally {
      setPostingComment(false);
    }
  };

  const handleStartEdit = (comment: EpisodeComment) => {
    setEditingCommentId(comment.id);
    setEditBody(comment.body);
    setEditSpoiler(comment.isSpoiler);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCommentId || !editBody.trim()) return;
    setSavingEdit(true);
    try {
      await editComment(editingCommentId, editBody, editSpoiler);
      setEditingCommentId(null);
      setEditBody('');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleApplyCustomStream = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customUrlInput.trim();
    if (!trimmed) {
      try {
        const raw = localStorage.getItem(CUSTOM_STREAMS_KEY);
        const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        delete map[episode.id];
        localStorage.setItem(CUSTOM_STREAMS_KEY, JSON.stringify(map));
      } catch {
        // Ignore storage errors
      }
      setCustomStreamUrl(null);
      setCustomUrlError(null);
      setPlayerMode('interactive');
      return;
    }
    if (!isSafeHttpUrl(trimmed)) {
      setCustomUrlError('Enter a valid http:// or https:// video or YouTube URL.');
      return;
    }
    try {
      const raw = localStorage.getItem(CUSTOM_STREAMS_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      map[episode.id] = trimmed;
      localStorage.setItem(CUSTOM_STREAMS_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage errors
    }
    setCustomUrlError(null);
    setCustomStreamUrl(trimmed);
    setPlayerMode('custom');
  };

  const renderPlayerSurface = () => {
    if (playerMode === 'megaplay' && activeMegaplayUrl) {
      return (
        <div
          className={`relative bg-black rounded-t-xl overflow-hidden border border-white/10 ${
            theaterMode ? 'w-full aspect-[21/9] min-h-[420px]' : 'w-full aspect-video'
          }`}
        >
          <iframe
            key={activeMegaplayUrl}
            src={activeMegaplayUrl}
            title={`${anime.title} Ep ${episode.episodeNumber} (${activeAudioLabel.toUpperCase()})`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="origin"
            className="w-full h-full border-0 bg-black"
          />
        </div>
      );
    }

    if (playerMode === 'custom') {
      const ytId = customStreamUrl ? extractYouTubeId(customStreamUrl) : null;
      return (
        <div className="space-y-3">
          <div
            className={`relative bg-black rounded-xl overflow-hidden border border-white/10 ${
              theaterMode ? 'w-full aspect-[21/9] min-h-[420px]' : 'w-full aspect-video'
            }`}
          >
            {customStreamUrl ? (
              ytId ? (
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0`}
                  title={`${anime.title} Ep ${episode.episodeNumber}`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              ) : (
                <video
                  key={customStreamUrl}
                  src={customStreamUrl}
                  controls
                  autoPlay
                  playsInline
                  poster={episode.thumbnailUrl}
                  className="w-full h-full bg-black"
                />
              )
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2 bg-[#08070F]">
                <Link2 className="w-8 h-8 text-[#A855F7]" />
                <p className="text-sm font-display font-semibold text-white">
                  Load Authorized Episode Video URL
                </p>
                <p className="text-xs text-zinc-400 max-w-md">
                  Paste an official YouTube episode link (such as Muse Asia or Ani-One) or a direct MP4/WebM video file URL below to play it here.
                </p>
              </div>
            )}
          </div>

          <form
            onSubmit={handleApplyCustomStream}
            className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#111022] border border-white/[0.08]"
          >
            <input
              type="url"
              value={customUrlInput}
              onChange={(e) => setCustomUrlInput(e.target.value)}
              placeholder="Paste official YouTube or direct .mp4 / .webm URL for this episode..."
              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-[#08070F] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#A855F7]"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Load Stream
            </button>
          </form>
          {customUrlError && (
            <p className="text-xs text-rose-400">{customUrlError}</p>
          )}
        </div>
      );
    }

    if (playerMode === 'trailer' && hasYouTubeTrailer && anime.trailer) {
      return (
        <div
          className={`relative bg-black rounded-xl overflow-hidden border border-white/10 ${
            theaterMode ? 'w-full aspect-[21/9] min-h-[420px]' : 'w-full aspect-video'
          }`}
        >
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${anime.trailer.id}?autoplay=1&rel=0`}
            title={`${anime.title} Official Trailer`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>
      );
    }

    return (
      <AnimePlayer
        anime={anime}
        episode={episode}
        nextEpisode={nextEpisode}
        initialTimeSec={initialTimeSec}
        defaultAudio={preferences.preferredAudio}
        defaultSubtitle={preferences.preferredSubtitle}
        autoplayNext={preferences.autoplayNext}
        autoSkipIntro={preferences.autoSkipIntro}
        theaterMode={theaterMode}
        onToggleTheater={() => setTheaterMode((t) => !t)}
        onProgressTick={handleProgressTick}
        onSelectEpisode={onSelectEpisode}
      />
    );
  };

  const episodeQueueNode = (
    <aside className="bg-[#111022] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col max-h-[680px]">
      <div className="px-4 py-3.5 border-b border-white/[0.08] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-display font-bold text-white truncate">
            Episodes · {anime.title}
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {anime.episodes.length} eps
            </span>
            <div className="flex items-center p-0.5 bg-[#08070F] border border-white/[0.08] rounded-md">
              <button
                type="button"
                aria-label="List view"
                onClick={() => setQueueViewMode('list')}
                className={`p-1 rounded cursor-pointer ${
                  queueViewMode === 'list' ? 'bg-[#7C3AED] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Number grid view"
                onClick={() => setQueueViewMode('grid')}
                className={`p-1 rounded cursor-pointer ${
                  queueViewMode === 'grid' ? 'bg-[#7C3AED] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {anime.seasonMappings && anime.seasonMappings.length > 1 && onSwitchSeries && (
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400">Seasons</span>
            <div className="flex flex-wrap gap-1.5">
              {anime.seasonMappings.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={s.isCurrent || Boolean(switchingSeasonId)}
                  title={`${s.label}: ${s.title}${s.year ? ` (${s.year})` : ''}${s.malId ? ` · MAL #${s.malId}` : ''}`}
                  onClick={async () => {
                    if (s.isCurrent || switchingSeasonId) return;
                    setSwitchingSeasonId(s.id);
                    try {
                      const target = await loadSeasonAnime(s);
                      if (target && target.episodes[0]) {
                        onSwitchSeries(target, target.episodes[0]);
                      }
                    } finally {
                      setSwitchingSeasonId(null);
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    s.isCurrent
                      ? 'bg-[#7C3AED] text-white font-bold cursor-default'
                      : 'bg-[#08070F] border border-white/10 text-zinc-200 hover:border-[#A855F7]/60 hover:text-white cursor-pointer disabled:opacity-50'
                  }`}
                >
                  {switchingSeasonId === s.id ? '...' : s.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {seasonNumbers.length > 1 && (
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="queue-season-select" className="text-xs text-zinc-400">
              Season:
            </label>
            <select
              id="queue-season-select"
              value={activeQueueSeason}
              onChange={(e) => setQueueSeason(Number(e.target.value))}
              className="px-2.5 py-1 rounded-md bg-[#08070F] border border-white/10 text-xs font-medium text-white focus:outline-none focus:border-[#A855F7] cursor-pointer"
            >
              {seasonNumbers.map((sNum) => (
                <option key={sNum} value={sNum}>
                  Season {sNum}
                </option>
              ))}
            </select>
          </div>
        )}

        {totalQueuePages > 1 && (
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="queue-range-select" className="text-xs text-zinc-400">
              Range:
            </label>
            <select
              id="queue-range-select"
              value={safeQueuePage}
              onChange={(e) => setQueuePage(Number(e.target.value))}
              className="px-2.5 py-1 rounded-md bg-[#08070F] border border-white/10 text-xs font-medium text-white focus:outline-none focus:border-[#A855F7] cursor-pointer"
            >
              {Array.from({ length: totalQueuePages }, (_, pageIdx) => {
                const startEp = queueEpisodes[pageIdx * QUEUE_PAGE_SIZE]?.episodeNumber ?? pageIdx * QUEUE_PAGE_SIZE + 1;
                const endEp =
                  queueEpisodes[
                    Math.min(queueEpisodes.length - 1, (pageIdx + 1) * QUEUE_PAGE_SIZE - 1)
                  ]?.episodeNumber ?? (pageIdx + 1) * QUEUE_PAGE_SIZE;
                return (
                  <option key={pageIdx} value={pageIdx}>
                    Ep {startEp}–{endEp}
                  </option>
                );
              })}
            </select>
          </div>
        )}
      </div>

      {queueViewMode === 'grid' ? (
        <div className="p-3 grid grid-cols-5 gap-1.5 overflow-y-auto">
          {visibleQueueEpisodes.map((ep) => {
            const isCurrent = ep.id === episode.id;
            const prog = progressMap[ep.id];
            return (
              <button
                key={ep.id}
                type="button"
                title={`Ep ${ep.episodeNumber}: ${ep.title}${ep.isFiller ? ' (Filler)' : ''}`}
                onClick={() => onSelectEpisode(ep)}
                className={`min-h-[40px] rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors cursor-pointer flex items-center justify-center ${
                  isCurrent
                    ? 'bg-[#7C3AED] border-[#A855F7] text-white font-bold'
                    : ep.isFiller
                    ? 'bg-amber-500/12 border-amber-500/35 text-amber-200 hover:border-amber-400'
                    : prog?.completed
                    ? 'bg-[#08070F]/60 border-white/[0.06] text-zinc-500 hover:text-zinc-200'
                    : 'bg-[#08070F] border-white/10 text-zinc-200 hover:border-[#A855F7] hover:text-white'
                }`}
              >
                {ep.episodeNumber}
              </button>
            );
          })}
        </div>
      ) : (
      <div className="divide-y divide-white/[0.06] overflow-y-auto">
        {visibleQueueEpisodes.map((ep) => {
          const isCurrent = ep.id === episode.id;
          const prog = progressMap[ep.id];
          return (
            <div
              key={ep.id}
              className={`w-full p-3 transition-colors ${
                isCurrent ? 'bg-[#7C3AED]/12' : 'hover:bg-white/[0.03]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectEpisode(ep)}
                className="w-full flex items-center gap-3 text-left cursor-pointer"
              >
                <div className="relative w-28 aspect-video rounded-md overflow-hidden bg-[#08070F] border border-white/10 shrink-0">
                  <img
                    src={ep.thumbnailUrl || anime.bannerUrl || anime.posterUrl}
                    alt={ep.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const fallback = anime.bannerUrl || anime.posterUrl;
                      if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                        e.currentTarget.src = fallback;
                      }
                    }}
                    className="w-full h-full object-cover object-[center_20%]"
                  />
                  {isCurrent && (
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                      <Play className="w-4 h-4 text-[#A855F7] fill-current" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-xs font-mono tabular-nums ${
                      isCurrent ? 'text-[#A855F7] font-semibold' : 'text-zinc-400'
                    }`}
                  >
                    {seasonNumbers.length > 1
                      ? `S${ep.seasonNumber} E${ep.episodeNumber}`
                      : `Ep ${ep.episodeNumber}`}{' '}
                    · {formatClock(ep.durationSeconds)}
                    {ep.isFiller ? ' · Filler' : ''}
                  </p>
                  <p className="text-xs sm:text-sm font-medium text-white truncate mt-0.5">
                    {ep.title}
                  </p>
                  {prog?.completed && (
                    <p className="text-[11px] text-zinc-400 mt-0.5">Watched</p>
                  )}
                  {hasMegaPlayStream(anime, ep) && (
                    <p className="text-[11px] text-[#A855F7] font-medium mt-0.5">
                      HD Stream
                      {getSafeMegaPlayUrl(anime, ep, 'sub') && getSafeMegaPlayUrl(anime, ep, 'dub')
                        ? ' · Sub / Dub'
                        : getSafeMegaPlayUrl(anime, ep, 'dub')
                        ? ' · Dub'
                        : ' · Sub'}
                    </p>
                  )}
                </div>
              </button>
            </div>
          );
        })}
      </div>
      )}
    </aside>
  );

  const commentsNode = (
    <CommentsSection
      comments={comments}
      commentBody={commentBody}
      setCommentBody={setCommentBody}
      isSpoiler={isSpoiler}
      setIsSpoiler={setIsSpoiler}
      postingComment={postingComment}
      handlePostComment={handlePostComment}
      revealedSpoilers={revealedSpoilers}
      setRevealedSpoilers={setRevealedSpoilers}
      toggleCommentLike={toggleCommentLike}
      deleteComment={deleteComment}
      editingCommentId={editingCommentId}
      editBody={editBody}
      setEditBody={setEditBody}
      editSpoiler={editSpoiler}
      setEditSpoiler={setEditSpoiler}
      savingEdit={savingEdit}
      onStartEdit={handleStartEdit}
      onCancelEdit={() => setEditingCommentId(null)}
      onSaveEdit={handleSaveEdit}
      myUid={myUid}
      isSignedIn={Boolean(user && user.emailVerified)}
      signingIn={signingIn}
      onSignIn={signInWithGoogle}
    />
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-6 space-y-8 pb-16">
      {/* Breadcrumb & Mode Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToSeries}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-zinc-300 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to {anime.title}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center p-1 rounded-lg bg-[#111022] border border-white/10">
            {hasMegaplay && (
              <button
                type="button"
                onClick={() => selectPlayerMode('megaplay')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  playerMode === 'megaplay'
                    ? 'bg-[#7C3AED] text-white font-bold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Tv className="w-3 h-3" />
                <span>HD Stream</span>
              </button>
            )}
            {!hasMegaplay && (
              <>
                <button
                  type="button"
                  onClick={() => selectPlayerMode('interactive')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    playerMode === 'interactive'
                      ? 'bg-[#7C3AED] text-white font-bold'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Episode Player</span>
                </button>
                <button
                  type="button"
                  onClick={() => selectPlayerMode('custom')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    playerMode === 'custom'
                      ? 'bg-[#7C3AED] text-white font-bold'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Link2 className="w-3 h-3" />
                  <span>Custom URL</span>
                </button>
              </>
            )}
            {hasYouTubeTrailer && (
              <button
                type="button"
                onClick={() => selectPlayerMode('trailer')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  playerMode === 'trailer'
                    ? 'bg-[#7C3AED] text-white font-bold'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Film className="w-3 h-3" />
                <span>Official Trailer</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => toggleWatchlist(anime.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
              inWatchlist
                ? 'bg-[#7C3AED]/15 border-[#A855F7]/60 text-[#A855F7]'
                : 'bg-[#111022] border-white/15 text-zinc-200 hover:border-white/35'
            }`}
          >
            {inWatchlist ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
            <span>{inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}</span>
          </button>
        </div>
      </div>

      {/* Player + Utility Controls + Server Selector + Queue + Discussion */}
      {lightsOff && (
        <button
          type="button"
          aria-label="Turn lights back on"
          onClick={() => setLightsOff(false)}
          className="fixed inset-0 z-40 bg-black/92 backdrop-blur-[1px] cursor-pointer"
        />
      )}

      {(() => {
        const playerBundle = (
          <div className={`space-y-0 ${lightsOff ? 'relative z-50' : ''}`}>
            {renderPlayerSurface()}

            {/* Player Utility Bar: Auto Play, Auto Next, Auto Skip, Light, Bookmark */}
            <div className="bg-[#111319] border-x border-b border-white/[0.08] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-b-xl">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none hover:text-white">
                  <input
                    type="checkbox"
                    checked={autoPlay}
                    onChange={toggleAutoPlay}
                    className="w-3.5 h-3.5 accent-[#8B5CF6] rounded cursor-pointer"
                  />
                  <span>Auto Play</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none hover:text-white">
                  <input
                    type="checkbox"
                    checked={preferences.autoplayNext}
                    onChange={() =>
                      void updatePreferences({ autoplayNext: !preferences.autoplayNext })
                    }
                    className="w-3.5 h-3.5 accent-[#8B5CF6] rounded cursor-pointer"
                  />
                  <span>Auto Next</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none hover:text-white">
                  <input
                    type="checkbox"
                    checked={preferences.autoSkipIntro}
                    onChange={() =>
                      void updatePreferences({ autoSkipIntro: !preferences.autoSkipIntro })
                    }
                    className="w-3.5 h-3.5 accent-[#8B5CF6] rounded cursor-pointer"
                  />
                  <span>Auto Skip</span>
                </label>

                <button
                  type="button"
                  onClick={() => setLightsOff((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    lightsOff ? 'text-[#A855F7] font-semibold' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>{lightsOff ? 'Light On' : 'Light'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleWatchlist(anime.id)}
                  className={`inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    inWatchlist ? 'text-[#A855F7] font-semibold' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${inWatchlist ? 'fill-current' : ''}`} />
                  <span>{inWatchlist ? 'Bookmarked' : 'Add Bookmark'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTheaterMode((t) => !t)}
                  className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#08070F] border border-white/10 text-zinc-300 hover:text-white cursor-pointer"
                >
                  {theaterMode ? 'Default' : 'Theater'}
                </button>
              </div>
            </div>

            {/* Episode Watching Status + Server & Sub/Dub Selector Panel */}
            {playerMode === 'megaplay' && hasMegaplay && (
              <div className="mt-2.5 bg-[#111022] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col md:flex-row">
                <div className="md:w-[36%] px-4 py-3.5 bg-[#0F1117] border-b md:border-b-0 md:border-r border-white/[0.06] flex flex-col justify-center">
                  <p className="text-xs sm:text-sm text-zinc-300">
                    You are watching{' '}
                    <span className="font-bold text-white">
                      Episode {episode.episodeNumber}
                    </span>
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
                    (If current server doesn&apos;t work, please try other servers beside.)
                  </p>
                </div>

                <div className="flex-1 px-4 py-3 flex flex-col justify-center gap-2.5">
                  {megaplaySubUrl && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-zinc-300 uppercase w-14 shrink-0">
                        <Captions className="w-3.5 h-3.5 text-zinc-400" />
                        SUB:
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {MEGAPLAY_SERVERS.map((srv) => {
                          const isSelected =
                            activeAudioLabel === 'sub' && megaplayServer === srv.key;
                          return (
                            <button
                              key={`sub-${srv.key}`}
                              type="button"
                              onClick={() => {
                                setMegaplayAudio('sub');
                                setMegaplayServer(srv.key);
                              }}
                              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#7C3AED] text-white font-bold'
                                  : 'bg-[#1D202A] border border-white/[0.06] text-zinc-200 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              {srv.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {megaplayDubUrl && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-zinc-300 uppercase w-14 shrink-0">
                        <Mic className="w-3.5 h-3.5 text-zinc-400" />
                        DUB:
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {MEGAPLAY_SERVERS.map((srv) => {
                          const isSelected =
                            activeAudioLabel === 'dub' && megaplayServer === srv.key;
                          return (
                            <button
                              key={`dub-${srv.key}`}
                              type="button"
                              onClick={() => {
                                setMegaplayAudio('dub');
                                setMegaplayServer(srv.key);
                              }}
                              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#7C3AED] text-white font-bold'
                                  : 'bg-[#1D202A] border border-white/[0.06] text-zinc-200 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              {srv.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {playerMode === 'megaplay' && isNestedFrame && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                <span>
                  This preview window wraps the app inside a sandboxed frame, which the embedded player blocks. Open Animex in its own browser tab to play episodes directly.
                </span>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-black font-semibold whitespace-nowrap shrink-0"
                >
                  <span>Open App in New Tab</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        );

        const seasonsSectionNode =
          anime.seasonMappings && anime.seasonMappings.length > 1 && onSwitchSeries ? (
            <WatchSeasonsCard
              seasons={anime.seasonMappings}
              switchingSeasonId={switchingSeasonId}
              onSelectSeason={async (s) => {
                if (s.isCurrent || s.status === 'NOT_YET_RELEASED' || switchingSeasonId) return;
                setSwitchingSeasonId(s.id);
                try {
                  const target = await loadSeasonAnime(s);
                  if (target && target.episodes[0]) {
                    onSwitchSeries(target, target.episodes[0]);
                  }
                } finally {
                  setSwitchingSeasonId(null);
                }
              }}
            />
          ) : null;

        return theaterMode ? (
          <div className="space-y-8">
            {playerBundle}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-8 space-y-6">
                <EpisodeInfoCard anime={anime} episode={episode} />
                {seasonsSectionNode}
              </div>
              <div className="lg:col-span-4">{episodeQueueNode}</div>
            </div>
            <div className="pt-2">{commentsNode}</div>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-8 space-y-6">
                {playerBundle}
                <EpisodeInfoCard anime={anime} episode={episode} />
                {seasonsSectionNode}
              </div>
              <div className="lg:col-span-4">{episodeQueueNode}</div>
            </div>
            <div className="pt-2">{commentsNode}</div>
          </div>
        );
      })()}
    </div>
  );
};

const EpisodeInfoCard: React.FC<{ anime: AnimeSeries; episode: Episode }> = ({
  anime,
  episode,
}) => {
  return (
    <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-5 space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
        <span className="text-[#A855F7] font-semibold">{anime.title}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          {anime.seasons > 1
            ? `S${episode.seasonNumber} E${episode.episodeNumber}`
            : `Ep ${episode.episodeNumber}`}
        </span>
        <span aria-hidden="true">·</span>
        <span>{episode.airDate}</span>
        <span aria-hidden="true">·</span>
        <span>{anime.maturityRating}</span>
      </div>
      <h1 className="text-xl sm:text-2xl font-display font-bold text-white">
        {episode.title}
      </h1>
      <p className="text-sm text-zinc-300 leading-relaxed">{episode.synopsis}</p>
    </div>
  );
};

const WatchSeasonsCard: React.FC<{
  seasons: AnimeSeasonMapping[];
  switchingSeasonId: string | null;
  onSelectSeason: (season: AnimeSeasonMapping) => void;
}> = ({ seasons, switchingSeasonId, onSelectSeason }) => {
  const watchableSeasons = seasons.filter(
    (s) => s.isCurrent || s.status !== 'NOT_YET_RELEASED'
  );
  const displayList = watchableSeasons.length > 0 ? watchableSeasons : seasons;
  return (
    <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-5 space-y-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm sm:text-base font-display font-bold text-white">
          Seasons Available to Watch
        </h2>
        <span className="text-xs font-mono text-zinc-400 tabular-nums">
          {displayList.length} {displayList.length === 1 ? 'season' : 'seasons'}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {displayList.map((s) => {
          const isLoading = switchingSeasonId === s.id;
          const isUpcoming = s.status === 'NOT_YET_RELEASED' && !s.isCurrent;
          return (
            <button
              key={s.id}
              type="button"
              disabled={s.isCurrent || isUpcoming || Boolean(switchingSeasonId)}
              onClick={() => onSelectSeason(s)}
              className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                s.isCurrent
                  ? 'bg-[#7C3AED]/12 border-[#A855F7]/70 cursor-default'
                  : isUpcoming
                  ? 'bg-[#08070F]/60 border-white/[0.06] opacity-60 cursor-not-allowed'
                  : 'bg-[#08070F] border-white/[0.08] hover:border-[#A855F7]/60 hover:bg-white/[0.03] cursor-pointer disabled:opacity-60'
              }`}
            >
              <div className="relative w-12 h-16 rounded-lg overflow-hidden bg-[#111022] border border-white/10 shrink-0">
                {(s.posterUrl || s.bannerUrl) && (
                  <img
                    src={s.posterUrl || s.bannerUrl}
                    alt={s.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                )}
                {isLoading ? (
                  <div className="absolute inset-0 bg-black/65 flex items-center justify-center">
                    <Loader2 className="w-4 h-4 animate-spin text-[#A855F7]" />
                  </div>
                ) : (
                  !s.isCurrent &&
                  !isUpcoming && (
                    <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                      <Play className="w-4 h-4 text-white fill-current" />
                    </div>
                  )
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className={s.isCurrent ? 'text-[#A855F7] font-bold' : 'text-zinc-200 font-semibold'}>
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
                <p
                  className={`text-[10px] font-medium ${
                    s.isCurrent ? 'text-[#A855F7]' : isUpcoming ? 'text-zinc-500' : 'text-emerald-400'
                  }`}
                >
                  {s.isCurrent ? 'Watching now' : isUpcoming ? 'Upcoming' : 'Watch now'}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface CommentsSectionProps {
  comments: EpisodeComment[];
  commentBody: string;
  setCommentBody: (v: string) => void;
  isSpoiler: boolean;
  setIsSpoiler: (v: boolean) => void;
  postingComment: boolean;
  handlePostComment: (e: React.FormEvent) => void;
  revealedSpoilers: Record<string, boolean>;
  setRevealedSpoilers: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  toggleCommentLike: (commentId: string, currentlyLiked: boolean) => Promise<void>;
  deleteComment: (commentId: string) => Promise<void>;
  editingCommentId: string | null;
  editBody: string;
  setEditBody: (v: string) => void;
  editSpoiler: boolean;
  setEditSpoiler: (v: boolean) => void;
  savingEdit: boolean;
  onStartEdit: (comment: EpisodeComment) => void;
  onCancelEdit: () => void;
  onSaveEdit: (e: React.FormEvent) => void;
  myUid: string;
  isSignedIn: boolean;
  signingIn: boolean;
  onSignIn: () => Promise<void>;
}

const CommentsSection: React.FC<CommentsSectionProps> = ({
  comments,
  commentBody,
  setCommentBody,
  isSpoiler,
  setIsSpoiler,
  postingComment,
  handlePostComment,
  revealedSpoilers,
  setRevealedSpoilers,
  toggleCommentLike,
  deleteComment,
  editingCommentId,
  editBody,
  setEditBody,
  editSpoiler,
  setEditSpoiler,
  savingEdit,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  myUid,
  isSignedIn,
  signingIn,
  onSignIn,
}) => (
  <section className="bg-[#111022] border border-white/[0.08] rounded-xl p-5 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <MessageSquare className="w-4 h-4 text-[#A855F7]" />
        <h2 className="text-lg font-display font-bold text-white">
          Episode Discussion
        </h2>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-xs text-zinc-400">
          {isSignedIn ? 'Synced to Community Firestore' : 'Local preview mode'}
        </span>
        <span className="text-xs font-mono text-zinc-400 tabular-nums">
          {comments.length} comments
        </span>
      </div>
    </div>

    {!isSignedIn && (
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#08070F] border border-white/[0.08]">
        <p className="text-xs text-zinc-300">
          Sign in with Google to publish comments and upvotes to the live Firestore community feed.
        </p>
        <button
          type="button"
          disabled={signingIn}
          onClick={() => void onSignIn()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogIn className="w-3.5 h-3.5" />
          <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
        </button>
      </div>
    )}

    <form onSubmit={handlePostComment} className="space-y-3 pb-5 border-b border-white/[0.08]">
      <textarea
        maxLength={600}
        rows={2}
        value={commentBody}
        onChange={(e) => setCommentBody(e.target.value)}
        placeholder="Join the discussion about this episode..."
        className="w-full px-3.5 py-2.5 rounded-lg bg-[#08070F] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#A855F7]"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={isSpoiler}
            onChange={(e) => setIsSpoiler(e.target.checked)}
            className="accent-[#8B5CF6] rounded cursor-pointer"
          />
          <span>Contains episode spoilers</span>
        </label>

        <button
          type="submit"
          disabled={postingComment || !commentBody.trim()}
          className="px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
        >
          {postingComment ? 'Posting...' : 'Post Comment'}
        </button>
      </div>
    </form>

    {comments.length === 0 ? (
      <p className="text-sm text-zinc-400 py-4 text-center">
        No comments on this episode yet. Start the conversation above.
      </p>
    ) : (
      <div className="space-y-4">
        {comments.map((c) => {
          const isHiddenSpoiler = c.isSpoiler && !revealedSpoilers[c.id];
          const isMine = c.authorId === myUid;
          const isEditing = editingCommentId === c.id;
          const commentAvatar = getCharacterAvatar(c.authorAvatar);

          return (
            <div
              key={c.id}
              className="pb-4 border-b border-white/[0.06] last:border-b-0 last:pb-0 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={commentAvatar.src}
                    alt={`${commentAvatar.name} avatar`}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover border border-white/15 shrink-0"
                  />
                  <span className="font-semibold text-white truncate">{c.authorName}</span>
                  <span className="font-mono text-zinc-500 tabular-nums shrink-0">
                    at {formatClock(c.timestampSec)}
                  </span>
                  {c.isSpoiler && (
                    <span className="text-amber-400 font-medium shrink-0">Spoiler</span>
                  )}
                </div>
                {isMine && !isEditing && (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label="Edit comment"
                      onClick={() => onStartEdit(c)}
                      className="text-zinc-500 hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete comment"
                      onClick={() => deleteComment(c.id)}
                      className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {isEditing ? (
                <form onSubmit={onSaveEdit} className="space-y-2.5 pt-1">
                  <textarea
                    maxLength={600}
                    rows={2}
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#08070F] border border-white/15 text-sm text-white focus:outline-none focus:border-[#A855F7]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editSpoiler}
                        onChange={(e) => setEditSpoiler(e.target.checked)}
                        className="accent-[#8B5CF6] rounded cursor-pointer"
                      />
                      <span>Contains episode spoilers</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onCancelEdit}
                        className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-zinc-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit || !editBody.trim()}
                        className="px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                      >
                        {savingEdit ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </div>
                </form>
              ) : isHiddenSpoiler ? (
                <button
                  type="button"
                  onClick={() =>
                    setRevealedSpoilers((prev) => ({ ...prev, [c.id]: true }))
                  }
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#08070F] border border-white/10 text-xs text-zinc-300 hover:text-white cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-[#A855F7]" />
                  <span>Reveal spoiler comment</span>
                </button>
              ) : (
                <p className="text-sm text-zinc-200 leading-relaxed">{c.body}</p>
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => toggleCommentLike(c.id, Boolean(c.likedByMe))}
                  className={`inline-flex items-center gap-1.5 text-xs cursor-pointer ${
                    c.likedByMe ? 'text-[#A855F7] font-semibold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  <span className="font-mono tabular-nums">{c.likeCount ?? 0}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    )}
  </section>
);
