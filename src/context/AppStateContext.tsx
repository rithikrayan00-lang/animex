import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
} from '../lib/firebase';
import {
  AdminUserRecord,
  AnimeRating,
  CustomList,
  EpisodeComment,
  EpisodeProgress,
  StudioBannerConfig,
  StudioCatalogOverride,
  UserPreferences,
  WatchlistEntry,
  WatchlistStatus,
} from '../types/anime';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'rithikrayan00@gmail.com';

const LOCAL_STORAGE_KEY = 'akari_streaming_state_v1';

const DEFAULT_PREFERENCES: UserPreferences = {
  displayName: 'Guest Viewer',
  avatarKey: 'shrine-maiden',
  preferredAudio: 'sub',
  preferredSubtitle: 'en',
  autoplayNext: true,
  autoSkipIntro: false,
  matureContent: true,
};

interface LocalPersistedState {
  preferences: UserPreferences;
  watchlist: Record<string, WatchlistEntry>;
  customLists: CustomList[];
  progress: Record<string, EpisodeProgress>;
  reminders: string[];
  localComments: EpisodeComment[];
  localLikedCommentIds: string[];
  localRatings: Record<string, AnimeRating>;
}

const FAKE_DEMO_ANIME_IDS = new Set([
  'crimson-blade',
  'neon-drifter',
  'starlight-symphony',
  'abyssal-alchemy',
  'court-ace',
  'phantom-detective',
  'orbital-valkyrie',
  'matcha-atelier',
  'chronos-rift',
  'crimson-blade-movie',
]);

const FAKE_DEMO_EPISODE_IDS = new Set(['cb-s1-e1', 'nd-s1-e1']);
const FAKE_DEMO_LIST_IDS = new Set(['weekend-binge']);
const FAKE_DEMO_COMMENT_IDS = new Set(['seed-c-1', 'seed-c-2']);

const INITIAL_LOCAL_STATE: LocalPersistedState = {
  preferences: DEFAULT_PREFERENCES,
  watchlist: {},
  customLists: [],
  progress: {},
  reminders: [],
  localComments: [],
  localLikedCommentIds: [],
  localRatings: {},
};

function readLocalState(): LocalPersistedState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return INITIAL_LOCAL_STATE;
    const parsed = JSON.parse(raw) as Partial<LocalPersistedState>;

    const cleanWatchlist: Record<string, WatchlistEntry> = {};
    for (const [key, entry] of Object.entries(parsed.watchlist || {})) {
      if (!FAKE_DEMO_ANIME_IDS.has(key) && !FAKE_DEMO_ANIME_IDS.has(entry.animeId)) {
        cleanWatchlist[key] = entry;
      }
    }

    const cleanLists: CustomList[] = (parsed.customLists || [])
      .filter((list) => !FAKE_DEMO_LIST_IDS.has(list.id))
      .map((list) => ({
        ...list,
        animeIds: (list.animeIds || []).filter((id) => !FAKE_DEMO_ANIME_IDS.has(id)),
      }));

    const cleanProgress: Record<string, EpisodeProgress> = {};
    for (const [key, entry] of Object.entries(parsed.progress || {})) {
      if (
        !FAKE_DEMO_EPISODE_IDS.has(key) &&
        !FAKE_DEMO_ANIME_IDS.has(entry.animeId)
      ) {
        cleanProgress[key] = entry;
      }
    }

    const cleanRatings: Record<string, AnimeRating> = {};
    for (const [key, entry] of Object.entries(parsed.localRatings || {})) {
      if (!FAKE_DEMO_ANIME_IDS.has(key) && !FAKE_DEMO_ANIME_IDS.has(entry.animeId)) {
        cleanRatings[key] = entry;
      }
    }

    return {
      ...INITIAL_LOCAL_STATE,
      preferences: { ...DEFAULT_PREFERENCES, ...(parsed.preferences || {}) },
      watchlist: cleanWatchlist,
      customLists: cleanLists,
      progress: cleanProgress,
      reminders: (parsed.reminders || []).filter((id) => !FAKE_DEMO_ANIME_IDS.has(id)),
      localComments: (parsed.localComments || []).filter(
        (c) =>
          !FAKE_DEMO_COMMENT_IDS.has(c.id) && !FAKE_DEMO_ANIME_IDS.has(c.animeId)
      ),
      localLikedCommentIds: (parsed.localLikedCommentIds || []).filter(
        (id) => !FAKE_DEMO_COMMENT_IDS.has(id)
      ),
      localRatings: cleanRatings,
    };
  } catch {
    return INITIAL_LOCAL_STATE;
  }
}

interface AppStateContextValue {
  user: User | null;
  authReady: boolean;
  authError: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  preferences: UserPreferences;
  updatePreferences: (partial: Partial<UserPreferences>) => Promise<void>;
  watchlist: Record<string, WatchlistEntry>;
  toggleWatchlist: (animeId: string, status?: WatchlistStatus) => Promise<void>;
  updateWatchlistStatus: (animeId: string, status: WatchlistStatus) => Promise<void>;
  toggleFavorite: (animeId: string) => Promise<void>;
  customLists: CustomList[];
  createCustomList: (name: string, description: string, initialAnimeId?: string) => Promise<void>;
  toggleAnimeInCustomList: (listId: string, animeId: string) => Promise<void>;
  deleteCustomList: (listId: string) => Promise<void>;
  progressMap: Record<string, EpisodeProgress>;
  saveEpisodeProgress: (entry: Omit<EpisodeProgress, 'updatedAtMs'>) => Promise<void>;
  removeEpisodeProgress: (episodeId: string) => Promise<void>;
  clearAllHistory: () => Promise<void>;
  reminders: string[];
  toggleReminder: (animeId: string) => Promise<void>;
  subscribeEpisodeComments: (
    animeId: string,
    episodeId: string,
    onData: (comments: EpisodeComment[]) => void
  ) => () => void;
  postComment: (
    animeId: string,
    episodeId: string,
    body: string,
    isSpoiler: boolean,
    timestampSec: number
  ) => Promise<void>;
  editComment: (commentId: string, body: string, isSpoiler: boolean) => Promise<void>;
  deleteComment: (commentId: string) => Promise<void>;
  toggleCommentLike: (commentId: string, currentlyLiked: boolean) => Promise<void>;
  subscribeAnimeRatings: (
    animeId: string,
    onData: (ratings: AnimeRating[]) => void
  ) => () => void;
  submitAnimeRating: (animeId: string, score: number, review: string) => Promise<void>;
  isAdmin: boolean;
  isBootstrappedAdmin: boolean;
  adminLoading: boolean;
  adminUsers: AdminUserRecord[];
  studioBanner: StudioBannerConfig | null;
  studioOverrides: Record<string, StudioCatalogOverride>;
  saveStudioBanner: (input: { title: string; message: string; active: boolean }) => Promise<void>;
  clearStudioBanner: () => Promise<void>;
  saveStudioOverride: (input: {
    animeId: string;
    title: string;
    posterUrl?: string;
    bannerUrl?: string;
    featured: boolean;
    hidden: boolean;
    studioNote?: string;
    officialStreamSite?: string;
    officialStreamUrl?: string;
  }) => Promise<void>;
  deleteStudioOverride: (animeId: string) => Promise<void>;
  addAdminUser: (uid: string, email: string) => Promise<void>;
  removeAdminUser: (uid: string) => Promise<void>;
  fetchRecentModerationData: () => Promise<{
    comments: EpisodeComment[];
    ratings: AnimeRating[];
  }>;
  deleteAnimeRating: (ratingId: string) => Promise<void>;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [localState, setLocalState] = useState<LocalPersistedState>(() => readLocalState());

  // Cloud-synced mirrors when authenticated
  const [cloudPrefs, setCloudPrefs] = useState<UserPreferences | null>(null);
  const [cloudWatchlist, setCloudWatchlist] = useState<Record<string, WatchlistEntry>>({});
  const [cloudLists, setCloudLists] = useState<CustomList[]>([]);
  const [cloudProgress, setCloudProgress] = useState<Record<string, EpisodeProgress>>({});
  const [cloudReminders, setCloudReminders] = useState<string[]>([]);

  // Admin & Studio state
  const [isAdminDocPresent, setIsAdminDocPresent] = useState(false);
  const [adminLoading, setAdminLoading] = useState(true);
  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);
  const [studioBanner, setStudioBanner] = useState<StudioBannerConfig | null>(null);
  const [studioOverrides, setStudioOverrides] = useState<Record<string, StudioCatalogOverride>>({});

  // Persist guest state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localState));
    } catch {
      // Ignore storage quota errors
    }
  }, [localState]);

  // Listen to Firebase Auth state and ensure /users/{uid} profile doc exists
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser && nextUser.emailVerified && nextUser.email) {
        const userRef = doc(db, 'users', nextUser.uid);
        try {
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            const initialPrefs: UserPreferences = {
              displayName: (nextUser.displayName || nextUser.email.split('@')[0] || 'Anime Fan').slice(0, 50),
              avatarKey: localState.preferences.avatarKey || 'shrine-maiden',
              preferredAudio: localState.preferences.preferredAudio,
              preferredSubtitle: localState.preferences.preferredSubtitle,
              autoplayNext: localState.preferences.autoplayNext,
              autoSkipIntro: localState.preferences.autoSkipIntro,
              matureContent: localState.preferences.matureContent,
            };
            await setDoc(userRef, {
              uid: nextUser.uid,
              email: nextUser.email,
              ...initialPrefs,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.error('Failed to sync user profile:', err);
        }
      } else {
        setCloudPrefs(null);
        setCloudWatchlist({});
        setCloudLists([]);
        setCloudProgress({});
        setCloudReminders([]);
      }
    });
    return () => unsub();
  }, []);

  // Attach private Firestore listeners strictly when user is authenticated & verified
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    const uid = user.uid;
    const unsubs: (() => void)[] = [];

    const userPath = `users/${uid}`;
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            setCloudPrefs({
              displayName: String(d.displayName || 'Viewer'),
              avatarKey: String(d.avatarKey || 'shrine-maiden'),
              preferredAudio: d.preferredAudio === 'dub' ? 'dub' : 'sub',
              preferredSubtitle: d.preferredSubtitle || 'en',
              autoplayNext: Boolean(d.autoplayNext),
              autoSkipIntro: Boolean(d.autoSkipIntro),
              matureContent: Boolean(d.matureContent),
            });
          }
        },
        (error) => handleFirestoreError(error, OperationType.GET, userPath)
      )
    );

    const wlPath = `users/${uid}/watchlist`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'watchlist'), where('userId', '==', uid)),
        (snap) => {
          const map: Record<string, WatchlistEntry> = {};
          snap.forEach((docSnap) => {
            const d = docSnap.data();
            map[docSnap.id] = {
              animeId: String(d.animeId),
              status: d.status as WatchlistStatus,
              isFavorite: Boolean(d.isFavorite),
              addedAtMs: d.addedAt?.toMillis?.() || Date.now(),
              updatedAtMs: d.updatedAt?.toMillis?.() || Date.now(),
            };
          });
          setCloudWatchlist(map);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, wlPath)
      )
    );

    const listsPath = `users/${uid}/customLists`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'customLists'), where('userId', '==', uid)),
        (snap) => {
          const items: CustomList[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data();
            items.push({
              id: docSnap.id,
              name: String(d.name),
              description: String(d.description || ''),
              animeIds: Array.isArray(d.animeIds) ? d.animeIds.map(String) : [],
              createdAtMs: d.createdAt?.toMillis?.() || Date.now(),
              updatedAtMs: d.updatedAt?.toMillis?.() || Date.now(),
            });
          });
          setCloudLists(items.sort((a, b) => b.updatedAtMs - a.updatedAtMs));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, listsPath)
      )
    );

    const progPath = `users/${uid}/progress`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'progress'), where('userId', '==', uid)),
        (snap) => {
          const map: Record<string, EpisodeProgress> = {};
          snap.forEach((docSnap) => {
            const d = docSnap.data();
            map[docSnap.id] = {
              animeId: String(d.animeId),
              episodeId: String(d.episodeId),
              seasonNumber: Number(d.seasonNumber),
              episodeNumber: Number(d.episodeNumber),
              progressSeconds: Number(d.progressSeconds),
              durationSeconds: Number(d.durationSeconds),
              completed: Boolean(d.completed),
              updatedAtMs: d.updatedAt?.toMillis?.() || Date.now(),
            };
          });
          setCloudProgress(map);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, progPath)
      )
    );

    const remPath = `users/${uid}/reminders`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'reminders'), where('userId', '==', uid)),
        (snap) => {
          const ids: string[] = [];
          snap.forEach((docSnap) => ids.push(docSnap.id));
          setCloudReminders(ids);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, remPath)
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user]);

  const isBootstrappedAdmin = Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
  );

  // Verify admin role membership via /admins/{uid} when authenticated & verified
  useEffect(() => {
    if (!authReady) {
      setAdminLoading(true);
      return;
    }
    if (!user || !user.emailVerified) {
      setIsAdminDocPresent(false);
      setAdminUsers([]);
      setAdminLoading(false);
      return;
    }

    setAdminLoading(true);
    const adminDocRef = doc(db, 'admins', user.uid);
    const unsub = onSnapshot(
      adminDocRef,
      (snap) => {
        setIsAdminDocPresent(snap.exists());
        if (!isBootstrappedAdmin) {
          if (snap.exists()) {
            const d = snap.data();
            setAdminUsers([
              {
                uid: String(d.uid || snap.id),
                email: String(d.email || ''),
                role: 'admin',
                addedBy: String(d.addedBy || ''),
                createdAtMs: d.createdAt?.toMillis?.() || Date.now(),
                updatedAtMs: d.updatedAt?.toMillis?.() || Date.now(),
              },
            ]);
          } else {
            setAdminUsers([]);
          }
        }
        setAdminLoading(false);
      },
      () => {
        setIsAdminDocPresent(false);
        setAdminLoading(false);
      }
    );

    return () => unsub();
  }, [authReady, user, isBootstrappedAdmin]);

  const isAdmin = isBootstrappedAdmin || isAdminDocPresent;

  // Bootstrapped admin can list all Studio admin roster records
  useEffect(() => {
    if (!authReady || !isBootstrappedAdmin) return;
    const unsub = onSnapshot(
      collection(db, 'admins'),
      (snap) => {
        const list: AdminUserRecord[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            uid: String(d.uid || docSnap.id),
            email: String(d.email || ''),
            role: 'admin',
            addedBy: String(d.addedBy || ''),
            createdAtMs: d.createdAt?.toMillis?.() || Date.now(),
            updatedAtMs: d.updatedAt?.toMillis?.() || Date.now(),
          });
        });
        setAdminUsers(list.sort((a, b) => a.email.localeCompare(b.email)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'admins')
    );
    return () => unsub();
  }, [authReady, isBootstrappedAdmin]);

  // Public Studio config (broadcast banner) and catalog overrides
  useEffect(() => {
    const unsubBanner = onSnapshot(
      doc(db, 'studioConfig', 'banner'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setStudioBanner({
            configId: String(d.configId || 'banner'),
            title: String(d.title || ''),
            message: String(d.message || ''),
            active: Boolean(d.active),
            updatedBy: String(d.updatedBy || ''),
            updatedAtMs: d.updatedAt?.toMillis?.() || Date.now(),
          });
        } else {
          setStudioBanner(null);
        }
      },
      () => {
        // Keep current banner state on transient read failure
      }
    );

    const unsubCatalog = onSnapshot(
      collection(db, 'studioCatalog'),
      (snap) => {
        const map: Record<string, StudioCatalogOverride> = {};
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          map[docSnap.id] = {
            animeId: String(d.animeId || docSnap.id),
            title: String(d.title || ''),
            posterUrl: String(d.posterUrl || ''),
            bannerUrl: String(d.bannerUrl || ''),
            featured: Boolean(d.featured),
            hidden: Boolean(d.hidden),
            studioNote: String(d.studioNote || ''),
            officialStreamSite: String(d.officialStreamSite || ''),
            officialStreamUrl: String(d.officialStreamUrl || ''),
            updatedBy: String(d.updatedBy || ''),
            createdAtMs: d.createdAt?.toMillis?.() || Date.now(),
            updatedAtMs: d.updatedAt?.toMillis?.() || Date.now(),
          };
        });
        setStudioOverrides(map);
      },
      () => {
        // Keep current catalog overrides on transient read failure
      }
    );

    return () => {
      unsubBanner();
      unsubCatalog();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError(
          `auth/unauthorized-domain: Add "${host}" to Firebase Console -> Authentication -> Settings -> Authorized domains.`
        );
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.'
        );
        return;
      }
      if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Google Sign-In is disabled in this Firebase project. Enable Google under Authentication -> Sign-in method.'
        );
        return;
      }
      if (code === 'auth/network-request-failed') {
        setAuthError(
          'Network error while connecting to Google Sign-In. Check your connection and try again.'
        );
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const isCloudUser = Boolean(user && user.emailVerified);

  const preferences = useMemo(
    () => (isCloudUser && cloudPrefs ? cloudPrefs : localState.preferences),
    [isCloudUser, cloudPrefs, localState.preferences]
  );

  const watchlist = useMemo(
    () => (isCloudUser ? cloudWatchlist : localState.watchlist),
    [isCloudUser, cloudWatchlist, localState.watchlist]
  );

  const customLists = useMemo(
    () => (isCloudUser ? cloudLists : localState.customLists),
    [isCloudUser, cloudLists, localState.customLists]
  );

  const progressMap = useMemo(
    () => (isCloudUser ? cloudProgress : localState.progress),
    [isCloudUser, cloudProgress, localState.progress]
  );

  const reminders = useMemo(
    () => (isCloudUser ? cloudReminders : localState.reminders),
    [isCloudUser, cloudReminders, localState.reminders]
  );

  const updatePreferences = useCallback(
    async (partial: Partial<UserPreferences>) => {
      if (isCloudUser && user) {
        const path = `users/${user.uid}`;
        const sanitized: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (partial.displayName !== undefined) {
          sanitized.displayName = partial.displayName.trim().slice(0, 50) || 'Viewer';
        }
        if (partial.avatarKey !== undefined) {
          sanitized.avatarKey = partial.avatarKey.slice(0, 40);
        }
        if (partial.preferredAudio !== undefined) {
          sanitized.preferredAudio = partial.preferredAudio;
        }
        if (partial.preferredSubtitle !== undefined) {
          sanitized.preferredSubtitle = partial.preferredSubtitle;
        }
        if (partial.autoplayNext !== undefined) {
          sanitized.autoplayNext = partial.autoplayNext;
        }
        if (partial.autoSkipIntro !== undefined) {
          sanitized.autoSkipIntro = partial.autoSkipIntro;
        }
        if (partial.matureContent !== undefined) {
          sanitized.matureContent = partial.matureContent;
        }
        try {
          await updateDoc(doc(db, 'users', user.uid), sanitized);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        setLocalState((prev) => ({
          ...prev,
          preferences: { ...prev.preferences, ...partial },
        }));
      }
    },
    [isCloudUser, user]
  );

  const toggleWatchlist = useCallback(
    async (animeId: string, status: WatchlistStatus = 'watching') => {
      const exists = Boolean(watchlist[animeId]);
      if (isCloudUser && user) {
        const path = `users/${user.uid}/watchlist/${animeId}`;
        const ref = doc(db, 'users', user.uid, 'watchlist', animeId);
        try {
          if (exists) {
            await deleteDoc(ref);
          } else {
            await setDoc(ref, {
              userId: user.uid,
              animeId,
              status,
              isFavorite: false,
              addedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, exists ? OperationType.DELETE : OperationType.CREATE, path);
        }
      } else {
        setLocalState((prev) => {
          const next = { ...prev.watchlist };
          if (next[animeId]) {
            delete next[animeId];
          } else {
            const now = Date.now();
            next[animeId] = {
              animeId,
              status,
              isFavorite: false,
              addedAtMs: now,
              updatedAtMs: now,
            };
          }
          return { ...prev, watchlist: next };
        });
      }
    },
    [watchlist, isCloudUser, user]
  );

  const updateWatchlistStatus = useCallback(
    async (animeId: string, status: WatchlistStatus) => {
      if (isCloudUser && user) {
        const path = `users/${user.uid}/watchlist/${animeId}`;
        const ref = doc(db, 'users', user.uid, 'watchlist', animeId);
        try {
          if (watchlist[animeId]) {
            await updateDoc(ref, { status, updatedAt: serverTimestamp() });
          } else {
            await setDoc(ref, {
              userId: user.uid,
              animeId,
              status,
              isFavorite: false,
              addedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      } else {
        setLocalState((prev) => {
          const existing = prev.watchlist[animeId];
          const now = Date.now();
          return {
            ...prev,
            watchlist: {
              ...prev.watchlist,
              [animeId]: existing
                ? { ...existing, status, updatedAtMs: now }
                : { animeId, status, isFavorite: false, addedAtMs: now, updatedAtMs: now },
            },
          };
        });
      }
    },
    [watchlist, isCloudUser, user]
  );

  const toggleFavorite = useCallback(
    async (animeId: string) => {
      const current = watchlist[animeId];
      const nextFav = !(current?.isFavorite ?? false);
      if (isCloudUser && user) {
        const path = `users/${user.uid}/watchlist/${animeId}`;
        const ref = doc(db, 'users', user.uid, 'watchlist', animeId);
        try {
          if (current) {
            await updateDoc(ref, { isFavorite: nextFav, updatedAt: serverTimestamp() });
          } else {
            await setDoc(ref, {
              userId: user.uid,
              animeId,
              status: 'watching',
              isFavorite: true,
              addedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      } else {
        setLocalState((prev) => {
          const existing = prev.watchlist[animeId];
          const now = Date.now();
          return {
            ...prev,
            watchlist: {
              ...prev.watchlist,
              [animeId]: existing
                ? { ...existing, isFavorite: nextFav, updatedAtMs: now }
                : { animeId, status: 'watching', isFavorite: true, addedAtMs: now, updatedAtMs: now },
            },
          };
        });
      }
    },
    [watchlist, isCloudUser, user]
  );

  const createCustomList = useCallback(
    async (name: string, description: string, initialAnimeId?: string) => {
      const cleanName = name.trim().slice(0, 60);
      if (!cleanName) return;
      const cleanDesc = description.trim().slice(0, 200);
      const listId = `list_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const animeIds = initialAnimeId ? [initialAnimeId] : [];

      if (isCloudUser && user) {
        const path = `users/${user.uid}/customLists/${listId}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'customLists', listId), {
            userId: user.uid,
            name: cleanName,
            description: cleanDesc,
            animeIds,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        const now = Date.now();
        setLocalState((prev) => ({
          ...prev,
          customLists: [
            {
              id: listId,
              name: cleanName,
              description: cleanDesc,
              animeIds,
              createdAtMs: now,
              updatedAtMs: now,
            },
            ...prev.customLists,
          ],
        }));
      }
    },
    [isCloudUser, user]
  );

  const toggleAnimeInCustomList = useCallback(
    async (listId: string, animeId: string) => {
      const target = customLists.find((l) => l.id === listId);
      if (!target) return;
      const exists = target.animeIds.includes(animeId);
      const nextIds = exists
        ? target.animeIds.filter((id) => id !== animeId)
        : [...target.animeIds.slice(0, 49), animeId];

      if (isCloudUser && user) {
        const path = `users/${user.uid}/customLists/${listId}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'customLists', listId), {
            animeIds: nextIds,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        setLocalState((prev) => ({
          ...prev,
          customLists: prev.customLists.map((l) =>
            l.id === listId ? { ...l, animeIds: nextIds, updatedAtMs: Date.now() } : l
          ),
        }));
      }
    },
    [customLists, isCloudUser, user]
  );

  const deleteCustomList = useCallback(
    async (listId: string) => {
      if (isCloudUser && user) {
        const path = `users/${user.uid}/customLists/${listId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'customLists', listId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        setLocalState((prev) => ({
          ...prev,
          customLists: prev.customLists.filter((l) => l.id !== listId),
        }));
      }
    },
    [isCloudUser, user]
  );

  const saveEpisodeProgress = useCallback(
    async (entry: Omit<EpisodeProgress, 'updatedAtMs'>) => {
      if (isCloudUser && user) {
        const path = `users/${user.uid}/progress/${entry.episodeId}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'progress', entry.episodeId), {
            userId: user.uid,
            animeId: entry.animeId,
            episodeId: entry.episodeId,
            seasonNumber: entry.seasonNumber,
            episodeNumber: entry.episodeNumber,
            progressSeconds: Math.round(entry.progressSeconds),
            durationSeconds: Math.max(1, Math.round(entry.durationSeconds)),
            completed: entry.completed,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      } else {
        setLocalState((prev) => ({
          ...prev,
          progress: {
            ...prev.progress,
            [entry.episodeId]: { ...entry, updatedAtMs: Date.now() },
          },
        }));
      }
    },
    [isCloudUser, user]
  );

  const removeEpisodeProgress = useCallback(
    async (episodeId: string) => {
      if (isCloudUser && user) {
        const path = `users/${user.uid}/progress/${episodeId}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'progress', episodeId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        setLocalState((prev) => {
          const next = { ...prev.progress };
          delete next[episodeId];
          return { ...prev, progress: next };
        });
      }
    },
    [isCloudUser, user]
  );

  const clearAllHistory = useCallback(async () => {
    if (isCloudUser && user) {
      const keys = Object.keys(progressMap);
      await Promise.all(
        keys.map((epId) =>
          deleteDoc(doc(db, 'users', user.uid, 'progress', epId)).catch((err) =>
            handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/progress/${epId}`)
          )
        )
      );
    } else {
      setLocalState((prev) => ({ ...prev, progress: {} }));
    }
  }, [isCloudUser, user, progressMap]);

  const toggleReminder = useCallback(
    async (animeId: string) => {
      const exists = reminders.includes(animeId);
      if (isCloudUser && user) {
        const path = `users/${user.uid}/reminders/${animeId}`;
        const ref = doc(db, 'users', user.uid, 'reminders', animeId);
        try {
          if (exists) {
            await deleteDoc(ref);
          } else {
            await setDoc(ref, {
              userId: user.uid,
              animeId,
              createdAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, exists ? OperationType.DELETE : OperationType.CREATE, path);
        }
      } else {
        setLocalState((prev) => ({
          ...prev,
          reminders: exists
            ? prev.reminders.filter((id) => id !== animeId)
            : [...prev.reminders, animeId],
        }));
      }
    },
    [reminders, isCloudUser, user]
  );

  const subscribeEpisodeComments = useCallback(
    (animeId: string, episodeId: string, onData: (comments: EpisodeComment[]) => void) => {
      const path = 'animeComments';
      const q = query(
        collection(db, path),
        where('episodeId', '==', episodeId)
      );

      let latestCloud: EpisodeComment[] = [];
      let cloudLikesMap: Record<string, { count: number; likedByMe: boolean }> = {};

      const emitMerged = () => {
        const enrichedCloud = latestCloud.map((c) => {
          const cloudLike = cloudLikesMap[c.id];
          const localLiked = localState.localLikedCommentIds.includes(c.id);
          return {
            ...c,
            likeCount: cloudLike ? cloudLike.count : c.likeCount || 0,
            likedByMe: cloudLike ? cloudLike.likedByMe : localLiked,
          };
        });
        const localForEp = localState.localComments
          .filter((c) => c.animeId === animeId && c.episodeId === episodeId)
          .map((c) => ({
            ...c,
            likedByMe: localState.localLikedCommentIds.includes(c.id),
            likeCount: (c.likeCount || 0) + (localState.localLikedCommentIds.includes(c.id) ? 1 : 0),
          }));
        const merged = [...enrichedCloud, ...localForEp].sort(
          (a, b) => b.createdAtMs - a.createdAtMs
        );
        onData(merged);
      };

      const unsub = onSnapshot(
        q,
        (snap) => {
          const items: EpisodeComment[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data();
            items.push({
              id: docSnap.id,
              authorId: String(d.authorId),
              authorName: String(d.authorName),
              authorAvatar: String(d.authorAvatar),
              animeId: String(d.animeId),
              episodeId: String(d.episodeId),
              body: String(d.body),
              isSpoiler: Boolean(d.isSpoiler),
              timestampSec: Number(d.timestampSec || 0),
              createdAtMs: d.createdAt?.toMillis?.() || Date.now(),
              likeCount: 0,
              likedByMe: false,
            });
          });
          latestCloud = items;
          emitMerged();

          // Fetch Firestore upvote counts from /animeComments/{commentId}/likes
          const uid = auth.currentUser?.uid;
          void Promise.all(
            items.map(async (c) => {
              try {
                const likesSnap = await getDocs(collection(db, 'animeComments', c.id, 'likes'));
                let likedByMe = false;
                if (uid) {
                  likesSnap.forEach((lDoc) => {
                    if (lDoc.id === uid) likedByMe = true;
                  });
                }
                cloudLikesMap[c.id] = { count: likesSnap.size, likedByMe };
              } catch {
                // Keep defaults on transient error
              }
            })
          ).then(() => emitMerged());
        },
        () => {
          emitMerged();
        }
      );

      emitMerged();
      return unsub;
    },
    [localState.localComments, localState.localLikedCommentIds]
  );

  const postComment = useCallback(
    async (
      animeId: string,
      episodeId: string,
      body: string,
      isSpoiler: boolean,
      timestampSec: number
    ) => {
      const cleanBody = body.trim().slice(0, 600);
      if (!cleanBody) return;
      const commentId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      if (isCloudUser && user) {
        const path = `animeComments/${commentId}`;
        try {
          await setDoc(doc(db, 'animeComments', commentId), {
            authorId: user.uid,
            authorName: preferences.displayName.slice(0, 50),
            authorAvatar: preferences.avatarKey.slice(0, 40),
            animeId,
            episodeId,
            body: cleanBody,
            isSpoiler,
            timestampSec: Math.max(0, Math.round(timestampSec)),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      } else {
        setLocalState((prev) => ({
          ...prev,
          localComments: [
            {
              id: commentId,
              authorId: 'guest',
              authorName: prev.preferences.displayName,
              authorAvatar: prev.preferences.avatarKey,
              animeId,
              episodeId,
              body: cleanBody,
              isSpoiler,
              timestampSec: Math.max(0, Math.round(timestampSec)),
              createdAtMs: Date.now(),
              likeCount: 0,
              likedByMe: false,
            },
            ...prev.localComments,
          ],
        }));
      }
    },
    [isCloudUser, user, preferences.displayName, preferences.avatarKey]
  );

  const editComment = useCallback(
    async (commentId: string, body: string, isSpoiler: boolean) => {
      const cleanBody = body.trim().slice(0, 600);
      if (!cleanBody) return;

      if (isCloudUser && user && !commentId.startsWith('seed-')) {
        const path = `animeComments/${commentId}`;
        try {
          await updateDoc(doc(db, 'animeComments', commentId), {
            body: cleanBody,
            isSpoiler,
            updatedAt: serverTimestamp(),
          });
          return;
        } catch (err) {
          // If it was a local guest comment, update locally below
          const existsLocally = localState.localComments.some((c) => c.id === commentId);
          if (!existsLocally) {
            handleFirestoreError(err, OperationType.UPDATE, path);
          }
        }
      }
      setLocalState((prev) => ({
        ...prev,
        localComments: prev.localComments.map((c) =>
          c.id === commentId ? { ...c, body: cleanBody, isSpoiler } : c
        ),
      }));
    },
    [isCloudUser, user, localState.localComments]
  );

  const deleteComment = useCallback(
    async (commentId: string) => {
      if (isCloudUser && user) {
        const path = `animeComments/${commentId}`;
        try {
          await deleteDoc(doc(db, 'animeComments', commentId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        setLocalState((prev) => ({
          ...prev,
          localComments: prev.localComments.filter((c) => c.id !== commentId),
        }));
      }
    },
    [isCloudUser, user]
  );

  const toggleCommentLike = useCallback(
    async (commentId: string, currentlyLiked: boolean) => {
      if (isCloudUser && user && !commentId.startsWith('seed-')) {
        const ref = doc(db, 'animeComments', commentId, 'likes', user.uid);
        try {
          if (currentlyLiked) {
            await deleteDoc(ref);
          } else {
            await setDoc(ref, {
              userId: user.uid,
              commentId,
              createdAt: serverTimestamp(),
            });
          }
        } catch {
          // Local toggle fallback for non-cloud comments
        }
      }
      setLocalState((prev) => ({
        ...prev,
        localLikedCommentIds: currentlyLiked
          ? prev.localLikedCommentIds.filter((id) => id !== commentId)
          : [...prev.localLikedCommentIds, commentId],
      }));
    },
    [isCloudUser, user]
  );

  const subscribeAnimeRatings = useCallback(
    (animeId: string, onData: (ratings: AnimeRating[]) => void) => {
      const path = 'animeRatings';
      const q = query(collection(db, path), where('animeId', '==', animeId));
      const unsub = onSnapshot(
        q,
        (snap) => {
          const list: AnimeRating[] = [];
          snap.forEach((docSnap) => {
            const d = docSnap.data();
            list.push({
              id: docSnap.id,
              userId: String(d.userId),
              userName: String(d.userName),
              animeId: String(d.animeId),
              score: Number(d.score),
              review: String(d.review || ''),
              createdAtMs: d.createdAt?.toMillis?.() || Date.now(),
            });
          });
          onData(list.sort((a, b) => b.createdAtMs - a.createdAtMs));
        },
        () => {
          const localOnly = Object.values(localState.localRatings).filter(
            (r) => r.animeId === animeId
          );
          onData(localOnly);
        }
      );
      return unsub;
    },
    [localState.localRatings]
  );

  const submitAnimeRating = useCallback(
    async (animeId: string, score: number, review: string) => {
      const boundedScore = Math.min(5, Math.max(1, Math.round(score)));
      const cleanReview = review.trim().slice(0, 500);
      if (isCloudUser && user) {
        const ratingId = `${user.uid}_${animeId}`;
        const path = `animeRatings/${ratingId}`;
        const ref = doc(db, 'animeRatings', ratingId);
        try {
          const existingSnap = await getDoc(ref);
          if (existingSnap.exists()) {
            await updateDoc(ref, {
              userName: preferences.displayName.slice(0, 50),
              score: boundedScore,
              review: cleanReview,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(ref, {
              userId: user.uid,
              userName: preferences.displayName.slice(0, 50),
              animeId,
              score: boundedScore,
              review: cleanReview,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      } else {
        setLocalState((prev) => ({
          ...prev,
          localRatings: {
            ...prev.localRatings,
            [animeId]: {
              id: `guest_${animeId}`,
              userId: 'guest',
              userName: prev.preferences.displayName,
              animeId,
              score: boundedScore,
              review: cleanReview,
              createdAtMs: Date.now(),
            },
          },
        }));
      }
    },
    [isCloudUser, user, preferences.displayName]
  );

  const saveStudioBanner = useCallback(
    async (input: { title: string; message: string; active: boolean }) => {
      if (!isCloudUser || !user || !isAdmin) {
        throw new Error('Admin authentication required.');
      }
      const cleanTitle = input.title.trim().slice(0, 100);
      if (!cleanTitle) {
        throw new Error('Banner title is required.');
      }
      const cleanMessage = input.message.trim().slice(0, 300);
      const path = 'studioConfig/banner';
      const ref = doc(db, 'studioConfig', 'banner');
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, {
            title: cleanTitle,
            message: cleanMessage,
            active: Boolean(input.active),
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            configId: 'banner',
            title: cleanTitle,
            message: cleanMessage,
            active: Boolean(input.active),
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [isCloudUser, user, isAdmin]
  );

  const clearStudioBanner = useCallback(async () => {
    if (!isCloudUser || !user || !isAdmin) {
      throw new Error('Admin authentication required.');
    }
    const path = 'studioConfig/banner';
    try {
      await deleteDoc(doc(db, 'studioConfig', 'banner'));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }, [isCloudUser, user, isAdmin]);

  const saveStudioOverride = useCallback(
    async (input: {
      animeId: string;
      title: string;
      posterUrl?: string;
      bannerUrl?: string;
      featured: boolean;
      hidden: boolean;
      studioNote?: string;
      officialStreamSite?: string;
      officialStreamUrl?: string;
    }) => {
      if (!isCloudUser || !user || !isAdmin) {
        throw new Error('Admin authentication required.');
      }
      const cleanAnimeId = input.animeId.trim().slice(0, 64);
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleanAnimeId)) {
        throw new Error('Invalid anime ID format.');
      }
      const cleanTitle = input.title.trim().slice(0, 120);
      if (!cleanTitle) {
        throw new Error('Anime title is required.');
      }
      const cleanPosterUrl = (input.posterUrl || '').trim().slice(0, 500);
      const cleanBannerUrl = (input.bannerUrl || '').trim().slice(0, 500);
      const cleanNote = (input.studioNote || '').trim().slice(0, 240);
      const cleanSite = (input.officialStreamSite || '').trim().slice(0, 60);
      const cleanUrl = (input.officialStreamUrl || '').trim().slice(0, 500);

      const path = `studioCatalog/${cleanAnimeId}`;
      const ref = doc(db, 'studioCatalog', cleanAnimeId);
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, {
            title: cleanTitle,
            posterUrl: cleanPosterUrl,
            bannerUrl: cleanBannerUrl,
            featured: Boolean(input.featured),
            hidden: Boolean(input.hidden),
            studioNote: cleanNote,
            officialStreamSite: cleanSite,
            officialStreamUrl: cleanUrl,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            animeId: cleanAnimeId,
            title: cleanTitle,
            posterUrl: cleanPosterUrl,
            bannerUrl: cleanBannerUrl,
            featured: Boolean(input.featured),
            hidden: Boolean(input.hidden),
            studioNote: cleanNote,
            officialStreamSite: cleanSite,
            officialStreamUrl: cleanUrl,
            updatedBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [isCloudUser, user, isAdmin]
  );

  const deleteStudioOverride = useCallback(
    async (animeId: string) => {
      if (!isCloudUser || !user || !isAdmin) {
        throw new Error('Admin authentication required.');
      }
      const cleanAnimeId = animeId.trim().slice(0, 64);
      const path = `studioCatalog/${cleanAnimeId}`;
      try {
        await deleteDoc(doc(db, 'studioCatalog', cleanAnimeId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [isCloudUser, user, isAdmin]
  );

  const addAdminUser = useCallback(
    async (uid: string, email: string) => {
      if (!isCloudUser || !user || !isAdmin) {
        throw new Error('Admin authentication required.');
      }
      const cleanUid = uid.trim().slice(0, 128);
      const cleanEmail = email.trim().toLowerCase().slice(0, 120);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) {
        throw new Error('Firebase UID must contain only letters, numbers, underscores, or hyphens.');
      }
      if (!cleanEmail.includes('@') || cleanEmail.length < 3) {
        throw new Error('Enter a valid Google account email address.');
      }
      const path = `admins/${cleanUid}`;
      try {
        await setDoc(doc(db, 'admins', cleanUid), {
          uid: cleanUid,
          email: cleanEmail,
          role: 'admin',
          addedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [isCloudUser, user, isAdmin]
  );

  const removeAdminUser = useCallback(
    async (uid: string) => {
      if (!isCloudUser || !user || !isAdmin) {
        throw new Error('Admin authentication required.');
      }
      const target = adminUsers.find((a) => a.uid === uid);
      if (target?.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
        throw new Error('Primary bootstrapped admin cannot be removed.');
      }
      const path = `admins/${uid}`;
      try {
        await deleteDoc(doc(db, 'admins', uid));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [isCloudUser, user, isAdmin, adminUsers]
  );

  const fetchRecentModerationData = useCallback(async () => {
    if (!isCloudUser || !user || !isAdmin) {
      return { comments: [], ratings: [] };
    }
    const [commentsSnap, ratingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'animeComments'), orderBy('createdAt', 'desc'), limit(30))),
      getDocs(query(collection(db, 'animeRatings'), orderBy('createdAt', 'desc'), limit(30))),
    ]);
    const comments: EpisodeComment[] = [];
    commentsSnap.forEach((docSnap) => {
      const d = docSnap.data();
      comments.push({
        id: docSnap.id,
        authorId: String(d.authorId || ''),
        authorName: String(d.authorName || ''),
        authorAvatar: String(d.authorAvatar || 'shrine-maiden'),
        animeId: String(d.animeId || ''),
        episodeId: String(d.episodeId || ''),
        body: String(d.body || ''),
        isSpoiler: Boolean(d.isSpoiler),
        timestampSec: Number(d.timestampSec || 0),
        createdAtMs: d.createdAt?.toMillis?.() || Date.now(),
      });
    });
    const ratings: AnimeRating[] = [];
    ratingsSnap.forEach((docSnap) => {
      const d = docSnap.data();
      ratings.push({
        id: docSnap.id,
        userId: String(d.userId || ''),
        userName: String(d.userName || ''),
        animeId: String(d.animeId || ''),
        score: Number(d.score || 0),
        review: String(d.review || ''),
        createdAtMs: d.createdAt?.toMillis?.() || Date.now(),
      });
    });
    return { comments, ratings };
  }, [isCloudUser, user, isAdmin]);

  const deleteAnimeRating = useCallback(
    async (ratingId: string) => {
      if (!isCloudUser || !user) return;
      const path = `animeRatings/${ratingId}`;
      try {
        await deleteDoc(doc(db, 'animeRatings', ratingId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [isCloudUser, user]
  );

  const value = useMemo<AppStateContextValue>(
    () => ({
      user,
      authReady,
      authError,
      signingIn,
      signInWithGoogle,
      signOutUser,
      preferences,
      updatePreferences,
      watchlist,
      toggleWatchlist,
      updateWatchlistStatus,
      toggleFavorite,
      customLists,
      createCustomList,
      toggleAnimeInCustomList,
      deleteCustomList,
      progressMap,
      saveEpisodeProgress,
      removeEpisodeProgress,
      clearAllHistory,
      reminders,
      toggleReminder,
      subscribeEpisodeComments,
      postComment,
      editComment,
      deleteComment,
      toggleCommentLike,
      subscribeAnimeRatings,
      submitAnimeRating,
      isAdmin,
      isBootstrappedAdmin,
      adminLoading,
      adminUsers,
      studioBanner,
      studioOverrides,
      saveStudioBanner,
      clearStudioBanner,
      saveStudioOverride,
      deleteStudioOverride,
      addAdminUser,
      removeAdminUser,
      fetchRecentModerationData,
      deleteAnimeRating,
    }),
    [
      user,
      authReady,
      authError,
      signingIn,
      signInWithGoogle,
      signOutUser,
      preferences,
      updatePreferences,
      watchlist,
      toggleWatchlist,
      updateWatchlistStatus,
      toggleFavorite,
      customLists,
      createCustomList,
      toggleAnimeInCustomList,
      deleteCustomList,
      progressMap,
      saveEpisodeProgress,
      removeEpisodeProgress,
      clearAllHistory,
      reminders,
      toggleReminder,
      subscribeEpisodeComments,
      postComment,
      editComment,
      deleteComment,
      toggleCommentLike,
      subscribeAnimeRatings,
      submitAnimeRating,
      isAdmin,
      isBootstrappedAdmin,
      adminLoading,
      adminUsers,
      studioBanner,
      studioOverrides,
      saveStudioBanner,
      clearStudioBanner,
      saveStudioOverride,
      deleteStudioOverride,
      addAdminUser,
      removeAdminUser,
      fetchRecentModerationData,
      deleteAnimeRating,
    ]
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
};

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}
