import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  FolderPlus,
  Heart,
  History,
  Play,
  Trash2,
} from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { useCatalog } from '../context/CatalogContext';
import { AnimeSeries, Episode, WatchlistStatus } from '../types/anime';
import { formatClock } from './AnimePlayer';

interface WatchlistViewProps {
  onOpenSeries: (anime: AnimeSeries) => void;
  onPlayEpisode: (anime: AnimeSeries, episode: Episode, startSec?: number) => void;
  onNavigateBrowse: () => void;
}

type LibraryTab = 'watchlist' | 'favorites' | 'lists' | 'history';

const STATUS_LABELS: Record<WatchlistStatus, string> = {
  watching: 'Watching',
  plan: 'Plan to Watch',
  completed: 'Completed',
  on_hold: 'On Hold',
};

export const WatchlistView: React.FC<WatchlistViewProps> = ({
  onOpenSeries,
  onPlayEpisode,
  onNavigateBrowse,
}) => {
  const {
    watchlist,
    toggleWatchlist,
    updateWatchlistStatus,
    toggleFavorite,
    customLists,
    createCustomList,
    toggleAnimeInCustomList,
    deleteCustomList,
    progressMap,
    removeEpisodeProgress,
    clearAllHistory,
  } = useAppState();
  const { findAnimeById, ensureIdsLoaded } = useCatalog();

  const [tab, setTab] = useState<LibraryTab>('watchlist');
  const [statusFilter, setStatusFilter] = useState<'all' | WatchlistStatus>('all');
  const [newListName, setNewListName] = useState('');
  const [newListDesc, setNewListDesc] = useState('');

  useEffect(() => {
    const ids = [
      ...Object.keys(watchlist),
      ...customLists.flatMap((l) => l.animeIds),
      ...Object.values(progressMap).map((p) => p.animeId),
    ];
    if (ids.length > 0) {
      void ensureIdsLoaded(ids);
    }
  }, [watchlist, customLists, progressMap, ensureIdsLoaded]);

  const watchlistItems = useMemo(() => {
    return Object.values(watchlist)
      .filter((entry) => statusFilter === 'all' || entry.status === statusFilter)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((entry) => {
        const anime = findAnimeById(entry.animeId);
        return anime ? { entry, anime } : null;
      })
      .filter(Boolean) as { entry: typeof watchlist[string]; anime: AnimeSeries }[];
  }, [watchlist, statusFilter, findAnimeById]);

  const favoriteItems = useMemo(() => {
    return Object.values(watchlist)
      .filter((entry) => entry.isFavorite)
      .map((entry) => findAnimeById(entry.animeId))
      .filter(Boolean) as AnimeSeries[];
  }, [watchlist, findAnimeById]);

  const historyItems = useMemo(() => {
    return Object.values(progressMap)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map((prog) => {
        const anime = findAnimeById(prog.animeId);
        const episode = anime?.episodes.find((e) => e.id === prog.episodeId);
        return anime && episode ? { prog, anime, episode } : null;
      })
      .filter(Boolean) as {
      prog: typeof progressMap[string];
      anime: AnimeSeries;
      episode: Episode;
    }[];
  }, [progressMap, findAnimeById]);

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    await createCustomList(newListName, newListDesc);
    setNewListName('');
    setNewListDesc('');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">
            My Watchlist & Collections
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Organize your Crunchylist, custom playlists, favorites, and viewing history
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#111022] border border-white/[0.08] rounded-xl">
        {(
          [
            { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
            { id: 'favorites', label: 'Favorites', icon: Heart },
            { id: 'lists', label: 'Custom Lists', icon: FolderPlus },
            { id: 'history', label: 'Watch History', icon: History },
          ] as { id: LibraryTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#7C3AED] text-white font-bold'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Watchlist */}
      {tab === 'watchlist' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {(['all', 'watching', 'plan', 'completed', 'on_hold'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white/15 text-white'
                    : 'bg-[#111022] text-zinc-400 hover:text-white border border-white/[0.07]'
                }`}
              >
                {st === 'all' ? 'All Saved' : STATUS_LABELS[st]}
              </button>
            ))}
          </div>

          {watchlistItems.length === 0 ? (
            <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-12 text-center space-y-3">
              <p className="text-base font-display font-semibold text-white">
                Your watchlist is empty for this status
              </p>
              <p className="text-sm text-zinc-400">
                Save series while browsing to track episodes and pick up where you left off.
              </p>
              <button
                type="button"
                onClick={onNavigateBrowse}
                className="px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold cursor-pointer"
              >
                Explore Catalog
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {watchlistItems.map(({ entry, anime }) => (
                <div
                  key={anime.id}
                  className="bg-[#111022] border border-white/[0.08] rounded-xl p-4 flex gap-4"
                >
                  <button
                    type="button"
                    onClick={() => onOpenSeries(anime)}
                    className="w-24 aspect-[3/4] rounded-lg overflow-hidden bg-[#08070F] shrink-0 cursor-pointer"
                  >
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
                  </button>

                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <button
                        type="button"
                        onClick={() => onOpenSeries(anime)}
                        className="text-base font-display font-bold text-white hover:text-[#A855F7] text-left truncate block w-full cursor-pointer"
                      >
                        {anime.title}
                      </button>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {anime.episodes.length} episodes · {anime.genres.slice(0, 2).join(', ')}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Watch status for ${anime.title}`}
                        value={entry.status}
                        onChange={(e) =>
                          updateWatchlistStatus(anime.id, e.target.value as WatchlistStatus)
                        }
                        className="py-1.5 px-2.5 rounded-lg bg-[#08070F] border border-white/10 text-xs text-zinc-200 focus:outline-none focus:border-[#A855F7] cursor-pointer"
                      >
                        {Object.entries(STATUS_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          anime.episodes[0] && onPlayEpisode(anime, anime.episodes[0])
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Watch</span>
                      </button>

                      <button
                        type="button"
                        aria-label={entry.isFavorite ? 'Unfavorite' : 'Favorite'}
                        onClick={() => toggleFavorite(anime.id)}
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          entry.isFavorite
                            ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                            : 'bg-[#08070F] border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${entry.isFavorite ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        aria-label={`Remove ${anime.title} from watchlist`}
                        onClick={() => toggleWatchlist(anime.id)}
                        className="p-1.5 rounded-lg bg-[#08070F] border border-white/10 text-zinc-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Favorites */}
      {tab === 'favorites' && (
        <div>
          {favoriteItems.length === 0 ? (
            <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-12 text-center space-y-2">
              <p className="text-base font-display font-semibold text-white">No favorites yet</p>
              <p className="text-sm text-zinc-400">
                Click the heart icon on any series to pin it to your Favorites.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
              {favoriteItems.map((anime) => (
                <div key={anime.id} className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onOpenSeries(anime)}
                    className="w-full aspect-[3/4] rounded-xl overflow-hidden bg-[#111022] border border-white/[0.08] block cursor-pointer"
                  >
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
                        className="w-full h-full object-cover object-top hover:scale-[1.03] transition-transform"
                      />
                    )}
                  </button>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-display font-semibold text-white truncate">
                      {anime.title}
                    </p>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(anime.id)}
                      className="text-rose-400 hover:text-rose-300 cursor-pointer shrink-0"
                    >
                      <Heart className="w-4 h-4 fill-current" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Custom Crunchylists */}
      {tab === 'lists' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Create List Form */}
          <form
            onSubmit={handleCreateList}
            className="lg:col-span-4 bg-[#111022] border border-white/[0.08] rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-display font-bold text-white">
              Create Custom Collection
            </h2>
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400 block">Collection Name</label>
              <input
                type="text"
                maxLength={60}
                required
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="e.g., Late Night Cyberpunk"
                className="w-full px-3 py-2 rounded-lg bg-[#08070F] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#A855F7]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400 block">Description</label>
              <textarea
                maxLength={200}
                rows={2}
                value={newListDesc}
                onChange={(e) => setNewListDesc(e.target.value)}
                placeholder="What connects these shows?"
                className="w-full px-3 py-2 rounded-lg bg-[#08070F] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#A855F7]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold cursor-pointer"
            >
              Create Collection
            </button>
          </form>

          {/* Lists Display */}
          <div className="lg:col-span-8 space-y-4">
            {customLists.length === 0 ? (
              <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-10 text-center text-sm text-zinc-400">
                No custom collections created yet. Use the form to start one.
              </div>
            ) : (
              customLists.map((list) => {
                const items = list.animeIds
                  .map((id) => findAnimeById(id))
                  .filter(Boolean) as AnimeSeries[];
                return (
                  <div
                    key={list.id}
                    className="bg-[#111022] border border-white/[0.08] rounded-xl p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-lg font-display font-bold text-white">{list.name}</h3>
                        {list.description && (
                          <p className="text-sm text-zinc-400 mt-0.5">{list.description}</p>
                        )}
                        <p className="text-xs font-mono text-zinc-500 mt-1 tabular-nums">
                          {items.length} titles
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete collection ${list.name}`}
                        onClick={() => deleteCustomList(list.id)}
                        className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-white/5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {items.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {items.map((anime) => (
                          <div key={anime.id} className="group relative">
                            <button
                              type="button"
                              onClick={() => onOpenSeries(anime)}
                              className="w-full aspect-[3/4] rounded-lg overflow-hidden bg-[#08070F] block cursor-pointer"
                            >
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
                            </button>
                            <p className="mt-1.5 text-xs font-medium text-zinc-200 truncate">
                              {anime.title}
                            </p>
                            <button
                              type="button"
                              onClick={() => toggleAnimeInCustomList(list.id, anime.id)}
                              className="mt-0.5 text-[11px] text-zinc-400 hover:text-rose-400 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Watch History */}
      {tab === 'history' && (
        <div className="space-y-4">
          {historyItems.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={clearAllHistory}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111022] border border-white/10 text-xs font-medium text-zinc-300 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            </div>
          )}

          {historyItems.length === 0 ? (
            <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-12 text-center space-y-2">
              <p className="text-base font-display font-semibold text-white">No watch history</p>
              <p className="text-sm text-zinc-400">
                Episodes you stream will automatically log timestamps here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.07] bg-[#111022] border border-white/[0.08] rounded-xl overflow-hidden">
              {historyItems.map(({ prog, anime, episode }) => {
                const pct = Math.min(
                  100,
                  Math.round((prog.progressSeconds / Math.max(1, prog.durationSeconds)) * 100)
                );
                return (
                  <div
                    key={episode.id}
                    className="p-4 flex items-center justify-between gap-4 hover:bg-white/[0.02]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onPlayEpisode(
                          anime,
                          episode,
                          prog.completed ? 0 : prog.progressSeconds
                        )
                      }
                      className="flex items-center gap-4 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-28 aspect-video rounded-lg overflow-hidden bg-black shrink-0 relative">
                        <img
                          src={episode.thumbnailUrl || anime.bannerUrl || anime.posterUrl}
                          alt={episode.title}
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
                          className="w-full h-full object-cover object-[center_20%]"
                        />
                        <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
                          <div style={{ width: `${pct}%` }} className="h-full bg-[#7C3AED]" />
                        </div>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-zinc-400 truncate">{anime.title}</p>
                        <p className="text-sm font-display font-semibold text-white truncate">
                          S{episode.seasonNumber} E{episode.episodeNumber} · {episode.title}
                        </p>
                        <p className="text-xs font-mono text-zinc-400 tabular-nums mt-1">
                          {prog.completed
                            ? 'Completed'
                            : `${formatClock(prog.progressSeconds)} / ${formatClock(
                                prog.durationSeconds
                              )}`}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${episode.title} from history`}
                      onClick={() => removeEpisodeProgress(episode.id)}
                      className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
