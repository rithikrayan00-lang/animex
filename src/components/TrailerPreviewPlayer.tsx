import React, { useEffect, useState } from 'react';
import { Film, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { AnimeSeries } from '../types/anime';

const PREVIEW_DURATION_SEC = 30;

interface TrailerPreviewPlayerProps {
  anime: AnimeSeries;
  onOpenFullTrailer?: () => void;
}

export const TrailerPreviewPlayer: React.FC<TrailerPreviewPlayerProps> = ({
  anime,
  onOpenFullTrailer,
}) => {
  const youtubeTrailerId =
    anime.trailer?.site === 'youtube' && anime.trailer?.id ? anime.trailer.id : null;

  const [isPlaying, setIsPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [startOffsetSec, setStartOffsetSec] = useState(0);
  const [replayKey, setReplayKey] = useState(0);

  // Automatically start a fresh 30-second preview whenever the selected anime or its trailer changes
  useEffect(() => {
    setIsPlaying(true);
    setMuted(true);
    setElapsedSec(0);
    setStartOffsetSec(0);
    setReplayKey((k) => k + 1);
  }, [anime.id, youtubeTrailerId]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => {
        if (prev + 1 >= PREVIEW_DURATION_SEC) {
          setIsPlaying(false);
          return PREVIEW_DURATION_SEC;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const finished = elapsedSec >= PREVIEW_DURATION_SEC;
  const remainingSec = Math.max(0, PREVIEW_DURATION_SEC - elapsedSec);
  const progressPct = Math.min(100, (elapsedSec / PREVIEW_DURATION_SEC) * 100);

  const handleReplay = () => {
    setElapsedSec(0);
    setStartOffsetSec(0);
    setIsPlaying(true);
    setReplayKey((k) => k + 1);
  };

  const handleTogglePlay = () => {
    if (finished) {
      handleReplay();
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      setStartOffsetSec(Math.min(PREVIEW_DURATION_SEC - 1, elapsedSec));
      setIsPlaying(true);
      setReplayKey((k) => k + 1);
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (isPlaying && !finished && youtubeTrailerId) {
      setStartOffsetSec(Math.min(PREVIEW_DURATION_SEC - 1, elapsedSec));
      setReplayKey((k) => k + 1);
    }
  };

  const posterBackdrop =
    anime.trailer?.thumbnail || anime.bannerUrl || anime.posterUrl;

  const iframeSrc = youtubeTrailerId
    ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
        youtubeTrailerId
      )}?autoplay=1&mute=${muted ? 1 : 0}&start=${startOffsetSec}&end=${PREVIEW_DURATION_SEC}&playsinline=1&rel=0&modestbranding=1&controls=1`
    : null;

  return (
    <div className="bg-[#111022] border border-white/15 rounded-xl overflow-hidden shadow-2xl">
      {/* 16:9 Preview Viewport */}
      <div className="relative aspect-video bg-black overflow-hidden">
        {youtubeTrailerId && isPlaying && !finished && iframeSrc ? (
          <iframe
            key={`${anime.id}-${youtubeTrailerId}-${replayKey}-${muted ? 'm' : 'u'}`}
            src={iframeSrc}
            title={`${anime.title} 30-second trailer preview`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        ) : (
          <div className="relative w-full h-full">
            {posterBackdrop && (
              <img
                src={posterBackdrop}
                alt={`${anime.title} trailer preview`}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const fallback = anime.posterUrl;
                  if (fallback && e.currentTarget.getAttribute('src') !== fallback) {
                    e.currentTarget.src = fallback;
                  } else {
                    e.currentTarget.style.display = 'none';
                  }
                }}
                className={`w-full h-full object-cover object-[center_22%] transition-transform duration-[30000ms] ease-linear ${
                  !youtubeTrailerId && isPlaying && !finished
                    ? 'scale-110'
                    : 'scale-100 opacity-50'
                }`}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/30" />

            {/* Fallback animated showcase copy when API has no video trailer ID */}
            {!youtubeTrailerId && isPlaying && !finished && (
              <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#A855F7]">
                  30s Visual Preview · {anime.seasonLabel}
                </p>
                <p className="text-sm sm:text-base font-display font-bold text-white line-clamp-1">
                  {anime.title}
                </p>
                <p className="text-xs text-zinc-300 line-clamp-2">{anime.tagline}</p>
              </div>
            )}

            {/* Paused or Completed Overlay */}
            {(finished || !isPlaying) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center gap-3">
                <p className="text-xs font-mono uppercase tracking-wider text-zinc-300">
                  {finished ? '30-Second Preview Ended' : 'Trailer Preview Paused'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleReplay}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Replay 30s Preview</span>
                  </button>
                  {onOpenFullTrailer && youtubeTrailerId && (
                    <button
                      type="button"
                      onClick={onOpenFullTrailer}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Film className="w-3.5 h-3.5 text-[#A855F7]" />
                      <span>Full Trailer</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Progress Strip */}
      <div className="h-1 w-full bg-white/10">
        <div
          style={{ width: `${progressPct}%` }}
          className="h-full bg-[#7C3AED] transition-[width] duration-500 ease-linear"
        />
      </div>

      {/* Preview Controls Bar */}
      <div className="px-3.5 py-2.5 bg-[#08070F]/95 flex items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-2 text-xs">
          <span className="font-semibold text-white truncate">
            {youtubeTrailerId ? 'Trailer Preview' : 'Series Preview'}
          </span>
          <span className="text-zinc-500" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-zinc-400">
            {finished
              ? '0:30 / 0:30'
              : `0:${String(remainingSec).padStart(2, '0')} left`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {youtubeTrailerId && (
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute trailer preview' : 'Mute trailer preview'}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 cursor-pointer"
            >
              {muted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Unmute</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-[#A855F7]" />
                  <span>Sound On</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={
              finished
                ? 'Replay 30-second preview'
                : isPlaying
                ? 'Pause preview'
                : 'Resume preview'
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 cursor-pointer"
          >
            {finished ? (
              <>
                <RotateCcw className="w-3.5 h-3.5 text-[#A855F7]" />
                <span>Replay</span>
              </>
            ) : isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current text-[#A855F7]" />
                <span>Play</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
