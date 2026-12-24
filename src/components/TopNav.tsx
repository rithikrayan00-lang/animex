import React from 'react';
import { Home, LogIn, Menu, Moon, Search, Sun, UserPlus, X } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { getCharacterAvatar } from '../data/characterAvatars';

export type NavTab =
  | 'discover'
  | 'browse'
  | 'genres'
  | 'simulcasts'
  | 'watchlist'
  | 'settings'
  | 'studio';

interface TopNavProps {
  activeTab: NavTab;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onNavigate: (tab: NavTab) => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'discover', label: 'Home' },
  { id: 'browse', label: 'Browse' },
  { id: 'genres', label: 'Genre' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'settings', label: 'Settings' },
];

export const AnimexCrest: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="animexCrestGrad" x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
        <stop stopColor="#C084FC" />
        <stop offset="0.55" stopColor="#8B5CF6" />
        <stop offset="1" stopColor="#6D28D9" />
      </linearGradient>
    </defs>
    <path
      d="M7 6L15 11.5L20 7L25 11.5L33 6L30.5 22L20 35L9.5 22L7 6Z"
      fill="url(#animexCrestGrad)"
      fillOpacity="0.22"
      stroke="url(#animexCrestGrad)"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path
      d="M13 17.5L18.2 20.5L14 22.8L13 17.5ZM27 17.5L21.8 20.5L26 22.8L27 17.5Z"
      fill="#C084FC"
    />
    <path
      d="M16.5 27.5L20 30L23.5 27.5"
      stroke="#E9D5FF"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  theme,
  onToggleTheme,
  onNavigate,
  onOpenSearch,
  onOpenProfile,
}) => {
  const { user, signingIn, signInWithGoogle, preferences, isAdmin } = useAppState();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const activeAvatar = getCharacterAvatar(preferences.avatarKey);

  const visibleNavItems = React.useMemo(
    () => (isAdmin ? [...NAV_ITEMS, { id: 'studio' as NavTab, label: 'Studio' }] : NAV_ITEMS),
    [isAdmin]
  );

  const handleNavClick = (tab: NavTab) => {
    onNavigate(tab);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#08070F]/92 backdrop-blur-xl border-b border-purple-200/70 dark:border-purple-500/15 transition-colors">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-4 lg:gap-6">
        {/* Zone 1: Brand Emblem + Wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('discover')}
          className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A855F7] rounded-lg"
        >
          <AnimexCrest className="w-8 h-8 shrink-0" />
          <span className="text-[22px] font-display font-extrabold tracking-tight text-zinc-900 dark:text-white">
            ANIME<span className="text-[#8B5CF6] dark:text-[#A855F7]">X</span>
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation tabs */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-1.5 text-sm font-semibold"
        >
          {visibleNavItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A855F7] ${
                  isActive
                    ? 'animex-gradient-btn text-white'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-purple-500/10'
                }`}
              >
                {item.id === 'discover' && isActive && <Home className="w-3.5 h-3.5" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Search Bar + Theme Toggle + Auth Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex items-center gap-2.5 px-3 sm:px-3.5 py-2 sm:w-52 lg:w-60 rounded-lg bg-purple-50 dark:bg-[#141226] hover:bg-purple-100/80 dark:hover:bg-[#1B1835] border border-purple-200 dark:border-purple-500/20 text-sm text-zinc-500 dark:text-zinc-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A855F7]"
          >
            <Search className="w-4 h-4 text-[#8B5CF6] dark:text-[#A855F7] shrink-0" />
            <span className="hidden sm:inline truncate">Search anime...</span>
          </button>

          <button
            type="button"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={onToggleTheme}
            className="p-2 rounded-lg text-amber-500 dark:text-[#FACC15] hover:bg-purple-500/10 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#A855F7]"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5 text-[#7C3AED]" />}
          </button>

          {user ? (
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-lg bg-purple-50 dark:bg-[#141226] hover:bg-purple-100 dark:hover:bg-[#1D1A38] border border-purple-200 dark:border-purple-500/30 text-sm font-semibold text-zinc-900 dark:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A855F7]"
            >
              <img
                src={activeAvatar.src}
                alt={`${activeAvatar.name} profile picture`}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover border border-[#A855F7]/80 shrink-0"
              />
              <span className="hidden sm:inline max-w-[110px] truncate">
                {user.displayName?.split(' ')[0] || preferences.displayName}
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={signingIn}
                onClick={signInWithGoogle}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-transparent hover:bg-purple-500/10 border border-purple-300 dark:border-white/20 text-zinc-800 dark:text-zinc-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Login</span>
              </button>
              <button
                type="button"
                disabled={signingIn}
                onClick={signInWithGoogle}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg animex-gradient-btn disabled:opacity-60 text-white text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A855F7]"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{signingIn ? 'Signing in...' : 'Sign Up'}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden p-2 rounded-lg text-zinc-700 dark:text-zinc-200 hover:bg-purple-500/10 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-purple-200 dark:border-purple-500/15 bg-white dark:bg-[#111022] px-4 py-3 space-y-1">
          {visibleNavItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                  isActive
                    ? 'animex-gradient-btn text-white'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-purple-500/10 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenProfile();
            }}
            className="w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-purple-500/10"
          >
            {user ? 'Profile & Avatars' : 'Guest Preferences'}
          </button>
        </div>
      )}
    </header>
  );
};
