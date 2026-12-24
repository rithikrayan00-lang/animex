import React, { useMemo, useState } from 'react';
import { Bell, BellRing, Play } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { useCatalog } from '../context/CatalogContext';
import { AnimeSeries, DayOfWeek, Episode } from '../types/anime';

interface SimulcastsViewProps {
  onOpenSeries: (anime: AnimeSeries) => void;
  onPlayEpisode: (anime: AnimeSeries, episode: Episode) => void;
}

const DAYS: ('All' | DayOfWeek)[] = ['All', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const DAY_LABELS: Record<'All' | DayOfWeek, string> = {
  All: 'All Week',
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

function formatTimeUntil(seconds?: number): string | null {
  if (!seconds || seconds <= 0) return null;
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  if (days > 0) return `Airs in ${days}d ${hours}h`;
  const mins = Math.floor((seconds % 3600) / 60);
  return `Airs in ${hours}h ${mins}m`;
}

export const SimulcastsView: React.FC<SimulcastsViewProps> = ({
  onOpenSeries,
  onPlayEpisode,
}) => {
  const { reminders, toggleReminder } = useAppState();
  const { simulcastAnime, isLiveAniList } = useCatalog();
  const [selectedDay, setSelectedDay] = useState<'All' | DayOfWeek>('All');

  const simulcasts = useMemo(
    () => simulcastAnime.filter((a) => a.isSimulcast),
    [simulcastAnime]
  );

  const visibleSchedule = useMemo(() => {
    if (selectedDay === 'All') return simulcasts;
    return simulcasts.filter((a) => a.simulcastDay === selectedDay);
  }, [simulcasts, selectedDay]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">
            Currently Airing Simulcast Calendar
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {isLiveAniList
              ? 'Live Japan Standard Time (JST) airing schedule with release reminders'
              : 'Weekly broadcast schedule synced to Japan Standard Time (JST) with release reminders'}
          </p>
        </div>
        <span className="text-xs font-mono text-zinc-400 tabular-nums">
          {simulcasts.length} airing series
        </span>
      </div>

      {/* Day of Week Selector */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#111022] border border-white/[0.08] rounded-xl">
        {DAYS.map((day) => {
          const active = selectedDay === day;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#7C3AED] text-white font-bold'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              {DAY_LABELS[day]}
            </button>
          );
        })}
      </div>

      {/* Schedule Rows */}
      {visibleSchedule.length === 0 ? (
        <div className="bg-[#111022] border border-white/[0.08] rounded-xl p-10 text-center space-y-2">
          <p className="text-base font-display font-semibold text-white">
            No simulcasts scheduled for {DAY_LABELS[selectedDay]}
          </p>
          <p className="text-sm text-zinc-400">
            Select another day or view the full weekly calendar.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.07] bg-[#111022] border border-white/[0.08] rounded-xl overflow-hidden">
          {visibleSchedule.map((anime) => {
            const latestEp = anime.episodes[anime.episodes.length - 1];
            const reminded = reminders.includes(anime.id);
            const countdown = formatTimeUntil(anime.nextAiringEpisode?.timeUntilAiring);

            return (
              <div
                key={anime.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  {/* Air Day & Time */}
                  <div className="w-28 shrink-0">
                    <p className="text-xs font-semibold text-[#A855F7]">
                      {anime.simulcastDay ? DAY_LABELS[anime.simulcastDay] : 'Weekly'}
                    </p>
                    <p className="text-xs font-mono text-zinc-400 tabular-nums mt-0.5">
                      {anime.simulcastTimeJst || '22:00 JST'}
                    </p>
                    {countdown && (
                      <p className="text-[11px] font-mono text-zinc-500 mt-0.5 tabular-nums">
                        Ep {anime.nextAiringEpisode?.episode} · {countdown}
                      </p>
                    )}
                  </div>

                  {/* Poster Thumb */}
                  <button
                    type="button"
                    onClick={() => onOpenSeries(anime)}
                    className="w-14 h-20 rounded-lg overflow-hidden bg-[#08070F] shrink-0 cursor-pointer"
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

                  {/* Title & Latest Episode */}
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenSeries(anime)}
                      className="text-base font-display font-bold text-white hover:text-[#A855F7] transition-colors text-left truncate block cursor-pointer"
                    >
                      {anime.title}
                    </button>
                    {latestEp && (
                      <p className="text-sm text-zinc-300 mt-0.5 truncate">
                        S{latestEp.seasonNumber} E{latestEp.episodeNumber} — {latestEp.title}
                      </p>
                    )}
                    <p className="text-xs text-zinc-400 mt-1">
                      {anime.studio} · {anime.audioTracks.includes('dub') ? 'Sub / Dub' : 'Subtitled'}
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2.5 shrink-0 sm:ml-4">
                  <button
                    type="button"
                    onClick={() => toggleReminder(anime.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      reminded
                        ? 'bg-[#7C3AED]/15 border-[#A855F7]/60 text-[#A855F7]'
                        : 'bg-[#08070F] border-white/10 text-zinc-300 hover:text-white hover:border-white/25'
                    }`}
                  >
                    {reminded ? (
                      <>
                        <BellRing className="w-3.5 h-3.5" />
                        <span>Reminder On</span>
                      </>
                    ) : (
                      <>
                        <Bell className="w-3.5 h-3.5" />
                        <span>Remind Me</span>
                      </>
                    )}
                  </button>

                  {latestEp && (
                    <button
                      type="button"
                      onClick={() => onPlayEpisode(anime, latestEp)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Watch Latest</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
