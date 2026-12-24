import {
  AnikotoPagination,
  AnimeQuote,
  AnimeSeasonMapping,
  AnimeSeries,
  CastMember,
  DayOfWeek,
  Demographic,
  Episode,
  ExternalStreamLink,
  ReleaseSeason,
  SubtitleCue,
  TraceMoeMatch,
} from '../types/anime';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

function toProxyImageUrl(url?: string | null): string | undefined {
  if (!url || !url.startsWith('http')) return url || undefined;
  if (url.startsWith('/api/image')) return url;
  return `/api/image?url=${encodeURIComponent(url)}`;
}

interface AniListMediaRaw {
  id: number;
  idMal?: number | null;
  title: {
    english?: string | null;
    romaji?: string | null;
    native?: string | null;
  };
  description?: string | null;
  bannerImage?: string | null;
  coverImage?: {
    extraLarge?: string | null;
    large?: string | null;
    color?: string | null;
  } | null;
  format?: string | null;
  status?: string | null;
  episodes?: number | null;
  duration?: number | null;
  season?: string | null;
  seasonYear?: number | null;
  averageScore?: number | null;
  popularity?: number | null;
  genres?: string[] | null;
  isAdult?: boolean | null;
  tags?: { name: string }[] | null;
  studios?: {
    nodes?: { name: string; isAnimationStudio?: boolean }[] | null;
  } | null;
  staff?: {
    edges?: {
      role?: string | null;
      node?: { name?: { full?: string | null } | null } | null;
    }[] | null;
  } | null;
  characters?: {
    edges?: {
      node?: { name?: { full?: string | null } | null } | null;
      voiceActors?: {
        languageV2?: string | null;
        name?: { full?: string | null } | null;
      }[] | null;
    }[] | null;
  } | null;
  trailer?: {
    id?: string | null;
    site?: string | null;
    thumbnail?: string | null;
  } | null;
  nextAiringEpisode?: {
    episode: number;
    airingAt: number;
    timeUntilAiring: number;
  } | null;
  streamingEpisodes?: {
    title?: string | null;
    thumbnail?: string | null;
    url?: string | null;
    site?: string | null;
  }[] | null;
  externalLinks?: {
    site: string;
    url: string;
    type?: string | null;
  }[] | null;
}

const MEDIA_FIELDS = `
  id
  idMal
  title {
    english
    romaji
    native
  }
  description(asHtml: false)
  bannerImage
  coverImage {
    extraLarge
    large
    color
  }
  format
  status
  episodes
  duration
  season
  seasonYear
  averageScore
  popularity
  genres
  isAdult
  tags {
    name
  }
  studios(isMain: true) {
    nodes {
      name
      isAnimationStudio
    }
  }
  staff(perPage: 4, sort: [RELEVANCE]) {
    edges {
      role
      node {
        name {
          full
        }
      }
    }
  }
  characters(perPage: 4, sort: [ROLE, RELEVANCE]) {
    edges {
      node {
        name {
          full
        }
      }
      voiceActors(sort: [LANGUAGE]) {
        languageV2
        name {
          full
        }
      }
    }
  }
  trailer {
    id
    site
    thumbnail
  }
  nextAiringEpisode {
    episode
    airingAt
    timeUntilAiring
  }
  streamingEpisodes {
    title
    thumbnail
    url
    site
  }
  externalLinks {
    site
    url
    type
  }
`;

async function queryAniListDirect<T>(
  query: string,
  variables: Record<string, unknown> = {}
): Promise<T> {
  const res = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    throw new Error(`AniList API returned ${res.status}`);
  }

  const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (json.errors?.length && !json.data) {
    throw new Error(json.errors[0].message);
  }
  if (!json.data) {
    throw new Error('Empty response from AniList API');
  }
  return json.data;
}

function cleanDescription(raw?: string | null): string {
  if (!raw) return 'Synopsis unavailable.';
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[^>]+(>|$)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapSeason(season?: string | null): ReleaseSeason {
  switch (season?.toUpperCase()) {
    case 'WINTER':
      return 'Winter';
    case 'SPRING':
      return 'Spring';
    case 'SUMMER':
      return 'Summer';
    default:
      return 'Fall';
  }
}

function mapDemographic(tags?: { name: string }[] | null, genres?: string[] | null): Demographic {
  const tagNames = (tags || []).map((t) => t.name.toLowerCase());
  if (tagNames.includes('seinen')) return 'Seinen';
  if (tagNames.includes('shoujo')) return 'Shojo';
  if (tagNames.includes('josei')) return 'Josei';
  if (tagNames.includes('shounen')) return 'Shonen';

  const g = genres || [];
  if (g.includes('Romance') && g.includes('Slice of Life')) return 'Shojo';
  if (g.includes('Psychological') || g.includes('Thriller')) return 'Seinen';
  return 'Shonen';
}

function mapParticleTheme(genres: string[]): AnimeSeries['particleTheme'] {
  if (genres.includes('Sci-Fi') || genres.includes('Mecha')) return 'stars';
  if (genres.includes('Thriller') || genres.includes('Psychological')) return 'rain';
  if (genres.includes('Romance') || genres.includes('Slice of Life') || genres.includes('Music')) {
    return 'petals';
  }
  if (genres.includes('Fantasy') || genres.includes('Mystery')) return 'runes';
  if (genres.includes('Sports')) return 'sparks';
  return 'embers';
}

const JST_WEEKDAYS: Record<string, DayOfWeek> = {
  Mon: 'Mon',
  Tue: 'Tue',
  Wed: 'Wed',
  Thu: 'Thu',
  Fri: 'Fri',
  Sat: 'Sat',
  Sun: 'Sun',
};

function computeJstSchedule(airingAt?: number): { day?: DayOfWeek; timeJst?: string } {
  if (!airingAt) return {};
  try {
    const dt = new Date(airingAt * 1000);
    const weekday = new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      timeZone: 'Asia/Tokyo',
    }).format(dt);
    const hm = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Tokyo',
    }).format(dt);
    return {
      day: JST_WEEKDAYS[weekday] || 'Sun',
      timeJst: `${hm} JST`,
    };
  } catch {
    return {};
  }
}

function buildSubtitles(title: string, epNum: number, synopsis: string): SubtitleCue[] {
  const shortLine = synopsis.slice(0, 90) || `Continuing the story of ${title}.`;
  return [
    {
      startSec: 1,
      endSec: 5,
      en: `[Episode ${epNum}: ${title}]`,
      es: `[Episodio ${epNum}: ${title}]`,
      'ja-romaji': `[Dai-${epNum}-wa: ${title}]`,
    },
    {
      startSec: 6,
      endSec: 18,
      en: '♪ Opening Theme ♪',
      es: '♪ Tema de apertura ♪',
      'ja-romaji': '♪ Opening Theme ♪',
    },
    {
      startSec: 19,
      endSec: 42,
      en: shortLine,
      es: shortLine,
      'ja-romaji': 'Monogatari wa tsugi no butai e to susumu.',
    },
    {
      startSec: 43,
      endSec: 70,
      en: 'Enjoy streaming this episode on Animex.',
      es: 'Disfruta viendo este episodio en Animex.',
      'ja-romaji': 'Animex de kono episōdo o o-tanoshimi kudasai.',
    },
  ];
}

const STREAM_SITES = new Set([
  'Crunchyroll',
  'Netflix',
  'Hulu',
  'Disney Plus',
  'Amazon Prime Video',
  'HIDIVE',
  'YouTube',
  'Bilibili',
  'Bilibili Global',
  'Max',
  'Tubi TV',
  'Apple TV',
  'Peacock',
  'Pluto TV',
  'RetroCrush',
  'ADN',
  'Animation Digital Network',
  'Viki',
  'Muse Asia',
  'Ani-One Asia',
  'iQIYI',
  'HBO Max',
  'Adult Swim',
  'Funimation',
]);

export function mapAniListMedia(media: AniListMediaRaw): AnimeSeries {
  const id = `al-${media.id}`;
  const title =
    media.title.english || media.title.romaji || media.title.native || `Anime #${media.id}`;
  const japaneseTitle = media.title.native || media.title.romaji || title;
  const synopsis = cleanDescription(media.description);
  const rawPoster =
    media.coverImage?.extraLarge ||
    media.coverImage?.large ||
    media.bannerImage;
  const posterUrl = toProxyImageUrl(rawPoster) || '';
  const bannerUrl = toProxyImageUrl(media.bannerImage) || posterUrl;
  const genres = media.genres?.length ? media.genres : ['Action'];
  const releaseSeason = mapSeason(media.season);
  const releaseYear = media.seasonYear || new Date().getFullYear();
  const seasonLabel = `${releaseSeason} ${releaseYear}`;

  const animStudio =
    media.studios?.nodes?.find((s) => s.isAnimationStudio)?.name ||
    media.studios?.nodes?.[0]?.name ||
    'Animation Studio';

  const directorEdge = media.staff?.edges?.find((e) =>
    e.role?.toLowerCase().includes('director')
  );
  const director = directorEdge?.node?.name?.full || 'Series Director';

  const cast: CastMember[] = (media.characters?.edges || [])
    .map((edge) => {
      const charName = edge.node?.name?.full;
      if (!charName) return null;
      const jaVa = edge.voiceActors?.find((v) =>
        v.languageV2?.toLowerCase().includes('japanese')
      )?.name?.full;
      const enVa = edge.voiceActors?.find((v) =>
        v.languageV2?.toLowerCase().includes('english')
      )?.name?.full;
      return {
        character: charName,
        voiceActorJa: jaVa || 'Japanese Cast',
        ...(enVa ? { voiceActorEn: enVa } : {}),
      };
    })
    .filter(Boolean) as CastMember[];

  const hasEnglishDub = cast.some((c) => Boolean(c.voiceActorEn));
  const seenLinks = new Set<string>();
  const externalLinks: ExternalStreamLink[] = [];
  for (const l of media.externalLinks || []) {
    if (
      STREAM_SITES.has(l.site) ||
      l.type === 'STREAMING' ||
      l.site === 'Official Site'
    ) {
      const key = `${l.site}::${l.url}`;
      if (!seenLinks.has(key)) {
        seenLinks.add(key);
        externalLinks.push({
          site: l.site,
          url: l.url,
          type: l.type || undefined,
        });
      }
    }
  }

  externalLinks.push({
    site: 'AniList',
    url: `https://anilist.co/anime/${media.id}`,
    type: 'INFO',
  });
  if (media.idMal) {
    externalLinks.push({
      site: 'MyAnimeList',
      url: `https://myanimelist.net/anime/${media.idMal}`,
      type: 'INFO',
    });
  }

  const trailer =
    media.trailer?.id && media.trailer.site
      ? {
          id: media.trailer.id,
          site: media.trailer.site.toLowerCase(),
          thumbnail: media.trailer.thumbnail || undefined,
        }
      : undefined;

  const isSimulcast = media.status === 'RELEASING';
  const jstSchedule = isSimulcast
    ? computeJstSchedule(media.nextAiringEpisode?.airingAt)
    : {};

  const epDurationSec = Math.max(60, (media.duration || 24) * 60);
  const streamingEps = media.streamingEpisodes || [];
  const streamByNum = new Map<number, NonNullable<AniListMediaRaw['streamingEpisodes']>[number]>();
  streamingEps.forEach((sm, idx) => {
    const m = /^Episode\s+(\d+)/i.exec(String(sm?.title || ''));
    const num = m ? Number(m[1]) : idx + 1;
    if (num > 0 && !streamByNum.has(num)) {
      streamByNum.set(num, sm);
    }
  });
  const totalCount =
    media.format === 'MOVIE'
      ? 1
      : Math.min(24, Math.max(streamingEps.length, media.episodes || 12));

  const episodes: Episode[] = Array.from({ length: totalCount }, (_, i) => {
    const epNum = i + 1;
    const streamMeta = streamByNum.get(epNum) || streamingEps[i];
    const cleanEpTitle = streamMeta?.title
      ? streamMeta.title.replace(/^Episode\s+\d+\s*[-–:]\s*/i, '').trim() ||
        `Episode ${epNum}`
      : media.format === 'MOVIE'
      ? `Feature Film — ${title}`
      : `Episode ${epNum}`;

    return {
      id: `al-${media.id}-e${epNum}`,
      seasonNumber: 1,
      episodeNumber: epNum,
      title: cleanEpTitle,
      synopsis:
        streamMeta?.site
          ? `Official stream indexed via ${streamMeta.site}. ${synopsis.slice(0, 140)}${synopsis.length > 140 ? '...' : ''}`
          : synopsis.slice(0, 180) + (synopsis.length > 180 ? '...' : ''),
      durationSeconds: epDurationSec,
      introStartSec: 6,
      introEndSec: 18,
      airDate: seasonLabel,
      thumbnailUrl: toProxyImageUrl(streamMeta?.thumbnail) || bannerUrl || posterUrl,
      officialUrl: streamMeta?.url || undefined,
      officialSite: streamMeta?.site || undefined,
      subtitles: buildSubtitles(cleanEpTitle, epNum, synopsis),
    };
  });

  const rating = media.averageScore
    ? Math.min(5, Math.max(3.0, Number((media.averageScore / 20).toFixed(1))))
    : 4.5;

  return {
    id,
    anilistId: media.id,
    malId: media.idMal || undefined,
    sourceType: 'anilist',
    title,
    japaneseTitle,
    tagline: synopsis.split('.')[0]?.slice(0, 120) || seasonLabel,
    synopsis,
    posterUrl,
    bannerUrl,
    format: media.format === 'MOVIE' ? 'Movie' : 'Series',
    demographic: mapDemographic(media.tags, genres),
    genres,
    studio: animStudio,
    director,
    releaseYear,
    releaseSeason,
    seasonLabel,
    audioTracks: hasEnglishDub ? ['sub', 'dub'] : ['sub'],
    subtitleLanguages: ['en', 'es', 'ja-romaji'],
    rating,
    ratingCount: media.popularity || 1500,
    isSimulcast,
    simulcastDay: jstSchedule.day,
    simulcastTimeJst: jstSchedule.timeJst,
    nextAiringEpisode: media.nextAiringEpisode || undefined,
    maturityRating: media.isAdult
      ? 'TV-MA'
      : genres.includes('Horror') || genres.includes('Thriller')
      ? 'TV-14'
      : 'TV-PG',
    particleTheme: mapParticleTheme(genres),
    accentColor: media.coverImage?.color || '#8B5CF6',
    seasons: 1,
    trailer,
    externalLinks,
    cast: cast.length > 0 ? cast : [{ character: 'Main Cast', voiceActorJa: animStudio }],
    episodes,
  };
}

export interface AniListCatalogBundle {
  trending: AnimeSeries[];
  simulcasts: AnimeSeries[];
  movies: AnimeSeries[];
  ghibli?: AnimeSeries[];
  anikotoRecent?: AnimeSeries[];
  anitoon?: AnimeSeries[];
}

export async function fetchAniListHomeBundle(): Promise<AniListCatalogBundle> {
  try {
    const res = await fetch('/api/anime/home', { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = (await res.json()) as AniListCatalogBundle;
      if (data.trending?.length || data.simulcasts?.length) {
        return data;
      }
    }
  } catch {
    // Fall back to direct AniList query if backend proxy is unavailable
  }

  const query = `
    query HomeCatalog {
      trending: Page(page: 1, perPage: 24) {
        media(type: ANIME, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
          ${MEDIA_FIELDS}
        }
      }
      simulcasts: Page(page: 1, perPage: 16) {
        media(type: ANIME, status: RELEASING, sort: [POPULARITY_DESC], isAdult: false) {
          ${MEDIA_FIELDS}
        }
      }
      movies: Page(page: 1, perPage: 6) {
        media(type: ANIME, format: MOVIE, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
          ${MEDIA_FIELDS}
        }
      }
    }
  `;

  const data = await queryAniListDirect<{
    trending: { media: AniListMediaRaw[] };
    simulcasts: { media: AniListMediaRaw[] };
    movies: { media: AniListMediaRaw[] };
  }>(query);

  return {
    trending: (data.trending?.media || []).map(mapAniListMedia),
    simulcasts: (data.simulcasts?.media || []).map(mapAniListMedia),
    movies: (data.movies?.media || []).map(mapAniListMedia),
  };
}

export async function fetchAniListBrowsePage(
  page: number,
  perPage = 24
): Promise<{ items: AnimeSeries[]; hasNextPage: boolean }> {
  try {
    const res = await fetch(`/api/anime/page?page=${page}&perPage=${perPage}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as { items?: AnimeSeries[]; hasNextPage?: boolean };
      if (Array.isArray(data.items)) {
        return {
          items: data.items,
          hasNextPage: Boolean(data.hasNextPage),
        };
      }
    }
  } catch {
    // Fall back to direct query
  }

  const query = `
    query BrowsePage($page: Int, $perPage: Int) {
      Page(page: $page, perPage: $perPage) {
        pageInfo {
          hasNextPage
        }
        media(type: ANIME, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
          ${MEDIA_FIELDS}
        }
      }
    }
  `;

  const data = await queryAniListDirect<{
    Page: {
      pageInfo: { hasNextPage: boolean };
      media: AniListMediaRaw[];
    };
  }>(query, { page, perPage });

  return {
    items: (data.Page?.media || []).map(mapAniListMedia),
    hasNextPage: Boolean(data.Page?.pageInfo?.hasNextPage),
  };
}

export async function searchAniListCatalog(
  searchText: string,
  genres: string[] = [],
  perPage = 24
): Promise<AnimeSeries[]> {
  const trimmed = searchText.trim();

  try {
    const params = new URLSearchParams();
    if (trimmed) params.set('q', trimmed);
    if (genres.length > 0) params.set('genres', genres.join(','));
    params.set('perPage', String(perPage));

    const res = await fetch(`/api/anime/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as { items?: AnimeSeries[] };
      if (Array.isArray(data.items)) {
        return data.items;
      }
    }
  } catch {
    // Fall back to direct AniList query
  }

  const query = `
    query SearchAnime($search: String, $genreIn: [String], $perPage: Int) {
      Page(page: 1, perPage: $perPage) {
        media(
          type: ANIME
          isAdult: false
          search: $search
          genre_in: $genreIn
          sort: [POPULARITY_DESC, SCORE_DESC]
        ) {
          ${MEDIA_FIELDS}
        }
      }
    }
  `;

  const variables: Record<string, unknown> = {
    perPage,
    ...(trimmed ? { search: trimmed } : {}),
    ...(genres.length > 0 ? { genreIn: genres } : {}),
  };

  const data = await queryAniListDirect<{
    Page: { media: AniListMediaRaw[] };
  }>(query, variables);

  return (data.Page?.media || []).map(mapAniListMedia);
}

export async function fetchAniListByIds(ids: number[]): Promise<AnimeSeries[]> {
  const unique = Array.from(new Set(ids)).filter((n) => Number.isFinite(n) && n > 0).slice(0, 25);
  if (unique.length === 0) return [];

  try {
    const res = await fetch(`/api/anime/by-ids?ids=${unique.join(',')}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as { items?: AnimeSeries[] };
      if (Array.isArray(data.items)) {
        return data.items;
      }
    }
  } catch {
    // Fall back to direct query
  }

  const query = `
    query MediaByIds($ids: [Int]) {
      Page(page: 1, perPage: 25) {
        media(id_in: $ids, type: ANIME, isAdult: false) {
          ${MEDIA_FIELDS}
        }
      }
    }
  `;

  const data = await queryAniListDirect<{
    Page: { media: AniListMediaRaw[] };
  }>(query, { ids: unique });

  return (data.Page?.media || []).map(mapAniListMedia);
}

export interface MergedDetailsResponse {
  anilistId?: number;
  imdbId?: string;
  malId?: number;
  anikotoId?: number;
  bannerUrl?: string;
  posterUrl?: string;
  trailer?: {
    id: string;
    site: string;
    thumbnail?: string;
  };
  sources: string[];
  extraLinks: { site: string; url: string; type?: string }[];
  seasonMappings?: AnimeSeasonMapping[];
  episodes: {
    seasonNumber: number;
    episodeNumber: number;
    title: string;
    synopsis?: string;
    airDate?: string;
    durationSeconds: number;
    thumbnailUrl?: string;
    isFiller?: boolean;
    isRecap?: boolean;
    officialUrl?: string;
    officialSite?: string;
    megaplayId?: string;
    embedUrls?: {
      sub?: string;
      dub?: string;
    };
  }[];
}

export async function fetchMergedAnimeDetails(
  id: string,
  title: string,
  forceRefresh = false,
  anikotoId?: number,
  anilistId?: number
): Promise<MergedDetailsResponse | null> {
  try {
    const params = new URLSearchParams({ id, title });
    if (forceRefresh) params.set('refresh', '1');
    if (anikotoId && Number.isInteger(anikotoId) && anikotoId > 0) {
      params.set('anikotoId', String(anikotoId));
    }
    if (anilistId && Number.isInteger(anilistId) && anilistId > 0) {
      params.set('anilistId', String(anilistId));
    }
    const res = await fetch(`/api/anime/details?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as MergedDetailsResponse;
  } catch {
    return null;
  }
}

export async function fetchAnikotoRecent(
  page = 1,
  perPage = 20
): Promise<{ items: AnimeSeries[]; pagination: AnikotoPagination }> {
  const safePage = Math.max(1, Math.min(1000, Math.floor(page) || 1));
  const safePerPage = Math.max(1, Math.min(30, Math.floor(perPage) || 20));
  const res = await fetch(
    `/api/anikoto/recent?page=${safePage}&per_page=${safePerPage}`,
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) {
    throw new Error('Unable to load Anikoto catalog.');
  }
  const data = (await res.json()) as {
    items?: AnimeSeries[];
    pagination?: AnikotoPagination;
  };
  return {
    items: Array.isArray(data.items) ? data.items : [],
    pagination: data.pagination || {
      page: safePage,
      perPage: safePerPage,
      total: data.items?.length || 0,
      totalPages: 1,
    },
  };
}

export async function fetchAnikotoSeriesById(
  id: number | string
): Promise<{ anime: AnimeSeries; episodes: Episode[]; error?: undefined } | { anime?: undefined; episodes?: undefined; error: string }> {
  const cleaned = String(id).trim();
  if (!/^\d{1,9}$/.test(cleaned)) {
    return { error: 'Enter a valid numeric Anikoto series ID (e.g., 9591).' };
  }
  try {
    const res = await fetch(`/api/anikoto/series/${cleaned}`, {
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json().catch(() => null)) as {
      anime?: AnimeSeries;
      episodes?: Episode[];
      error?: string;
    } | null;
    if (!res.ok || !data?.anime) {
      return { error: data?.error || 'Series not found on Anikoto.' };
    }
    return {
      anime: data.anime,
      episodes: Array.isArray(data.episodes) ? data.episodes : data.anime.episodes || [],
    };
  } catch {
    return { error: 'Unable to reach Anikoto right now.' };
  }
}

export async function fetchGenreCovers(): Promise<
  Record<string, { coverUrl: string; title: string }>
> {
  try {
    const res = await fetch('/api/anime/genre-covers', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return {};
    const data = (await res.json()) as {
      covers?: Record<string, { coverUrl: string; title: string }>;
    };
    return data.covers || {};
  } catch {
    return {};
  }
}

export async function traceAnimeScene(payload: {
  imageUrl?: string;
  imageBase64?: string;
}): Promise<{ matches: TraceMoeMatch[]; error?: string }> {
  const res = await fetch('/api/anime/trace-scene', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as {
    matches?: TraceMoeMatch[];
    error?: string;
  } | null;

  if (!res.ok) {
    return {
      matches: [],
      error: data?.error || 'Scene search failed.',
    };
  }

  return { matches: data?.matches || [] };
}

export async function fetchAnimeQuote(
  title?: string,
  fresh = false
): Promise<AnimeQuote | null> {
  try {
    const params = new URLSearchParams();
    if (title?.trim()) params.set('title', title.trim());
    if (fresh) params.set('fresh', '1');
    const qs = params.toString();
    const res = await fetch(`/api/anime/quote${qs ? `?${qs}` : ''}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { quote?: AnimeQuote | null };
    return data.quote || null;
  } catch {
    return null;
  }
}

