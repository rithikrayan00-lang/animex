import React, { useState } from 'react';
import { Bookmark, Check, Film, Play, Star } from 'lucide-react';
import { AnimeSeries } from '../types/anime';

interface AnimeCardProps {
  anime: AnimeSeries;
  inWatchlist: boolean;
  subtitleNote?: string;
  variant?: 'default' | 'overlay';
  onOpenSeries: (anime: AnimeSeries) => void;
  onQuickPlay: (anime: AnimeSeries) => void;
  onToggleWatchlist: (animeId: string) => void;
}

export const AnimeCard: React.FC<AnimeCardProps> = ({
  anime,
  inWatchlist,
  subtitleNote,
  variant = 'default',
  onOpenSeries,
  onQuickPlay,
  onToggleWatchlist,
}) => {
  const [imgError, setImgError] = useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [anime.posterUrl]);

  const audioLabel = anime.audioTracks.includes('dub') ? 'Sub / Dub' : 'Subtitled';
  const displayScore = Math.min(10, anime.rating * 2).toFixed(1);

  if (variant === 'overlay') {
    return (
      <article className="group relative flex flex-col">
        <div
          onClick={() => onOpenSeries(anime)}
          className="relative aspect-[3/4.2] rounded-xl overflow-hidden bg-[#111022] border border-white/[0.08] hover:border-[#A855F7]/60 transition-all duration-200 cursor-pointer shadow-lg shadow-black/40"
        >
          {!imgError && anime.posterUrl ? (
            <img
              src={anime.posterUrl}
              alt={`${anime.title} key visual`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.05]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#1B1736] to-[#08070F]">
              <Film className="w-7 h-7 text-purple-400/60 mb-2" />
              <span className="text-xs font-display font-semibold text-zinc-200 line-clamp-2">
                {anime.title}
              </span>
            </div>
          )}

          {/* Always-visible dark scrim for bottom title & star rating */}
          <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-[#08070F] via-[#08070F]/75 to-transparent pointer-events-none" />

          {/* Hover quick action buttons at top-right */}
          <div className="absolute top-2 right-2 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            <button
              type="button"
              aria-label={`Play ${anime.title}`}
              onClick={(e) => {
                e.stopPropagation();
                onQuickPlay(anime);
              }}
              className="w-8 h-8 rounded-full animex-gradient-btn text-white flex items-center justify-center cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            </button>
            <button
              type="button"
              aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
              onClick={(e) => {
                e.stopPropagation();
                onToggleWatchlist(anime.id);
              }}
              className={`w-8 h-8 rounded-full border backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer ${
                inWatchlist
                  ? 'bg-[#7C3AED]/85 border-[#C084FC] text-white'
                  : 'bg-[#08070F]/75 border-white/20 text-zinc-200 hover:border-[#A855F7]'
              }`}
            >
              {inWatchlist ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Overlay Title + Gold Star Rating */}
          <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-3">
            <h3 className="text-xs sm:text-[13px] font-display font-bold text-white leading-tight line-clamp-1 group-hover:text-[#C084FC] transition-colors drop-shadow">
              {anime.title}
            </h3>
            <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-zinc-200 tabular-nums">
              <Star className="w-3 h-3 text-[#FACC15] fill-[#FACC15] shrink-0" />
              <span>{displayScore}</span>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group flex flex-col">
      {/* Poster Container */}
      <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#111022] border border-purple-500/15 hover:border-[#A855F7]/50 transition-colors">
        {!imgError && anime.posterUrl ? (
          <img
            src={anime.posterUrl}
            alt={`${anime.title} key visual`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#191733] to-[#08070F]">
            <Film className="w-8 h-8 text-purple-400/60 mb-2" />
            <span className="text-sm font-display font-semibold text-zinc-200 line-clamp-2">
              {anime.title}
            </span>
          </div>
        )}

        {/* Measured Gradient Scrim for Hover Actions */}
        <div
          onClick={() => onOpenSeries(anime)}
          className="absolute inset-0 bg-gradient-to-t from-[#08070F]/90 via-[#08070F]/25 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 cursor-pointer flex flex-col justify-end p-3.5"
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickPlay(anime);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg animex-gradient-btn text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Watch E1</span>
            </button>

            <button
              type="button"
              aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
              onClick={(e) => {
                e.stopPropagation();
                onToggleWatchlist(anime.id);
              }}
              className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                inWatchlist
                  ? 'bg-[#7C3AED]/30 border-[#A855F7]/70 text-[#C084FC]'
                  : 'bg-[#111022]/90 border-white/15 text-zinc-200 hover:border-[#A855F7]/60'
              }`}
            >
              {inWatchlist ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Card Body — Direct Title + Clean Unboxed Metadata */}
      <button
        type="button"
        onClick={() => onOpenSeries(anime)}
        className="mt-3 text-left focus-visible:outline-2 focus-visible:outline-[#A855F7] rounded cursor-pointer"
      >
        <h3 className="text-[15px] font-display font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#A855F7] transition-colors line-clamp-1">
          {anime.title}
        </h3>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 tabular-nums truncate">
          <span>{anime.genres[0]}</span>
          <span aria-hidden="true">·</span>
          <span>{audioLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-0.5 text-zinc-800 dark:text-zinc-200 font-medium">
            <Star className="w-3 h-3 text-[#FACC15] fill-[#FACC15] shrink-0" />
            {displayScore}
          </span>
        </div>
        {subtitleNote && (
          <p className="mt-1 text-xs text-[#7C3AED] dark:text-[#C084FC]/90 truncate">{subtitleNote}</p>
        )}
      </button>
    </article>
  );
};
