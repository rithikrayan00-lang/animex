import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, LogIn, LogOut, ShieldCheck, X } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { CHARACTER_AVATARS, getCharacterAvatar } from '../data/characterAvatars';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenStudio?: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose, onOpenStudio }) => {
  const {
    user,
    signingIn,
    authError,
    signInWithGoogle,
    signOutUser,
    preferences,
    updatePreferences,
    watchlist,
    customLists,
    progressMap,
    isAdmin,
  } = useAppState();

  const [nameDraft, setNameDraft] = useState(preferences.displayName);
  const [avatarDraft, setAvatarDraft] = useState(preferences.avatarKey);
  const [savedNotice, setSavedNotice] = useState('');
  const [copiedUid, setCopiedUid] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);

  useEffect(() => {
    setNameDraft(preferences.displayName);
  }, [preferences.displayName]);

  useEffect(() => {
    setAvatarDraft(preferences.avatarKey);
  }, [preferences.avatarKey]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const stats = useMemo(() => {
    const entries = Object.values(progressMap);
    const episodesWatched = entries.filter((p) => p.completed).length;
    const totalSeconds = entries.reduce((acc, p) => acc + p.progressSeconds, 0);
    return {
      episodesWatched,
      minutesStreamed: Math.round(totalSeconds / 60),
      watchlistCount: Object.keys(watchlist).length,
      listsCount: customLists.length,
    };
  }, [progressMap, watchlist, customLists]);

  if (!isOpen) return null;

  const activeAvatar = getCharacterAvatar(avatarDraft);

  const handleSelectAvatar = async (avatarId: string) => {
    setAvatarDraft(avatarId);
    await updatePreferences({ avatarKey: avatarId });
    setSavedNotice('Avatar saved as profile picture.');
    setTimeout(() => setSavedNotice(''), 2000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await updatePreferences({ displayName: nameDraft, avatarKey: avatarDraft });
    setSavedNotice('Profile saved.');
    setTimeout(() => setSavedNotice(''), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center p-4 sm:pt-10 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="User profile"
    >
      <div
        className="w-full max-w-2xl bg-[#111022] border border-white/15 rounded-2xl overflow-hidden shadow-2xl my-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-lg font-display font-bold text-white">Profile</h2>
            <p className="text-xs text-zinc-400">
              {user
                ? 'Synced with your Google account across devices'
                : 'Sign in with Google to sync your avatar, watchlist, and progress'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile modal"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Selected Character Avatar & Google Account Strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-[#08070F] border border-white/[0.08]">
            <div className="flex items-center gap-4 min-w-0">
              <img
                src={activeAvatar.src}
                alt={`${activeAvatar.name} (${activeAvatar.title})`}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border-2 border-[#A855F7] shrink-0"
              />
              <div className="min-w-0">
                <p className="text-base font-display font-bold text-white truncate">
                  {user ? user.displayName || preferences.displayName : preferences.displayName}
                </p>
                <p className="text-xs text-[#A855F7] font-medium truncate">
                  {activeAvatar.name} · {activeAvatar.title}
                </p>
                <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                  {user ? user.email : 'Guest Session (Local Storage)'}
                </p>
              </div>
            </div>

            {user ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isAdmin && onOpenStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenStudio();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Open Studio</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await signOutUser();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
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

          {user && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#08070F] border border-white/[0.08]">
              <div className="min-w-0">
                <span className="text-[11px] text-zinc-400 mr-2">Account UID:</span>
                <span className="text-[11px] font-mono text-zinc-200 break-all">{user.uid}</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(user.uid);
                    setCopiedUid(true);
                    setTimeout(() => setCopiedUid(false), 2000);
                  } catch {
                    // Ignore clipboard error
                  }
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A855F7] hover:text-[#C084FC] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedUid ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedUid ? 'Copied' : 'Copy UID'}</span>
              </button>
            </div>
          )}

          {authError && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg p-3.5 space-y-2">
              <p className="leading-relaxed">{authError}</p>
              {authError.includes('unauthorized-domain') && typeof window !== 'undefined' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[11px] text-rose-200 break-all">
                    {window.location.hostname}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(window.location.hostname);
                        setCopiedDomain(true);
                        setTimeout(() => setCopiedDomain(false), 2000);
                      } catch {
                        // Ignore clipboard error
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedDomain ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedDomain ? 'Copied' : 'Copy Domain'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Watchlist', value: stats.watchlistCount },
              { label: 'Watched Eps', value: stats.episodesWatched },
              { label: 'Minutes', value: stats.minutesStreamed },
              { label: 'Collections', value: stats.listsCount },
            ].map((st) => (
              <div
                key={st.label}
                className="bg-[#08070F] border border-white/[0.08] rounded-xl p-3.5"
              >
                <p className="text-[11px] text-zinc-400">{st.label}</p>
                <p className="mt-1 text-xl font-display font-bold text-white font-mono tabular-nums">
                  {st.value}
                </p>
              </div>
            ))}
          </div>

          {/* Profile Details & 10 Anime Character Avatars */}
          <form onSubmit={handleSaveProfile} className="space-y-5">
            <div className="space-y-1.5">
              <label htmlFor="profile-display-name" className="text-xs font-medium text-zinc-300 block">
                Display Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                maxLength={50}
                required
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#08070F] border border-white/10 text-sm text-white focus:outline-none focus:border-[#A855F7]"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">
                  Anime Character Avatar
                </span>
                <span className="text-[11px] text-zinc-400">
                  10 characters available
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {CHARACTER_AVATARS.map((av) => {
                  const isSelected = activeAvatar.id === av.id;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => void handleSelectAvatar(av.id)}
                      aria-pressed={isSelected}
                      className={`group relative flex flex-col items-center p-2 rounded-xl border text-center transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#7C3AED]/12 border-[#A855F7] shadow-[0_0_0_1px_rgba(244,117,33,0.4)]'
                          : 'bg-[#08070F] border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      <div className="relative w-full aspect-square rounded-lg overflow-hidden bg-zinc-900">
                        <img
                          src={av.src}
                          alt={`${av.name} - ${av.title}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                        {isSelected && (
                          <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#7C3AED] text-white flex items-center justify-center shadow">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <span
                        className={`mt-1.5 text-xs font-semibold truncate w-full ${
                          isSelected ? 'text-white' : 'text-zinc-200'
                        }`}
                      >
                        {av.name}
                      </span>
                      <span className="text-[10px] text-zinc-400 truncate w-full">
                        {av.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[#A855F7] min-h-[16px]">
                {savedNotice}
              </span>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#9333EA] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Save Profile
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

