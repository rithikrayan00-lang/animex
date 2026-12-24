export type AudioMode = 'sub' | 'dub';
export type SubtitleLang = 'en' | 'es' | 'ja-romaji' | 'off';
export type WatchlistStatus = 'watching' | 'plan' | 'completed' | 'on_hold';
export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
export type Demographic = 'Shonen' | 'Seinen' | 'Shojo' | 'Josei';
export type ReleaseSeason = 'Winter' | 'Spring' | 'Summer' | 'Fall';

export const ALL_GENRES: string[] = [
  'All',
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Horror',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
  'Mecha',
  'Music',
];

export interface SubtitleCue {
  startSec: number;
  endSec: number;
  en: string;
  es: string;
  'ja-romaji': string;
}

export interface Episode {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  synopsis: string;
  durationSeconds: number;
  introStartSec: number;
  introEndSec: number;
  airDate: string;
  thumbnailUrl: string;
  isFiller?: boolean;
  isRecap?: boolean;
  officialUrl?: string;
  officialSite?: string;
  megaplayId?: string;
  embedUrls?: {
    sub?: string;
    dub?: string;
  };
  subtitles: SubtitleCue[];
}

export interface CastMember {
  character: string;
  voiceActorJa: string;
  voiceActorEn?: string;
}

export interface ExternalStreamLink {
  site: string;
  url: string;
  type?: string;
}

export interface AnimeTrailer {
  id: string;
  site: string;
  thumbnail?: string;
}

export interface NextAiringInfo {
  episode: number;
  airingAt: number;
  timeUntilAiring: number;
}

export interface AnimeSeasonMapping {
  id: string;
  seasonNumber: number;
  label: string;
  title: string;
  anilistId: number;
  malId?: number;
  format: 'TV' | 'TV_SHORT' | 'ONA' | 'OVA' | 'SPECIAL' | 'MOVIE';
  year?: number;
  releaseSeason?: string;
  episodes?: number;
  status?: string;
  posterUrl?: string;
  bannerUrl?: string;
  isCurrent: boolean;
}

export interface AnimeSeries {
  id: string;
  anilistId?: number;
  malId?: number;
  imdbId?: string;
  anikotoId?: number;
  mergedSources?: string[];
  sourceType?: 'curated' | 'anilist' | 'kitsu' | 'tvmaze' | 'ghibli' | 'shikimori' | 'anikoto' | 'anitoon';
  title: string;
  japaneseTitle: string;
  tagline: string;
  synopsis: string;
  posterUrl: string;
  bannerUrl: string;
  format: 'Series' | 'Movie';
  demographic: Demographic;
  genres: string[];
  studio: string;
  director: string;
  releaseYear: number;
  releaseSeason: ReleaseSeason;
  seasonLabel: string;
  audioTracks: AudioMode[];
  subtitleLanguages: SubtitleLang[];
  rating: number;
  ratingCount: number;
  isSimulcast: boolean;
  simulcastDay?: DayOfWeek;
  simulcastTimeJst?: string;
  nextAiringEpisode?: NextAiringInfo;
  maturityRating: 'TV-PG' | 'TV-14' | 'TV-MA';
  particleTheme: 'embers' | 'rain' | 'petals' | 'runes' | 'sparks' | 'stars';
  accentColor: string;
  seasons: number;
  seasonMappings?: AnimeSeasonMapping[];
  trailer?: AnimeTrailer;
  externalLinks?: ExternalStreamLink[];
  cast: CastMember[];
  episodes: Episode[];
}

export interface UserPreferences {
  displayName: string;
  avatarKey: string;
  preferredAudio: AudioMode;
  preferredSubtitle: SubtitleLang;
  autoplayNext: boolean;
  autoSkipIntro: boolean;
  matureContent: boolean;
}

export interface WatchlistEntry {
  animeId: string;
  status: WatchlistStatus;
  isFavorite: boolean;
  addedAtMs: number;
  updatedAtMs: number;
}

export interface CustomList {
  id: string;
  name: string;
  description: string;
  animeIds: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface EpisodeProgress {
  animeId: string;
  episodeId: string;
  seasonNumber: number;
  episodeNumber: number;
  progressSeconds: number;
  durationSeconds: number;
  completed: boolean;
  updatedAtMs: number;
}

export interface EpisodeComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  animeId: string;
  episodeId: string;
  body: string;
  isSpoiler: boolean;
  timestampSec: number;
  createdAtMs: number;
  likeCount?: number;
  likedByMe?: boolean;
}

export interface AnimeRating {
  id: string;
  userId: string;
  userName: string;
  animeId: string;
  score: number;
  review: string;
  createdAtMs: number;
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  role: 'admin';
  addedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StudioBannerConfig {
  configId: string;
  title: string;
  message: string;
  active: boolean;
  updatedBy: string;
  updatedAtMs: number;
}

export interface StudioCatalogOverride {
  animeId: string;
  title: string;
  posterUrl: string;
  bannerUrl: string;
  featured: boolean;
  hidden: boolean;
  studioNote: string;
  officialStreamSite: string;
  officialStreamUrl: string;
  updatedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TraceMoeMatch {
  anilistId: number;
  malId?: number;
  title: string;
  nativeTitle?: string;
  episode?: number | string | null;
  fromSeconds: number;
  toSeconds: number;
  similarity: number;
  videoUrl: string;
  imageUrl: string;
  isAdult?: boolean;
}

export interface AnimeQuote {
  content: string;
  character: string;
  anime: string;
  matchedQuery?: boolean;
}

export interface AnikotoPagination {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
}
