import React from 'react';
import { LogIn, Sliders } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { AudioMode, SubtitleLang } from '../types/anime';

export const SettingsView: React.FC = () => {
  const {
    user,
    signingIn,
    signInWithGoogle,
    preferences,
    updatePreferences,
  } = useAppState();

  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#A855F7]">
            <Sliders className="w-3.5 h-3.5" />
            <span>Playback & Content</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white mt-1">
            Settings
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {user
              ? 'Your audio, subtitle, and playback preferences sync automatically to your Google account.'
              : 'Saved locally in your browser. Sign in with Google to sync preferences across devices.'}
          </p>
        </div>

        {!user && (
          <button
            type="button"
            disabled={signingIn}
            onClick={signInWithGoogle}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{signingIn ? 'Connecting...' : 'Sign in with Google'}</span>
          </button>
        )}
      </div>

      {/* Audio & Subtitle Preferences */}
      <section className="bg-[#111022] border border-white/[0.08] rounded-xl p-6 space-y-6">
        <h2 className="text-lg font-display font-bold text-white">
          Audio & Subtitles
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-300 block">
              Preferred Audio
            </label>
            <div className="flex gap-2">
              {(['sub', 'dub'] as AudioMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updatePreferences({ preferredAudio: mode })}
                  className={`flex-1 py-2.5 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    preferences.preferredAudio === mode
                      ? 'bg-[#7C3AED] border-[#A855F7] text-white font-bold'
                      : 'bg-[#08070F] border-white/10 text-zinc-300 hover:border-white/25'
                  }`}
                >
                  {mode === 'sub' ? 'Japanese' : 'English Dub'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="settings-sub-lang"
              className="text-xs font-medium text-zinc-300 block"
            >
              Default Subtitles
            </label>
            <select
              id="settings-sub-lang"
              value={preferences.preferredSubtitle}
              onChange={(e) =>
                updatePreferences({ preferredSubtitle: e.target.value as SubtitleLang })
              }
              className="w-full py-2.5 px-3.5 rounded-lg bg-[#08070F] border border-white/10 text-xs sm:text-sm font-medium text-white focus:outline-none focus:border-[#A855F7] cursor-pointer"
            >
              <option value="en">English</option>
              <option value="es">Español</option>
              <option value="ja-romaji">Japanese (Romaji)</option>
              <option value="off">Subtitles Off</option>
            </select>
          </div>
        </div>
      </section>

      {/* Playback & Catalog Toggles */}
      <section className="bg-[#111022] border border-white/[0.08] rounded-xl p-6 space-y-2">
        <h2 className="text-lg font-display font-bold text-white mb-2">
          Playback & Content Filters
        </h2>

        <div className="divide-y divide-white/[0.07]">
          {(
            [
              {
                key: 'autoplayNext',
                title: 'Auto-Play Next Episode',
                desc: 'Automatically start the next episode after the end-of-episode countdown.',
                value: preferences.autoplayNext,
              },
              {
                key: 'autoSkipIntro',
                title: 'Auto-Skip Opening Theme',
                desc: 'Jump directly past the opening sequence when streaming series episodes.',
                value: preferences.autoSkipIntro,
              },
              {
                key: 'matureContent',
                title: 'Show Mature Titles (TV-MA)',
                desc: 'Include mature-rated action and psychological thrillers across Discover, Browse, and Genres.',
                value: preferences.matureContent,
              },
            ] as const
          ).map((item) => (
            <div
              key={item.key}
              className="py-4 flex items-center justify-between gap-4"
            >
              <div>
                <p className="text-sm font-semibold text-white">{item.title}</p>
                <p className="text-xs text-zinc-400 mt-0.5">{item.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={item.value}
                onClick={() => updatePreferences({ [item.key]: !item.value })}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                  item.value ? 'bg-[#7C3AED]' : 'bg-white/15'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    item.value ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
