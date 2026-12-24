import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOOTSTRAPPED_ADMIN_EMAIL = 'rithikrayan00@gmail.com';

const firebaseConfigRaw = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf-8')
) as { projectId: string; firestoreDatabaseId: string };
const FIREBASE_PROJECT_ID = firebaseConfigRaw.projectId;
const FIREBASE_DATABASE_ID = firebaseConfigRaw.firestoreDatabaseId || '(default)';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const KITSU_BASE = 'https://kitsu.io/api/edge';
const TVMAZE_BASE = 'https://api.tvmaze.com';
const JIKAN_BASE = 'https://api.jikan.moe/v4';
const GHIBLI_BASE = 'https://ghibliapi.vercel.app';
const SHIKIMORI_BASE = 'https://shikimori.one/api';
const TRACEMOE_BASE = 'https://api.trace.moe';
const ANIMECHAN_BASE = 'https://api.animechan.io/v1';
const ANIKOTO_BASE = 'https://anikotoapi.site';
const ANITOON_BASE = 'https://anitoonin.com';
const CACHE_TTL_MS = 10 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T, ttlMs = CACHE_TTL_MS): void {
  if (memoryCache.size > 300) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

const ALLOWED_IMAGE_HOSTS = new Set([
  's4.anilist.co',
  'img.anili.st',
  'media.kitsu.app',
  'media.kitsu.io',
  'static.tvmaze.com',
  'i.ytimg.com',
  'i9.ytimg.com',
  'img.youtube.com',
  'img1.ak.crunchyroll.com',
  'imgsrv.crunchyroll.com',
  'static.crunchyroll.com',
  'a.storyblok.com',
  'cdn.myanimelist.net',
  'artworks.thetvdb.com',
  'image.tmdb.org',
  'shikimori.one',
  'desu.shikimori.one',
  'dere.shikimori.one',
  'kawai.shikimori.one',
  'cdn.anilist.co',
  'media.trace.moe',
  'nekos.best',
  'cdn.anipixcdn.co',
  'media.themoviedb.org',
  'res.cloudinary.com',
  'ik.imagekit.io',
  'i0.wp.com',
  'sm.ign.com',
]);

function isPlaceholderImageUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return true;
  const lower = rawUrl.toLowerCase();
  return (
    lower.includes('missing_original') ||
    lower.includes('missing_preview') ||
    lower.includes('/assets/globals/missing') ||
    lower.includes('poster_crimson_blade')
  );
}

function toProxyImageUrl(rawUrl?: string | null): string {
  if (!rawUrl || isPlaceholderImageUrl(rawUrl)) return '';
  if (rawUrl.startsWith('/')) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) {
      return `/api/image?url=${encodeURIComponent(rawUrl)}`;
    }
  } catch {
    return '';
  }
  return rawUrl;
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

const JST_WEEKDAYS: Record<string, string> = {
  Mon: 'Mon',
  Tue: 'Tue',
  Wed: 'Wed',
  Thu: 'Thu',
  Fri: 'Fri',
  Sat: 'Sat',
  Sun: 'Sun',
};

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

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanDescription(raw?: string | null): string {
  if (!raw) return 'Synopsis unavailable.';
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[^>]+(>|$)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapSeason(season?: string | null): 'Winter' | 'Spring' | 'Summer' | 'Fall' {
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

function mapDemographic(
  tags?: { name: string }[] | null,
  genres?: string[] | null
): 'Shonen' | 'Seinen' | 'Shojo' | 'Josei' {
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

function mapParticleTheme(genres: string[]) {
  if (genres.includes('Sci-Fi') || genres.includes('Mecha')) return 'stars';
  if (genres.includes('Thriller') || genres.includes('Psychological')) return 'rain';
  if (genres.includes('Romance') || genres.includes('Slice of Life') || genres.includes('Music')) {
    return 'petals';
  }
  if (genres.includes('Fantasy') || genres.includes('Mystery')) return 'runes';
  if (genres.includes('Sports')) return 'sparks';
  return 'embers';
}

function computeJstSchedule(airingAt?: number) {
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

function buildSubtitles(title: string, epNum: number, synopsis: string) {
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapAniListMedia(media: any) {
  const id = `al-${media.id}`;
  const title =
    media.title?.english || media.title?.romaji || media.title?.native || `Anime #${media.id}`;
  const japaneseTitle = media.title?.native || media.title?.romaji || title;
  const synopsis = cleanDescription(media.description);
  const rawPoster = media.coverImage?.extraLarge || media.coverImage?.large || media.bannerImage;
  const rawBanner = media.bannerImage || rawPoster;
  const posterUrl = toProxyImageUrl(rawPoster);
  const bannerUrl = toProxyImageUrl(rawBanner);

  const genres: string[] = media.genres?.length ? media.genres : ['Action'];
  const releaseSeason = mapSeason(media.season);
  const releaseYear = media.seasonYear || new Date().getFullYear();
  const seasonLabel = `${releaseSeason} ${releaseYear}`;

  const animStudio =
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    media.studios?.nodes?.find((s: any) => s.isAnimationStudio)?.name ||
    media.studios?.nodes?.[0]?.name ||
    'Animation Studio';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const directorEdge = media.staff?.edges?.find((e: any) =>
    e.role?.toLowerCase().includes('director')
  );
  const director = directorEdge?.node?.name?.full || 'Series Director';

  const cast = (media.characters?.edges || [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((edge: any) => {
      const charName = edge.node?.name?.full;
      if (!charName) return null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const jaVa = edge.voiceActors?.find((v: any) =>
        v.languageV2?.toLowerCase().includes('japanese')
      )?.name?.full;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const enVa = edge.voiceActors?.find((v: any) =>
        v.languageV2?.toLowerCase().includes('english')
      )?.name?.full;
      return {
        character: charName,
        voiceActorJa: jaVa || 'Japanese Cast',
        ...(enVa ? { voiceActorEn: enVa } : {}),
      };
    })
    .filter(Boolean);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hasEnglishDub = cast.some((c: any) => Boolean(c.voiceActorEn));
  const seenLinks = new Set<string>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const externalLinks: any[] = [];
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
          site: String(media.trailer.site).toLowerCase(),
          thumbnail: media.trailer.thumbnail ? toProxyImageUrl(media.trailer.thumbnail) : undefined,
        }
      : undefined;

  const isSimulcast = media.status === 'RELEASING';
  const jstSchedule = isSimulcast
    ? computeJstSchedule(media.nextAiringEpisode?.airingAt)
    : {};

  const epDurationSec = Math.max(60, (media.duration || 24) * 60);
  const streamingEps = media.streamingEpisodes || [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const streamByNum = new Map<number, any>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  streamingEps.forEach((sm: any, idx: number) => {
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

  const episodes = Array.from({ length: totalCount }, (_, i) => {
    const epNum = i + 1;
    const streamMeta = streamByNum.get(epNum) || streamingEps[i];
    const cleanEpTitle = streamMeta?.title
      ? String(streamMeta.title).replace(/^Episode\s+\d+\s*[-–:]\s*/i, '').trim() ||
        `Episode ${epNum}`
      : media.format === 'MOVIE'
      ? `Feature Film — ${title}`
      : `Episode ${epNum}`;

    return {
      id: `al-${media.id}-e${epNum}`,
      seasonNumber: 1,
      episodeNumber: epNum,
      title: cleanEpTitle,
      synopsis: streamMeta?.site
        ? `Official stream indexed via ${streamMeta.site}. ${synopsis.slice(0, 140)}${synopsis.length > 140 ? '...' : ''}`
        : synopsis.slice(0, 180) + (synopsis.length > 180 ? '...' : ''),
      durationSeconds: epDurationSec,
      introStartSec: 6,
      introEndSec: 18,
      airDate: seasonLabel,
      thumbnailUrl: toProxyImageUrl(streamMeta?.thumbnail || rawBanner || rawPoster),
      officialUrl: streamMeta?.url ? String(streamMeta.url) : undefined,
      officialSite: streamMeta?.site ? String(streamMeta.site) : undefined,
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
    mergedSources: ['AniList'],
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
    accentColor: media.coverImage?.color || '#F47521',
    seasons: 1,
    trailer,
    externalLinks,
    cast: cast.length > 0 ? cast : [{ character: 'Main Cast', voiceActorJa: animStudio }],
    episodes,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapKitsuMedia(item: any) {
  const attrs = item.attributes || {};
  const id = `kt-${item.id}`;
  const title =
    attrs.titles?.en ||
    attrs.titles?.en_us ||
    attrs.canonicalTitle ||
    attrs.titles?.en_jp ||
    `Anime #${item.id}`;
  const japaneseTitle = attrs.titles?.ja_jp || attrs.canonicalTitle || title;
  const synopsis = cleanDescription(attrs.synopsis || attrs.description);
  const rawPoster =
    attrs.posterImage?.large ||
    attrs.posterImage?.medium ||
    attrs.posterImage?.original ||
    attrs.coverImage?.large;
  const rawBanner = attrs.coverImage?.large || attrs.coverImage?.original || rawPoster;
  const posterUrl = toProxyImageUrl(rawPoster);
  const bannerUrl = toProxyImageUrl(rawBanner);

  const isMovie = String(attrs.subtype || '').toLowerCase() === 'movie';
  const startYear = attrs.startDate ? Number(String(attrs.startDate).slice(0, 4)) : 2024;
  const epCount = isMovie ? 1 : Math.min(24, Number(attrs.episodeCount) || 12);
  const epDurationSec = Math.max(60, (Number(attrs.episodeLength) || 24) * 60);
  const score100 = Number(attrs.averageRating) || 78;
  const rating = Math.min(5, Math.max(3.0, Number((score100 / 20).toFixed(1))));

  const trailer = attrs.youtubeVideoId
    ? {
        id: String(attrs.youtubeVideoId),
        site: 'youtube',
      }
    : undefined;

  const episodes = Array.from({ length: epCount }, (_, i) => {
    const epNum = i + 1;
    const epTitle = isMovie ? `Feature Film — ${title}` : `Episode ${epNum}`;
    return {
      id: `${id}-e${epNum}`,
      seasonNumber: 1,
      episodeNumber: epNum,
      title: epTitle,
      synopsis: synopsis.slice(0, 180) + (synopsis.length > 180 ? '...' : ''),
      durationSeconds: epDurationSec,
      introStartSec: 6,
      introEndSec: 18,
      airDate: String(startYear),
      thumbnailUrl: bannerUrl || posterUrl,
      subtitles: buildSubtitles(epTitle, epNum, synopsis),
    };
  });

  return {
    id,
    sourceType: 'kitsu',
    mergedSources: ['Kitsu'],
    title,
    japaneseTitle,
    tagline: synopsis.split('.')[0]?.slice(0, 120) || String(startYear),
    synopsis,
    posterUrl,
    bannerUrl,
    format: isMovie ? 'Movie' : 'Series',
    demographic: 'Shonen',
    genres: ['Action', 'Adventure'],
    studio: 'Kitsu Indexed',
    director: 'Series Director',
    releaseYear: Number.isFinite(startYear) ? startYear : 2024,
    releaseSeason: 'Fall',
    seasonLabel: `${Number.isFinite(startYear) ? startYear : 2024}`,
    audioTracks: ['sub'],
    subtitleLanguages: ['en', 'es', 'ja-romaji'],
    rating,
    ratingCount: Number(attrs.userCount) || 2500,
    isSimulcast: attrs.status === 'current',
    simulcastDay: 'Sun',
    simulcastTimeJst: '22:00 JST',
    maturityRating: attrs.ageRating === 'R' ? 'TV-MA' : 'TV-14',
    particleTheme: 'embers',
    accentColor: '#F47521',
    seasons: 1,
    trailer,
    externalLinks: [
      {
        site: 'Kitsu',
        url: `https://kitsu.io/anime/${attrs.slug || item.id}`,
        type: 'INFO',
      },
    ],
    cast: [{ character: 'Main Cast', voiceActorJa: 'Japanese Cast' }],
    episodes,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapTVMazeShow(show: any) {
  const id = `tvm-${show.id}`;
  const title = show.name || `Show #${show.id}`;
  const synopsis = cleanDescription(show.summary);
  const rawPoster = show.image?.original || show.image?.medium;
  const posterUrl = toProxyImageUrl(rawPoster);
  const genres: string[] = show.genres?.length ? show.genres : ['Anime'];
  const year = show.premiered ? Number(String(show.premiered).slice(0, 4)) : 2024;
  const rating10 = Number(show.rating?.average) || 7.6;
  const rating = Math.min(5, Math.max(3.0, Number((rating10 / 2).toFixed(1))));
  const imdbId = show.externals?.imdb ? String(show.externals.imdb) : undefined;

  const externalLinks = [
    ...(imdbId
      ? [{ site: 'IMDb', url: `https://www.imdb.com/title/${imdbId}`, type: 'INFO' }]
      : []),
    {
      site: 'TVMaze',
      url: show.url || `https://www.tvmaze.com/shows/${show.id}`,
      type: 'INFO',
    },
  ];

  const epCount = 12;
  const episodes = Array.from({ length: epCount }, (_, i) => {
    const epNum = i + 1;
    const epTitle = `Episode ${epNum}`;
    return {
      id: `${id}-e${epNum}`,
      seasonNumber: 1,
      episodeNumber: epNum,
      title: epTitle,
      synopsis: synopsis.slice(0, 180),
      durationSeconds: Math.max(60, (Number(show.averageRuntime) || 24) * 60),
      introStartSec: 6,
      introEndSec: 18,
      airDate: show.premiered || String(year),
      thumbnailUrl: posterUrl,
      subtitles: buildSubtitles(epTitle, epNum, synopsis),
    };
  });

  return {
    id,
    imdbId,
    sourceType: 'tvmaze',
    mergedSources: imdbId ? ['TVMaze', 'IMDb'] : ['TVMaze'],
    title,
    japaneseTitle: title,
    tagline: synopsis.split('.')[0]?.slice(0, 120) || String(year),
    synopsis,
    posterUrl,
    bannerUrl: posterUrl,
    format: 'Series',
    demographic: 'Shonen',
    genres,
    studio: show.network?.name || show.webChannel?.name || 'Broadcast Network',
    director: 'Series Director',
    releaseYear: Number.isFinite(year) ? year : 2024,
    releaseSeason: 'Fall',
    seasonLabel: `${Number.isFinite(year) ? year : 2024}`,
    audioTracks: ['sub'],
    subtitleLanguages: ['en', 'es', 'ja-romaji'],
    rating,
    ratingCount: Number(show.weight) * 50 || 2000,
    isSimulcast: show.status === 'Running',
    simulcastDay: 'Sun',
    simulcastTimeJst: '22:00 JST',
    maturityRating: 'TV-14',
    particleTheme: mapParticleTheme(genres),
    accentColor: '#F47521',
    seasons: 1,
    externalLinks,
    cast: [{ character: 'Main Cast', voiceActorJa: show.network?.name || 'TV Cast' }],
    episodes,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mergeCatalogLists(...lists: any[][]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const byTitle = new Map<string, any>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const byMalId = new Map<number, string>();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ingest = (list: any[]) => {
    for (const item of list) {
      const key = normalizeTitleKey(item.title);
      if (!key) continue;
      const malId = Number(item.malId || 0);
      const matchedKey =
        (byTitle.has(key) ? key : undefined) ||
        (malId > 0 ? byMalId.get(malId) : undefined);

      const existing = matchedKey ? byTitle.get(matchedKey) : undefined;
      if (!existing) {
        byTitle.set(key, item);
        if (malId > 0) byMalId.set(malId, key);
      } else {
        const mergedSources = Array.from(
          new Set([...(existing.mergedSources || []), ...(item.mergedSources || [])])
        );
        const existingLinks = existing.externalLinks || [];
        const newLinks = (item.externalLinks || []).filter(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (nl: any) => !existingLinks.some((el: any) => el.site === nl.site)
        );
        const resolvedKey = matchedKey || key;
        byTitle.set(resolvedKey, {
          ...existing,
          posterUrl: existing.posterUrl || item.posterUrl,
          bannerUrl:
            existing.bannerUrl && existing.bannerUrl !== existing.posterUrl
              ? existing.bannerUrl
              : item.bannerUrl || existing.bannerUrl,
          mergedSources,
          malId: existing.malId || item.malId,
          imdbId: existing.imdbId || item.imdbId,
          anikotoId: existing.anikotoId || item.anikotoId,
          trailer: existing.trailer || item.trailer,
          externalLinks: [...existingLinks, ...newLinks],
        });
        if (malId > 0) byMalId.set(malId, resolvedKey);
      }
    }
  };

  for (const list of lists) {
    if (Array.isArray(list) && list.length > 0) {
      ingest(list);
    }
  }
  return Array.from(byTitle.values());
}

async function queryAniListServer<T>(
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
    signal: AbortSignal.timeout(7000),
  });

  if (!res.ok) {
    throw new Error(`AniList HTTP ${res.status}`);
  }

  const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (json.errors?.length && !json.data) {
    throw new Error(json.errors[0].message);
  }
  if (!json.data) {
    throw new Error('Empty AniList payload');
  }
  return json.data;
}

async function fetchKitsuList(url: string) {
  const res = await fetch(url, {
    headers: { Accept: 'application/vnd.api+json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Kitsu HTTP ${res.status}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as { data?: any[] };
  return (json.data || []).map(mapKitsuMedia);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isAnimatedAnimeTVMazeShow(show: any): boolean {
  if (!show || show.type !== 'Animation') return false;
  const genres: string[] = Array.isArray(show.genres) ? show.genres : [];
  const hasAnimeGenre = genres.some((g) => g.toLowerCase() === 'anime');
  return hasAnimeGenre || show.language === 'Japanese';
}

async function fetchTVMazeSearch(queryText: string) {
  const res = await fetch(
    `${TVMAZE_BASE}/search/shows?q=${encodeURIComponent(queryText)}`,
    {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!res.ok) throw new Error(`TVMaze HTTP ${res.status}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as { show?: any }[];
  return json
    .map((entry) => entry.show)
    .filter(isAnimatedAnimeTVMazeShow)
    .slice(0, 8)
    .map(mapTVMazeShow);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapGhibliFilm(film: any) {
  const id = `ghibli-${film.id}`;
  const title = String(film.title || 'Studio Ghibli Film');
  const japaneseTitle = String(
    film.original_title || film.original_title_romanised || title
  );
  const synopsis = cleanDescription(film.description);
  const posterUrl = toProxyImageUrl(film.image || film.movie_banner);
  const bannerUrl = toProxyImageUrl(film.movie_banner || film.image);
  const releaseYear = Number(film.release_date) || 1995;
  const runtimeMin = Math.max(45, Number(film.running_time) || 105);
  const rtScore = Number(film.rt_score) || 92;
  const rating = Math.min(5, Math.max(3.6, Number((rtScore / 20).toFixed(1))));
  const epTitle = `Feature Film — ${title}`;
  const genres = ['Fantasy', 'Adventure', 'Drama'];

  return {
    id,
    sourceType: 'ghibli',
    mergedSources: ['Studio Ghibli API'],
    title,
    japaneseTitle,
    tagline: `Directed by ${film.director || 'Hayao Miyazaki'} · ${releaseYear}`,
    synopsis,
    posterUrl,
    bannerUrl,
    format: 'Movie',
    demographic: 'Shonen',
    genres,
    studio: 'Studio Ghibli',
    director: String(film.director || 'Hayao Miyazaki'),
    releaseYear,
    releaseSeason: 'Summer',
    seasonLabel: String(releaseYear),
    audioTracks: ['sub', 'dub'],
    subtitleLanguages: ['en', 'es', 'ja-romaji'],
    rating,
    ratingCount: 45000,
    isSimulcast: false,
    maturityRating: 'TV-PG',
    particleTheme: 'petals',
    accentColor: '#38BDF8',
    seasons: 1,
    externalLinks: [
      {
        site: 'Studio Ghibli API',
        url: String(film.url || `${GHIBLI_BASE}/films/${film.id}`),
        type: 'INFO',
      },
    ],
    cast: [
      {
        character: film.producer ? `Produced by ${film.producer}` : 'Studio Ghibli',
        voiceActorJa: String(film.director || 'Hayao Miyazaki'),
      },
    ],
    episodes: [
      {
        id: `${id}-e1`,
        seasonNumber: 1,
        episodeNumber: 1,
        title: epTitle,
        synopsis: synopsis.slice(0, 180) + (synopsis.length > 180 ? '...' : ''),
        durationSeconds: runtimeMin * 60,
        introStartSec: 6,
        introEndSec: 18,
        airDate: String(releaseYear),
        thumbnailUrl: bannerUrl || posterUrl,
        subtitles: buildSubtitles(epTitle, 1, synopsis),
      },
    ],
  };
}

async function fetchGhibliFilms() {
  const cacheKey = 'ghibli_films_v1';
  const cached = getCached<ReturnType<typeof mapGhibliFilm>[]>(cacheKey);
  if (cached) return cached;

  const res = await fetch(`${GHIBLI_BASE}/films`, {
    headers: { Accept: 'application/json', 'User-Agent': 'AnimexAnime/1.0' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Ghibli API HTTP ${res.status}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const list = (await res.json()) as any[];
  const mapped = Array.isArray(list)
    ? list
        .map(mapGhibliFilm)
        .sort((a, b) => b.rating - a.rating || b.releaseYear - a.releaseYear)
    : [];
  setCached(cacheKey, mapped, 60 * 60 * 1000);
  return mapped;
}

const ANIKOTO_ID_REGEX = /^\d{1,9}$/;
const MEGAPLAY_EMBED_ID_REGEX = /^\d{1,12}$/;
const anikotoByAniId = new Map<number, number>();
const anikotoByMalId = new Map<number, number>();
const anikotoByTitle = new Map<string, number>();
const anikotoInFlight = new Map<string, Promise<unknown>>();

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

function decodeHtmlEntities(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => HTML_ENTITY_MAP[name.toLowerCase()] ?? full);
}

function sanitizeMegaPlayUrl(
  rawUrl?: string | null
): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(String(rawUrl).trim());
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'megaplay.buzz' &&
      parsed.pathname.startsWith('/stream/')
    ) {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function parseAnikotoDurationSeconds(raw?: string | null): number {
  if (!raw) return 24 * 60;
  const match = /(\d+)\s*min/i.exec(String(raw));
  const mins = match ? Number(match[1]) : 24;
  return Math.max(60, Math.min(240, Number.isFinite(mins) ? mins : 24) * 60);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function indexAnikotoItem(item: any): void {
  const akId = Number(item?.id || 0);
  if (!Number.isInteger(akId) || akId <= 0) return;

  if (anikotoByTitle.size > 4000) {
    const first = anikotoByTitle.keys().next().value;
    if (first) anikotoByTitle.delete(first);
  }
  if (anikotoByAniId.size > 4000) {
    const first = anikotoByAniId.keys().next().value;
    if (first) anikotoByAniId.delete(first);
  }
  if (anikotoByMalId.size > 4000) {
    const first = anikotoByMalId.keys().next().value;
    if (first) anikotoByMalId.delete(first);
  }

  const aniId = Number(item?.ani_id || 0);
  if (Number.isInteger(aniId) && aniId > 0) {
    anikotoByAniId.set(aniId, akId);
  }
  const malId = Number(item?.mal_id || 0);
  if (Number.isInteger(malId) && malId > 0) {
    anikotoByMalId.set(malId, akId);
  }
  const candidates = [item?.title, item?.alternative];
  for (const c of candidates) {
    const key = normalizeTitleKey(decodeHtmlEntities(c || ''));
    if (key) anikotoByTitle.set(key, akId);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapAnikotoAnime(item: any) {
  const akId = Number(item?.id || 0);
  const aniId = Number(item?.ani_id || 0);
  const malId = Number(item?.mal_id || 0);
  const title = decodeHtmlEntities(item?.title) || `Anime #${akId}`;
  const japaneseTitle = decodeHtmlEntities(item?.native) || decodeHtmlEntities(item?.alternative) || title;
  const synopsis = cleanDescription(decodeHtmlEntities(item?.description || ''));
  const posterUrl = toProxyImageUrl(item?.poster || '') || '';
  const rawBg = item?.background_image ? String(item.background_image).trim() : '';
  const bannerUrl = (rawBg ? toProxyImageUrl(rawBg) : '') || posterUrl;

  const terms = item?.terms_by_type || {};
  const rawGenres: string[] = Array.isArray(terms.genre) ? terms.genre.map(String) : [];
  const genres = rawGenres.length > 0 ? rawGenres : ['Action'];
  const rawTypes: string[] = Array.isArray(terms.type) ? terms.type.map(String) : [];
  const isMovie = rawTypes.some((t) => t.toLowerCase().includes('movie'));
  const studio =
    (Array.isArray(terms.studios) && terms.studios[0] && String(terms.studios[0])) ||
    (Array.isArray(terms.producers) && terms.producers[0] && String(terms.producers[0])) ||
    'Anikoto Catalog';

  const yearNum = Number(item?.year || 0);
  const releaseYear = Number.isFinite(yearNum) && yearNum > 1950 ? yearNum : new Date().getFullYear();
  const releaseSeason = mapSeason(item?.season ? String(item.season) : undefined);
  const seasonLabel = `${releaseSeason} ${releaseYear}`;

  const rawScore = Number(item?.score || 0);
  const rating =
    Number.isFinite(rawScore) && rawScore > 0
      ? Math.min(5, Math.max(2.5, Number((rawScore / 2).toFixed(1))))
      : 4.2;

  const hasSub = Number(item?.is_sub || 0) > 0;
  const hasDub = Number(item?.is_dub || 0) > 0;
  const audioTracks: ('sub' | 'dub')[] = hasDub ? ['sub', 'dub'] : ['sub'];

  const isSimulcast = String(item?.status || '').toLowerCase().includes('airing') && !String(item?.status || '').toLowerCase().includes('finished');
  const nextAirSec = Number(item?.next_air_schedule_time || 0);
  const nextEpNum = Number(item?.next_air_ep || 0);
  const nextAiringEpisode =
    nextAirSec > 0 && nextEpNum > 0
      ? {
          episode: nextEpNum,
          airingAt: nextAirSec,
          timeUntilAiring: Math.max(0, nextAirSec - Math.floor(Date.now() / 1000)),
        }
      : undefined;

  const durationSeconds = parseAnikotoDurationSeconds(item?.duration);
  const parsedEpTotal = Number(item?.episodes || item?.is_sub || item?.is_dub || 0);
  const placeholderCount = isMovie ? 1 : Math.min(24, Math.max(1, parsedEpTotal || 1));
  const episodes = Array.from({ length: placeholderCount }, (_, idx) => {
    const epNum = idx + 1;
    const epTitle = isMovie ? `Feature Film — ${title}` : `Episode ${epNum}`;
    return {
      id: `ak-${akId}-e${epNum}`,
      seasonNumber: 1,
      episodeNumber: epNum,
      title: epTitle,
      synopsis: synopsis.slice(0, 180) + (synopsis.length > 180 ? '...' : ''),
      durationSeconds,
      introStartSec: 6,
      introEndSec: 18,
      airDate: String(item?.aired || seasonLabel),
      thumbnailUrl: bannerUrl || posterUrl,
      subtitles: buildSubtitles(epTitle, epNum, synopsis),
    };
  });

  const rawRating = String(item?.rating || '').toUpperCase();
  const maturityRating =
    rawRating.includes('R+') || rawRating.includes('RX') || rawRating.includes('MA')
      ? 'TV-MA'
      : rawRating.includes('PG-13') || rawRating.includes('R -')
      ? 'TV-14'
      : 'TV-PG';

  const externalLinks: { site: string; url: string; type?: string }[] = [];
  if (aniId > 0) {
    externalLinks.push({ site: 'AniList', url: `https://anilist.co/anime/${aniId}`, type: 'INFO' });
  }
  if (malId > 0) {
    externalLinks.push({ site: 'MyAnimeList', url: `https://myanimelist.net/anime/${malId}`, type: 'INFO' });
  }

  return {
    id: `ak-${akId}`,
    anikotoId: akId,
    ...(aniId > 0 ? { anilistId: aniId } : {}),
    ...(malId > 0 ? { malId } : {}),
    mergedSources: ['Anikoto', 'MegaPlay'],
    sourceType: 'anikoto' as const,
    title,
    japaneseTitle,
    tagline:
      (hasSub || hasDub
        ? `${hasSub ? `${item.is_sub} Sub` : ''}${hasSub && hasDub ? ' · ' : ''}${hasDub ? `${item.is_dub} Dub` : ''} · `
        : '') + (synopsis.split('.')[0]?.slice(0, 90) || seasonLabel),
    synopsis,
    posterUrl,
    bannerUrl,
    format: (isMovie ? 'Movie' : 'Series') as 'Series' | 'Movie',
    demographic: mapDemographic([], genres),
    genres,
    studio,
    director: 'Series Director',
    releaseYear,
    releaseSeason,
    seasonLabel,
    audioTracks,
    subtitleLanguages: ['en', 'es', 'ja-romaji'] as ('en' | 'es' | 'ja-romaji')[],
    rating,
    ratingCount: Math.max(500, Math.round(rating * 1200)),
    isSimulcast,
    ...(nextAiringEpisode ? { nextAiringEpisode } : {}),
    maturityRating: maturityRating as 'TV-PG' | 'TV-14' | 'TV-MA',
    particleTheme: mapParticleTheme(genres),
    accentColor: '#F47521',
    seasons: 1,
    externalLinks,
    cast: [{ character: 'Main Cast', voiceActorJa: studio }],
    episodes,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapAnikotoEpisodes(rawEpisodes: any[], akId: number, fallbackThumb: string, seasonLabel: string, durationSeconds: number, synopsis: string) {
  if (!Array.isArray(rawEpisodes)) return [];
  const mapped = rawEpisodes
    .map((ep, idx) => {
      const epNumRaw = Number(ep?.number);
      const epNum = Number.isFinite(epNumRaw) && epNumRaw > 0 ? epNumRaw : idx + 1;
      const epTitle = decodeHtmlEntities(ep?.title) || `Episode ${epNum}`;
      const embedIdRaw = ep?.episode_embed_id ? String(ep.episode_embed_id).trim() : '';
      const megaplayId = MEGAPLAY_EMBED_ID_REGEX.test(embedIdRaw) ? embedIdRaw : undefined;
      const subUrl =
        sanitizeMegaPlayUrl(ep?.embed_url?.sub) ||
        (!ep?.embed_url?.dub && megaplayId
          ? `https://megaplay.buzz/stream/s-2/${megaplayId}/sub`
          : undefined);
      const dubUrl = sanitizeMegaPlayUrl(ep?.embed_url?.dub);
      const embedUrls =
        subUrl || dubUrl
          ? { ...(subUrl ? { sub: subUrl } : {}), ...(dubUrl ? { dub: dubUrl } : {}) }
          : undefined;
      const airDate = ep?.updated_at ? String(ep.updated_at).slice(0, 10) : seasonLabel;

      return {
        id: `ak-${akId}-e${epNum}`,
        seasonNumber: 1,
        episodeNumber: epNum,
        title: epTitle,
        synopsis: synopsis.slice(0, 180) + (synopsis.length > 180 ? '...' : ''),
        durationSeconds,
        introStartSec: 6,
        introEndSec: 18,
        airDate,
        thumbnailUrl: fallbackThumb,
        ...(megaplayId ? { megaplayId } : {}),
        ...(embedUrls ? { embedUrls } : {}),
        subtitles: buildSubtitles(epTitle, epNum, synopsis),
      };
    })
    .sort((a, b) => a.episodeNumber - b.episodeNumber);

  return mapped;
}

interface AnikotoRecentResult {
  items: ReturnType<typeof mapAnikotoAnime>[];
  pagination: { page: number; perPage: number; total: number; totalPages: number };
}

async function fetchAnikotoRecentPage(page = 1, perPage = 20): Promise<AnikotoRecentResult> {
  const safePage = Math.max(1, Math.min(1000, Math.floor(Number(page) || 1)));
  const safePerPage = Math.max(1, Math.min(30, Math.floor(Number(perPage) || 20)));
  const cacheKey = `anikoto_recent_v1_${safePage}_${safePerPage}`;
  const cached = getCached<AnikotoRecentResult>(cacheKey);
  if (cached) return cached;

  const existing = anikotoInFlight.get(cacheKey);
  if (existing) return existing as Promise<AnikotoRecentResult>;

  const task = (async () => {
    const res = await fetch(
      `${ANIKOTO_BASE}/recent-anime?page=${safePage}&per_page=${safePerPage}`,
      {
        headers: { Accept: 'application/json', 'User-Agent': 'AnimexAnime/1.0' },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) {
      throw new Error(`Anikoto HTTP ${res.status}`);
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json = (await res.json()) as { ok?: boolean; data?: any[]; pagination?: any };
    const rawRows = Array.isArray(json?.data) ? json.data : [];
    const items = rawRows.map((row) => {
      indexAnikotoItem(row);
      return mapAnikotoAnime(row);
    });
    const pag = json?.pagination || {};
    const result: AnikotoRecentResult = {
      items,
      pagination: {
        page: Number(pag.page || safePage),
        perPage: Number(pag.per_page || safePerPage),
        total: Number(pag.total || items.length),
        totalPages: Number(pag.total_pages || 1),
      },
    };
    setCached(cacheKey, result, 10 * 60 * 1000);
    return result;
  })();

  anikotoInFlight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    anikotoInFlight.delete(cacheKey);
  }
}

interface AnikotoSeriesResult {
  anime: ReturnType<typeof mapAnikotoAnime>;
  episodes: ReturnType<typeof mapAnikotoEpisodes>;
}

async function fetchAnikotoSeries(akId: number): Promise<AnikotoSeriesResult | null> {
  if (!Number.isInteger(akId) || akId <= 0 || akId > 999999999) return null;
  const cacheKey = `anikoto_series_v2_${akId}`;
  const cached = getCached<AnikotoSeriesResult | { notFound: true }>(cacheKey);
  if (cached) {
    return 'notFound' in cached ? null : cached;
  }

  const existing = anikotoInFlight.get(cacheKey);
  if (existing) return existing as Promise<AnikotoSeriesResult | null>;

  const task = (async () => {
    const res = await fetch(`${ANIKOTO_BASE}/series/${akId}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'AnimexAnime/1.0' },
      signal: AbortSignal.timeout(9000),
    });
    if (res.status === 404) {
      setCached(cacheKey, { notFound: true }, 5 * 60 * 1000);
      return null;
    }
    if (!res.ok) {
      throw new Error(`Anikoto Series HTTP ${res.status}`);
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json = (await res.json()) as { ok?: boolean; data?: { anime?: any; episodes?: any[] } };
    const rawAnime = json?.data?.anime;
    if (!rawAnime) {
      setCached(cacheKey, { notFound: true }, 5 * 60 * 1000);
      return null;
    }
    indexAnikotoItem(rawAnime);
    const anime = mapAnikotoAnime(rawAnime);
    const durationSeconds = parseAnikotoDurationSeconds(rawAnime.duration);
    const episodes = mapAnikotoEpisodes(
      json?.data?.episodes || [],
      akId,
      anime.bannerUrl || anime.posterUrl,
      anime.seasonLabel,
      durationSeconds,
      anime.synopsis
    );
    const hasDub = episodes.some((e) => Boolean(e.embedUrls?.dub));
    anime.audioTracks = hasDub ? ['sub', 'dub'] : ['sub'];
    if (episodes.length > 0) {
      anime.episodes = episodes;
    }
    const result: AnikotoSeriesResult = { anime, episodes };
    setCached(cacheKey, result, 15 * 60 * 1000);
    return result;
  })();

  anikotoInFlight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    anikotoInFlight.delete(cacheKey);
  }
}

const ANITOON_CACHE_TTL_MS = 30 * 60 * 1000;
const ANITOON_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,160}$/i;
let anitoonInFlight: Promise<ReturnType<typeof mapAniToonItem>[]> | null = null;

function sanitizeHttpsUrl(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function parseYouTubeId(raw?: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '').trim();
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : undefined;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v') || '';
      return /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractAniToonObjects(html: string): any[] {
  const pushRegex = /self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const found: any[] = [];
  const seenSlugs = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = pushRegex.exec(html)) !== null) {
    let chunk: string;
    try {
      chunk = JSON.parse(`"${match[1]}"`) as string;
    } catch {
      continue;
    }
    if (!chunk.includes('"type":"anime"')) continue;

    let searchIdx = 0;
    while (searchIdx < chunk.length) {
      const markerIdx = chunk.indexOf('"type":"anime"', searchIdx);
      if (markerIdx === -1) break;
      searchIdx = markerIdx + 14;

      let candidateStart = chunk.lastIndexOf('{', markerIdx);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let parsedObj: any = null;
      for (let tries = 0; tries < 8 && candidateStart >= 0; tries++) {
        let end = candidateStart;
        let depth = 0;
        let inStr = false;
        let escaped = false;
        while (end < chunk.length) {
          const ch = chunk[end];
          if (inStr) {
            if (escaped) {
              escaped = false;
            } else if (ch === '\\') {
              escaped = true;
            } else if (ch === '"') {
              inStr = false;
            }
          } else {
            if (ch === '"') inStr = true;
            else if (ch === '{') depth++;
            else if (ch === '}') {
              depth--;
              if (depth === 0) break;
            }
          }
          end++;
        }

        if (depth === 0 && end > markerIdx && end < chunk.length) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const obj = JSON.parse(chunk.slice(candidateStart, end + 1)) as any;
            if (obj?.type === 'anime' && typeof obj?.title === 'string' && typeof obj?.slug === 'string') {
              parsedObj = obj;
              break;
            }
          } catch {
            // Try enclosing brace
          }
        }
        candidateStart = chunk.lastIndexOf('{', candidateStart - 1);
      }

      if (parsedObj) {
        const slug = String(parsedObj.slug).trim();
        if (ANITOON_SLUG_REGEX.test(slug) && !seenSlugs.has(slug.toLowerCase())) {
          seenSlugs.add(slug.toLowerCase());
          found.push(parsedObj);
        }
      }
    }
  }

  return found;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapAniToonItem(item: any) {
  const slug = String(item.slug).trim().toLowerCase();
  const id = `at-${slug}`;
  const title = decodeHtmlEntities(item.title) || slug;
  const japaneseTitle = decodeHtmlEntities(item.original_title) || title;
  const synopsis =
    cleanDescription(item.synopsis) || `Featured anime catalog entry for ${title}.`;
  const rawPoster = sanitizeHttpsUrl(item.poster_url);
  const rawBackdrop = sanitizeHttpsUrl(item.backdrop_url);
  const posterUrl = toProxyImageUrl(rawPoster) || toProxyImageUrl(rawBackdrop);
  const bannerUrl = toProxyImageUrl(rawBackdrop) || posterUrl;

  const sourceUrl = sanitizeHttpsUrl(item.source_url);
  const alMatch = sourceUrl ? /anilist\.co\/anime\/(\d+)/i.exec(sourceUrl) : null;
  const anilistId = alMatch ? Number(alMatch[1]) : undefined;

  const releaseDateStr = typeof item.release_date === 'string' ? item.release_date.trim() : '';
  const yearNum = Number(item.year);
  const releaseYear =
    Number.isFinite(yearNum) && yearNum > 1950 && yearNum < 2100
      ? yearNum
      : Number(releaseDateStr.slice(0, 4)) || new Date().getFullYear();

  const monthNum = releaseDateStr.length >= 7 ? Number(releaseDateStr.slice(5, 7)) : 10;
  const releaseSeason: 'Winter' | 'Spring' | 'Summer' | 'Fall' =
    monthNum <= 3 ? 'Winter' : monthNum <= 6 ? 'Spring' : monthNum <= 9 ? 'Summer' : 'Fall';
  const seasonLabel = `${releaseSeason} ${releaseYear}`;

  const rawStatus = String(item.status || '').toLowerCase();
  const isOngoing = rawStatus === 'onging' || rawStatus === 'ongoing' || rawStatus === 'airing';
  const isUpcoming = rawStatus === 'upcoming';
  const statusLabel = isOngoing ? 'Ongoing' : isUpcoming ? 'Upcoming' : 'Catalog';

  const languageStr = typeof item.language === 'string' ? item.language.trim() : '';
  const hasDub = /\b(english|hindi|tamil|telugu|dub|spanish|french|german)\b/i.test(languageStr);
  const audioTracks: ('sub' | 'dub')[] = hasDub ? ['sub', 'dub'] : ['sub'];

  const formatRaw = String(item.format || '').toLowerCase();
  const isMovie = formatRaw.includes('movie') || formatRaw.includes('film');
  const runtimeMin = Number(item.runtime_minutes);
  const durationSeconds =
    Number.isFinite(runtimeMin) && runtimeMin > 0 ? Math.round(runtimeMin * 60) : isMovie ? 5400 : 1440;

  const studio = decodeHtmlEntities(item.studio) || 'Animation Studio';
  const genres =
    Array.isArray(item.genres) && item.genres.length > 0
      ? item.genres.map((g: unknown) => String(g)).filter(Boolean)
      : ['Action', 'Adventure'];

  const ageRaw = String(item.age_rating || '').toUpperCase();
  const maturityRating: 'TV-PG' | 'TV-14' | 'TV-MA' =
    ageRaw.includes('18') || ageRaw.includes('MA') || ageRaw.includes('R')
      ? 'TV-MA'
      : ageRaw.includes('14') || ageRaw.includes('13')
      ? 'TV-14'
      : 'TV-PG';

  const ytId = parseYouTubeId(item.trailer_url);
  const trailer = ytId ? { id: ytId, site: 'youtube' } : undefined;

  const externalLinks = anilistId
    ? [{ site: 'AniList', url: `https://anilist.co/anime/${anilistId}`, type: 'INFO' }]
    : [];

  const taglineParts = [languageStr || (hasDub ? 'Multi-Audio' : 'Subtitled'), statusLabel].filter(Boolean);
  const tagline = taglineParts.join(' · ');

  const episodes = [
    {
      id: `${id}-e1`,
      seasonNumber: 1,
      episodeNumber: 1,
      title: isMovie ? `Feature Film — ${title}` : 'Episode 1',
      synopsis: synopsis.slice(0, 180) + (synopsis.length > 180 ? '...' : ''),
      durationSeconds,
      introStartSec: 6,
      introEndSec: 18,
      airDate: releaseDateStr || seasonLabel,
      thumbnailUrl: bannerUrl || posterUrl,
      subtitles: buildSubtitles('Episode 1', 1, synopsis),
    },
  ];

  return {
    id,
    ...(anilistId ? { anilistId } : {}),
    mergedSources: ['AniToon'],
    sourceType: 'anitoon' as const,
    title,
    japaneseTitle,
    tagline,
    synopsis,
    posterUrl,
    bannerUrl,
    format: (isMovie ? 'Movie' : 'Series') as 'Series' | 'Movie',
    demographic: mapDemographic([], genres),
    genres,
    studio,
    director: 'Series Director',
    releaseYear,
    releaseSeason,
    seasonLabel,
    audioTracks,
    subtitleLanguages: ['en', 'es', 'ja-romaji'] as ('en' | 'es' | 'ja-romaji')[],
    rating: 4.5,
    ratingCount: 1200,
    isSimulcast: isOngoing,
    maturityRating,
    particleTheme: mapParticleTheme(genres),
    accentColor: '#F47521',
    seasons: 1,
    ...(trailer ? { trailer } : {}),
    externalLinks,
    cast: [{ character: 'Main Cast', voiceActorJa: studio }],
    episodes,
  };
}

async function fetchAniToonCatalog(): Promise<ReturnType<typeof mapAniToonItem>[]> {
  const cacheKey = 'anitoon_catalog_v1';
  const cached = getCached<ReturnType<typeof mapAniToonItem>[]>(cacheKey);
  if (cached) return cached;

  if (anitoonInFlight) return anitoonInFlight;

  anitoonInFlight = (async () => {
    const res = await fetch(`${ANITOON_BASE}/anime`, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'AnimexCatalog/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`AniToon HTTP ${res.status}`);
    }
    const html = await res.text();
    const rawItems = extractAniToonObjects(html);
    const items = rawItems.map(mapAniToonItem).filter((item) => Boolean(item.posterUrl || item.bannerUrl));
    if (items.length > 0) {
      setCached(cacheKey, items, ANITOON_CACHE_TTL_MS);
    }
    return items;
  })();

  try {
    return await anitoonInFlight;
  } finally {
    anitoonInFlight = null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapShikimoriAnime(item: any) {
  const id = `sh-${item.id}`;
  const title = String(item.name || `Anime #${item.id}`);
  const rawImg = item.image?.original || item.image?.preview || '';
  const fullImgUrl = rawImg
    ? rawImg.startsWith('http')
      ? rawImg
      : `https://shikimori.one${rawImg}`
    : '';
  const posterUrl = toProxyImageUrl(fullImgUrl);
  const year = item.aired_on ? Number(String(item.aired_on).slice(0, 4)) : 2024;
  const isMovie = String(item.kind || '').toLowerCase() === 'movie';
  const score10 = Number(item.score) || 7.8;
  const rating = Math.min(5, Math.max(3.0, Number((score10 / 2).toFixed(1))));
  const epCount = isMovie
    ? 1
    : Math.min(24, Math.max(1, Number(item.episodes || item.episodes_aired || 12)));
  const synopsis = `${title} (${item.kind?.toUpperCase() || 'TV'}, ${year}) — indexed via Shikimori anime catalog.`;

  const episodes = Array.from({ length: epCount }, (_, i) => {
    const epNum = i + 1;
    const epTitle = isMovie ? `Feature Film — ${title}` : `Episode ${epNum}`;
    return {
      id: `${id}-e${epNum}`,
      seasonNumber: 1,
      episodeNumber: epNum,
      title: epTitle,
      synopsis,
      durationSeconds: 1440,
      introStartSec: 6,
      introEndSec: 18,
      airDate: item.aired_on || String(year),
      thumbnailUrl: posterUrl,
      subtitles: buildSubtitles(epTitle, epNum, synopsis),
    };
  });

  return {
    id,
    malId: Number(item.id) || undefined,
    sourceType: 'shikimori',
    mergedSources: ['Shikimori'],
    title,
    japaneseTitle: title,
    tagline: `${String(item.kind || 'TV').toUpperCase()} · ${year}`,
    synopsis,
    posterUrl,
    bannerUrl: posterUrl,
    format: isMovie ? 'Movie' : 'Series',
    demographic: 'Shonen',
    genres: ['Action', 'Adventure'],
    studio: 'Shikimori Indexed',
    director: 'Series Director',
    releaseYear: Number.isFinite(year) ? year : 2024,
    releaseSeason: 'Fall',
    seasonLabel: String(Number.isFinite(year) ? year : 2024),
    audioTracks: ['sub'],
    subtitleLanguages: ['en', 'es', 'ja-romaji'],
    rating,
    ratingCount: 3500,
    isSimulcast: item.status === 'ongoing',
    simulcastDay: 'Sun',
    simulcastTimeJst: '22:00 JST',
    maturityRating: 'TV-14',
    particleTheme: 'embers',
    accentColor: '#F47521',
    seasons: 1,
    externalLinks: [
      {
        site: 'Shikimori',
        url: item.url
          ? `https://shikimori.one${item.url}`
          : `https://shikimori.one/animes/${item.id}`,
        type: 'INFO',
      },
      {
        site: 'MyAnimeList',
        url: `https://myanimelist.net/anime/${item.id}`,
        type: 'INFO',
      },
    ],
    cast: [{ character: 'Main Cast', voiceActorJa: 'Japanese Cast' }],
    episodes,
  };
}

async function fetchShikimoriSearch(queryText: string) {
  const res = await fetch(
    `${SHIKIMORI_BASE}/animes?search=${encodeURIComponent(queryText)}&limit=10&order=popularity&censored=true`,
    {
      headers: { Accept: 'application/json', 'User-Agent': 'AnimexAnime/1.0' },
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!res.ok) throw new Error(`Shikimori HTTP ${res.status}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any[];
  return Array.isArray(json)
    ? json
        .map(mapShikimoriAnime)
        .filter((item) => Boolean(item.posterUrl))
    : [];
}

let googleCertCache: { certs: Record<string, string>; expiresAt: number } = {
  certs: {},
  expiresAt: 0,
};

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && Date.now() < googleCertCache.expiresAt && Object.keys(googleCertCache.certs).length > 0) {
    return googleCertCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(6000) }
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Google auth certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  googleCertCache = {
    certs,
    expiresAt: Date.now() + maxAgeSec * 1000,
  };
  return certs;
}

interface VerifiedFirebaseClaims {
  sub: string;
  email: string;
  email_verified: boolean;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseClaims | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    let certs = await getFirebasePublicCerts(false);
    let cert = certs[header.kid];
    if (!cert) {
      certs = await getFirebasePublicCerts(true);
      cert = certs[header.kid];
    }
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureValid = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
    if (!signatureValid) return null;

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<VerifiedFirebaseClaims>;
    const nowSec = Math.floor(Date.now() / 1000);

    if (
      payload.aud !== FIREBASE_PROJECT_ID ||
      payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      payload.email_verified !== true ||
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300
    ) {
      return null;
    }

    return payload as VerifiedFirebaseClaims;
  } catch {
    return null;
  }
}

async function requireStudioAdmin(
  req: express.Request,
  res: express.Response
): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) {
    res.status(401).json({ error: 'Missing admin authorization token.' });
    return null;
  }

  const token = match[1].trim();
  const claims = await verifyFirebaseIdToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Invalid or expired Firebase session.' });
    return null;
  }

  if (claims.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return { uid: claims.sub, email: claims.email };
  }

  // Verify delegated admin membership via Firestore REST API using caller's own verified ID token
  try {
    const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID
    )}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/admins/${encodeURIComponent(
      claims.sub
    )}`;
    const docRes = await fetch(adminDocUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (docRes.ok) {
      return { uid: claims.sub, email: claims.email };
    }
  } catch {
    // Fall through to 403
  }

  res.status(403).json({ error: 'Administrator access required.' });
  return null;
}

async function createAppServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  const isProd = process.env.NODE_ENV === 'production';

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Same-origin image proxy for anime posters, banners, and episode stills
  app.get('/api/image', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    if (!rawUrl) {
      res.status(400).send('Missing url');
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).send('Invalid url');
      return;
    }

    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      !ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      res.status(403).send('Host not allowed');
      return;
    }

    try {
      const upstream = await fetch(parsed.toString(), {
        headers: {
          'User-Agent': 'AnimexAnime/1.0',
          Accept: 'image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!upstream.ok) {
        res.status(upstream.status).send('Image fetch failed');
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(502).send('Image proxy error');
    }
  });

  app.get('/api/anime/home', async (_req, res) => {
    const cacheKey = 'home_merged_v5';
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const query = `
      query HomeCatalog {
        trending: Page(page: 1, perPage: 25) {
          media(type: ANIME, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
        simulcasts: Page(page: 1, perPage: 16) {
          media(type: ANIME, status: RELEASING, sort: [POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
        movies: Page(page: 1, perPage: 8) {
          media(type: ANIME, format: MOVIE, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FIELDS}
          }
        }
      }
    `;

    // Fetch AniList, Kitsu, Studio Ghibli, Anikoto, and AniToon concurrently and merge results
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [anilistRes, kitsuTrendingRes, kitsuCurrentRes, ghibliRes, anikotoRes, anitoonRes] = await Promise.allSettled([
      queryAniListServer<any>(query),
      fetchKitsuList(`${KITSU_BASE}/anime?page[limit]=12&sort=-userCount`),
      fetchKitsuList(`${KITSU_BASE}/anime?filter[status]=current&page[limit]=10&sort=-userCount`),
      fetchGhibliFilms(),
      fetchAnikotoRecentPage(1, 24),
      fetchAniToonCatalog(),
    ]);

    const alTrending =
      anilistRes.status === 'fulfilled'
        ? (anilistRes.value.trending?.media || []).map(mapAniListMedia)
        : [];
    const alSimulcasts =
      anilistRes.status === 'fulfilled'
        ? (anilistRes.value.simulcasts?.media || []).map(mapAniListMedia)
        : [];
    const alMovies =
      anilistRes.status === 'fulfilled'
        ? (anilistRes.value.movies?.media || []).map(mapAniListMedia)
        : [];

    const ktTrending =
      kitsuTrendingRes.status === 'fulfilled' ? kitsuTrendingRes.value : [];
    const ktCurrent =
      kitsuCurrentRes.status === 'fulfilled' ? kitsuCurrentRes.value : [];
    const ghibli =
      ghibliRes.status === 'fulfilled' ? ghibliRes.value : [];
    const anikotoRecent =
      anikotoRes.status === 'fulfilled' ? anikotoRes.value.items : [];
    const anitoon =
      anitoonRes.status === 'fulfilled' ? anitoonRes.value : [];

    const trending = mergeCatalogLists(alTrending, ktTrending);
    const simulcasts = mergeCatalogLists(alSimulcasts, ktCurrent);
    const movies = alMovies;

    if (
      trending.length === 0 &&
      simulcasts.length === 0 &&
      ghibli.length === 0 &&
      anikotoRecent.length === 0 &&
      anitoon.length === 0
    ) {
      res.status(502).json({ error: 'Upstream catalog unavailable' });
      return;
    }

    const bundle = {
      trending,
      simulcasts,
      movies,
      ghibli,
      anikotoRecent,
      anitoon,
      source: alTrending.length > 0 ? 'merged' : anitoon.length > 0 ? 'anitoon' : anikotoRecent.length > 0 ? 'anikoto' : 'kitsu',
    };
    setCached(cacheKey, bundle);
    res.json(bundle);
  });

  app.get('/api/anitoon/catalog', async (_req, res) => {
    try {
      const items = await fetchAniToonCatalog();
      res.json({ items });
    } catch {
      res.status(502).json({ error: 'Unable to reach AniToon catalog right now.' });
    }
  });

  app.get('/api/anikoto/recent', async (req, res) => {
    const page = Math.max(1, Math.min(1000, Math.floor(Number(req.query.page) || 1)));
    const perPage = Math.max(
      1,
      Math.min(30, Math.floor(Number(req.query.per_page || req.query.perPage) || 20))
    );
    try {
      const result = await fetchAnikotoRecentPage(page, perPage);
      res.json(result);
    } catch {
      res.status(502).json({ error: 'Unable to reach Anikoto catalog right now.' });
    }
  });

  app.get('/api/anikoto/series/:id', async (req, res) => {
    const rawId = String(req.params.id || '').trim();
    if (!ANIKOTO_ID_REGEX.test(rawId)) {
      res.status(400).json({ error: 'Series ID must be a positive number.' });
      return;
    }
    const akId = Number(rawId);
    if (!Number.isInteger(akId) || akId <= 0) {
      res.status(400).json({ error: 'Series ID must be a positive number.' });
      return;
    }
    try {
      const result = await fetchAnikotoSeries(akId);
      if (!result) {
        res.status(404).json({ error: 'Series not found on Anikoto.' });
        return;
      }
      res.json(result);
    } catch {
      res.status(502).json({ error: 'Unable to load Anikoto series right now.' });
    }
  });

  app.get('/api/anime/page', async (req, res) => {
    const page = Math.max(1, Math.min(20, Number(req.query.page) || 1));
    const perPage = Math.max(5, Math.min(30, Number(req.query.perPage) || 24));
    const cacheKey = `page_merged_${page}_${perPage}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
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

    const kitsuOffset = (page - 1) * 10;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [alRes, ktRes] = await Promise.allSettled([
      queryAniListServer<any>(query, { page, perPage }),
      fetchKitsuList(
        `${KITSU_BASE}/anime?page[limit]=10&page[offset]=${kitsuOffset}&sort=-userCount`
      ),
    ]);

    const alItems =
      alRes.status === 'fulfilled'
        ? (alRes.value.Page?.media || []).map(mapAniListMedia)
        : [];
    const ktItems = ktRes.status === 'fulfilled' ? ktRes.value : [];
    const items = mergeCatalogLists(alItems, ktItems);

    if (items.length === 0) {
      res.status(502).json({ error: 'Failed to load catalog page' });
      return;
    }

    const payload = {
      items,
      page,
      hasNextPage:
        alRes.status === 'fulfilled'
          ? Boolean(alRes.value.Page?.pageInfo?.hasNextPage)
          : ktItems.length > 0,
    };
    setCached(cacheKey, payload);
    res.json(payload);
  });

  app.get('/api/anime/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const genresRaw = String(req.query.genres || '').trim();
    const genres = genresRaw
      ? genresRaw
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean)
      : [];
    const perPage = Math.max(5, Math.min(30, Number(req.query.perPage) || 24));
    const cacheKey = `search_merged_v4_${q.toLowerCase()}_${genres.join('|')}_${perPage}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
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
      ...(q ? { search: q } : {}),
      ...(genres.length > 0 ? { genreIn: genres } : {}),
    };

    const kitsuUrl = q
      ? `${KITSU_BASE}/anime?filter[text]=${encodeURIComponent(q)}&page[limit]=10`
      : genres.length > 0
      ? `${KITSU_BASE}/anime?filter[categories]=${encodeURIComponent(genres[0].toLowerCase())}&page[limit]=10&sort=-userCount`
      : `${KITSU_BASE}/anime?page[limit]=10&sort=-userCount`;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [alRes, ktRes, tvmRes, shRes, ghRes] = await Promise.allSettled([
      queryAniListServer<any>(query, variables),
      fetchKitsuList(kitsuUrl),
      q ? fetchTVMazeSearch(q) : Promise.resolve([]),
      q ? fetchShikimoriSearch(q) : Promise.resolve([]),
      q ? fetchGhibliFilms() : Promise.resolve([]),
    ]);

    const alItems =
      alRes.status === 'fulfilled'
        ? (alRes.value.Page?.media || []).map(mapAniListMedia)
        : [];
    const ktItems = ktRes.status === 'fulfilled' ? ktRes.value : [];
    const tvmItems = tvmRes.status === 'fulfilled' ? tvmRes.value : [];
    const shItems = shRes.status === 'fulfilled' ? shRes.value : [];
    const qLower = q.toLowerCase();
    const ghItems =
      ghRes.status === 'fulfilled' && qLower
        ? ghRes.value.filter(
            (film) =>
              film.title.toLowerCase().includes(qLower) ||
              film.japaneseTitle.toLowerCase().includes(qLower) ||
              film.director.toLowerCase().includes(qLower) ||
              'studio ghibli'.includes(qLower) ||
              qLower.includes('ghibli')
          )
        : [];

    // Ensure genre filter applies cleanly across merged sources
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const applyGenreFilter = (items: any[]) =>
      genres.length > 0
        ? items.filter((it) =>
            genres.some((g) =>
              it.genres.some((ig: string) => ig.toLowerCase() === g.toLowerCase())
            )
          )
        : items;

    const merged = mergeCatalogLists(
      alItems,
      genres.length > 0 ? applyGenreFilter(ktItems) : ktItems,
      genres.length > 0 ? applyGenreFilter(tvmItems) : tvmItems,
      genres.length > 0 ? applyGenreFilter(shItems) : shItems,
      genres.length > 0 ? applyGenreFilter(ghItems) : ghItems
    );

    const payload = { items: merged, source: 'merged' };
    setCached(cacheKey, payload, 5 * 60 * 1000);
    res.json(payload);
  });

  app.get('/api/anime/by-ids', async (req, res) => {
    const raw = String(req.query.ids || '');
    const ids = Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n) && n > 0)
      )
    ).slice(0, 25);

    if (ids.length === 0) {
      res.json({ items: [] });
      return;
    }

    const cacheKey = `ids_${ids.join(',')}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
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

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await queryAniListServer<any>(query, { ids });
      const payload = { items: (data.Page?.media || []).map(mapAniListMedia) };
      setCached(cacheKey, payload);
      res.json(payload);
    } catch {
      res.json({ items: [] });
    }
  });

  app.get('/api/anime/genre-covers', async (_req, res) => {
    const cacheKey = 'genre_covers_v1';
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const genreList = [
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

    const aliases = genreList
      .map(
        (g, idx) => `
          g_${idx}: Page(page: 1, perPage: 8) {
            media(type: ANIME, genre_in: ["${g}"], isAdult: false, sort: [POPULARITY_DESC, SCORE_DESC]) {
              id
              title { english romaji }
              bannerImage
              coverImage { extraLarge }
            }
          }
        `
      )
      .join('\n');

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await queryAniListServer<any>(`query GenreCovers { ${aliases} }`);
      const usedIds = new Set<number>();
      const usedUrls = new Set<string>();
      const covers: Record<string, { coverUrl: string; title: string }> = {};

      genreList.forEach((genre, idx) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const items: any[] = data?.[`g_${idx}`]?.media || [];
        const chosen =
          items.find(
            (m) => m.bannerImage && !usedIds.has(m.id) && !usedUrls.has(m.bannerImage)
          ) ||
          items.find((m) => m.bannerImage && !usedUrls.has(m.bannerImage)) ||
          items.find(
            (m) => m.coverImage?.extraLarge && !usedIds.has(m.id)
          ) ||
          items[0];

        if (chosen) {
          usedIds.add(chosen.id);
          const rawUrl = chosen.bannerImage || chosen.coverImage?.extraLarge;
          if (rawUrl) {
            usedUrls.add(rawUrl);
            covers[genre] = {
              coverUrl: toProxyImageUrl(rawUrl),
              title: chosen.title?.english || chosen.title?.romaji || genre,
            };
          }
        }
      });

      const payload = { covers };
      setCached(cacheKey, payload, 30 * 60 * 1000);
      res.json(payload);
    } catch {
      res.json({ covers: {} });
    }
  });

  // Trace.moe Anime Scene / Screenshot Finder
  app.post('/api/anime/trace-scene', express.json({ limit: '10mb' }), async (req, res) => {
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';

    if (!imageUrl && !imageBase64) {
      res.status(400).json({ error: 'Provide an anime screenshot image URL or file.' });
      return;
    }

    try {
      let traceRes: Response;
      if (imageUrl) {
        let parsed: URL;
        try {
          parsed = new URL(imageUrl);
        } catch {
          res.status(400).json({ error: 'Invalid screenshot URL.' });
          return;
        }
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          res.status(400).json({ error: 'Only HTTP/HTTPS image URLs are supported.' });
          return;
        }
        traceRes = await fetch(
          `${TRACEMOE_BASE}/search?anilistInfo&cutBorders&url=${encodeURIComponent(parsed.toString())}`,
          { signal: AbortSignal.timeout(12000) }
        );
      } else {
        const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(imageBase64);
        if (!match) {
          res.status(400).json({ error: 'Invalid base64 image payload.' });
          return;
        }
        const mime = match[1];
        const buf = Buffer.from(match[2], 'base64');
        if (buf.length === 0 || buf.length > 8 * 1024 * 1024) {
          res.status(400).json({ error: 'Image must be under 8 MB.' });
          return;
        }
        traceRes = await fetch(`${TRACEMOE_BASE}/search?anilistInfo&cutBorders`, {
          method: 'POST',
          headers: { 'Content-Type': mime },
          body: buf,
          signal: AbortSignal.timeout(15000),
        });
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json = (await traceRes.json().catch(() => null)) as { error?: string; result?: any[] } | null;
      if (!traceRes.ok || json?.error) {
        res.status(traceRes.ok ? 400 : traceRes.status).json({
          error: json?.error || 'Trace.moe scene search failed.',
        });
        return;
      }

      const matches = (json?.result || [])
        .filter((r) => !r?.anilist?.isAdult)
        .slice(0, 6)
        .map((r) => ({
          anilistId: Number(r.anilist?.id || 0),
          malId: r.anilist?.idMal ? Number(r.anilist.idMal) : undefined,
          title:
            r.anilist?.title?.english ||
            r.anilist?.title?.romaji ||
            r.anilist?.title?.native ||
            r.filename ||
            'Matched Anime',
          nativeTitle: r.anilist?.title?.native || undefined,
          episode: r.episode ?? null,
          fromSeconds: Math.max(0, Math.round(Number(r.from || 0))),
          toSeconds: Math.max(0, Math.round(Number(r.to || 0))),
          similarity: Number(r.similarity || 0),
          videoUrl: String(r.video || ''),
          imageUrl: toProxyImageUrl(r.image),
          isAdult: Boolean(r.anilist?.isAdult),
        }))
        .filter((m) => m.anilistId > 0);

      res.json({ matches });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach Trace.moe scene search.',
      });
    }
  });

  // AnimeChan Quotes endpoint (random or filtered by anime title)
  app.get('/api/anime/quote', async (req, res) => {
    const title = String(req.query.title || '').trim();
    const bypassCache = req.query.fresh === '1';
    const cacheKey = `quote_${normalizeTitleKey(title || 'random')}`;

    if (!bypassCache && title) {
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const fetchQuote = async (animeParam?: string) => {
      const url = animeParam
        ? `${ANIMECHAN_BASE}/quotes/random?anime=${encodeURIComponent(animeParam)}`
        : `${ANIMECHAN_BASE}/quotes/random`;
      const qRes = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'AnimexAnime/1.0' },
        signal: AbortSignal.timeout(5000),
      });
      if (!qRes.ok) return null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json = (await qRes.json()) as { status?: string; data?: any };
      if (!json?.data?.content) return null;
      return {
        content: String(json.data.content),
        character: String(json.data.character?.name || 'Unknown Character'),
        anime: String(json.data.anime?.name || animeParam || 'Anime'),
      };
    };

    try {
      let quote = title ? await fetchQuote(title) : null;
      const matchedQuery = Boolean(quote && title);
      if (!quote && !title) {
        quote = await fetchQuote();
      }
      if (!quote) {
        res.json({ quote: null });
        return;
      }
      const payload = { quote: { ...quote, matchedQuery } };
      if (title) {
        setCached(cacheKey, payload, 15 * 60 * 1000);
      }
      res.json(payload);
    } catch {
      res.json({ quote: null });
    }
  });

  // IMDb/TVMaze + MyAnimeList (Jikan) + Kitsu + AniList merged episode & detail enrichment endpoint
  app.get('/api/anime/details', async (req, res) => {
    const id = String(req.query.id || '').trim();
    const title = String(req.query.title || '').trim();
    const queryAkIdRaw = String(req.query.anikotoId || '').trim();
    const queryAlIdRaw = String(req.query.anilistId || '').trim();
    const queryAlId = /^\d{1,9}$/.test(queryAlIdRaw) ? Number(queryAlIdRaw) : undefined;
    const forceRefresh = req.query.refresh === '1';
    if (!title) {
      res.status(400).json({ error: 'Missing title' });
      return;
    }

    const akMatch = /^ak-(\d+)$/.exec(id);
    const initialAkId = akMatch
      ? Number(akMatch[1])
      : ANIKOTO_ID_REGEX.test(queryAkIdRaw)
      ? Number(queryAkIdRaw)
      : undefined;

    const cacheKey = `details_v15_${id}_${initialAkId || 0}_${queryAlId || 0}_${normalizeTitleKey(title)}`;
    if (!forceRefresh) {
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    // Query TVMaze in parallel (IMDb externals + episodes, cached per show ID for 60 min)
    const fetchTVMazeDetail = async () => {
      const seasonMatch = /\b(?:Season\s+(\d+)|(\d+)(?:nd|rd|th)\s+Season)\b/i.exec(title);
      const requestedSeasonNum = seasonMatch
        ? Number(seasonMatch[1] || seasonMatch[2])
        : null;
      const baseTitle = title
        .replace(/\b(?:Season\s+\d+|\d+(?:nd|rd|th)\s+Season|Part\s+\d+)\b/gi, '')
        .replace(/[:\-–\s]+$/, '')
        .trim();

      const searchQueries =
        baseTitle && baseTitle.toLowerCase() !== title.toLowerCase()
          ? [title, baseTitle]
          : [title];

      const searchOne = async (q: string) => {
        const sCacheKey = `tvm_search_v1_${normalizeTitleKey(q)}`;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const cachedHit = getCached<any>(sCacheKey);
        if (cachedHit) return 'miss' in cachedHit ? null : cachedHit;
        try {
          const searchRes = await fetch(
            `${TVMAZE_BASE}/search/shows?q=${encodeURIComponent(q)}`,
            { signal: AbortSignal.timeout(2200) }
          );
          if (!searchRes.ok) return null;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const list = (await searchRes.json()) as { show?: any }[];
          const targetKey = normalizeTitleKey(q);
          const animatedMatches = list
            .map((e) => e.show)
            .filter(isAnimatedAnimeTVMazeShow);
          const candidate =
            animatedMatches.find((s) => normalizeTitleKey(s.name || '') === targetKey) ||
            animatedMatches[0] ||
            null;
          setCached(sCacheKey, candidate || { miss: true }, 60 * 60 * 1000);
          return candidate;
        } catch {
          return null;
        }
      };

      // Run exact title + base title searches concurrently instead of sequentially
      const searchHits = await Promise.all(searchQueries.map((q) => searchOne(q)));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let best: any = null;
      let usedBaseFallback = false;
      for (let qi = 0; qi < searchHits.length; qi++) {
        if (searchHits[qi]?.id) {
          best = searchHits[qi];
          usedBaseFallback = qi > 0;
          break;
        }
      }

      if (!best?.id) return null;
      const epsCacheKey = `tvm_eps_v1_${best.id}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let rawEps = getCached<any[]>(epsCacheKey);
      if (!rawEps) {
        try {
          const epsRes = await fetch(`${TVMAZE_BASE}/shows/${best.id}/episodes`, {
            signal: AbortSignal.timeout(2500),
          });
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          rawEps = epsRes.ok ? ((await epsRes.json()) as any[]) : [];
          if (rawEps.length > 0) {
            setCached(epsCacheKey, rawEps, 60 * 60 * 1000);
          }
        } catch {
          rawEps = [];
        }
      }
      let eps = rawEps.filter(
        (ep) => typeof ep?.number === 'number' && ep.number > 0
      );
      if (usedBaseFallback && requestedSeasonNum) {
        const seasonScoped = eps.filter(
          (ep) => Number(ep?.season || 1) === requestedSeasonNum
        );
        if (seasonScoped.length > 0) {
          eps = seasonScoped.map((ep) => ({ ...ep, season: 1 }));
        }
      }
      return { show: best, episodes: eps.length > 0 ? eps : rawEps };
    };

    const fetchKitsuDetail = async (fetchAllPages: boolean) => {
      const searchRes = await fetch(
        `${KITSU_BASE}/anime?filter[text]=${encodeURIComponent(title)}&page[limit]=1`,
        {
          headers: { Accept: 'application/vnd.api+json' },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!searchRes.ok) return null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json = (await searchRes.json()) as { data?: any[] };
      const kItem = json.data?.[0];
      if (!kItem?.id) return null;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const allEps: any[] = [];
      let nextUrl: string | null = fetchAllPages
        ? `${KITSU_BASE}/anime/${kItem.id}/episodes?page[limit]=20`
        : null;
      const maxPages = fetchAllPages ? 3 : 0;
      for (let pageIdx = 0; pageIdx < maxPages && nextUrl; pageIdx++) {
        const epsRes = await fetch(nextUrl, {
          headers: { Accept: 'application/vnd.api+json' },
          signal: AbortSignal.timeout(2500),
        });
        if (!epsRes.ok) break;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const epsJson = (await epsRes.json()) as { data?: any[]; links?: { next?: string } };
        if (Array.isArray(epsJson.data)) {
          allEps.push(...epsJson.data);
        }
        nextUrl = epsJson.links?.next || null;
      }

      return { anime: kItem, episodes: allEps };
    };

    const alIdMatch = /^al-(\d+)$/.exec(id);
    const shIdMatch = /^sh-(\d+)$/.exec(id);
    const fetchAniListMetaAndSeasons = async (
      overrideAlId?: number,
      overrideMalId?: number,
      searchTitle?: string
    ) => {
      const alId = overrideAlId || (alIdMatch ? Number(alIdMatch[1]) : undefined);
      const idMal = overrideMalId || (shIdMatch ? Number(shIdMatch[1]) : undefined);
      const cleanedSearch = !alId && !idMal && searchTitle ? searchTitle.trim() : '';
      if (!alId && !idMal && !cleanedSearch) return null;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data = await queryAniListServer<any>(
          `query MediaDetailsWithSeasons($id: Int, $idMal: Int, $search: String) {
            Media(id: $id, idMal: $idMal, search: $search, type: ANIME) {
              id
              idMal
              format
              episodes
              duration
              season
              seasonYear
              status
              startDate { year month day }
              title { english romaji }
              bannerImage
              coverImage { extraLarge }
              trailer { id site thumbnail }
              streamingEpisodes { title thumbnail url site }
              externalLinks { site url type }
              relations {
                edges {
                  relationType
                  node {
                    id
                    idMal
                    type
                    format
                    episodes
                    duration
                    season
                    seasonYear
                    status
                    startDate { year month day }
                    title { english romaji }
                    bannerImage
                    coverImage { extraLarge }
                    streamingEpisodes { title thumbnail url site }
                  }
                }
              }
            }
          }`,
          alId ? { id: alId } : idMal ? { idMal } : { search: cleanedSearch }
        );
        return data?.Media || null;
      } catch {
        return null;
      }
    };

    const fetchJikanEpisodes = async (malId?: number | null) => {
      if (!malId) return [];
      try {
        const epRes = await fetch(`${JIKAN_BASE}/anime/${malId}/episodes?page=1`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(2500),
        });
        if (!epRes.ok) return [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const json = (await epRes.json()) as { data?: any[]; pagination?: { has_next_page?: boolean } };
        const eps = Array.isArray(json.data) ? [...json.data] : [];
        if (json.pagination?.has_next_page && eps.length >= 100) {
          const p2Res = await fetch(`${JIKAN_BASE}/anime/${malId}/episodes?page=2`, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(2500),
          }).catch(() => null);
          if (p2Res?.ok) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const p2Json = (await p2Res.json()) as { data?: any[] };
            if (Array.isArray(p2Json.data)) eps.push(...p2Json.data);
          }
        }
        return eps;
      } catch {
        return [];
      }
    };

    // Resolve Anikoto series early if explicit ID or cached index match exists
    const lookupTitleKey = normalizeTitleKey(title);
    const matchedAkId =
      initialAkId ||
      (alIdMatch ? anikotoByAniId.get(Number(alIdMatch[1])) : undefined) ||
      (shIdMatch ? anikotoByMalId.get(Number(shIdMatch[1])) : undefined) ||
      (lookupTitleKey ? anikotoByTitle.get(lookupTitleKey) : undefined);

    // Fetch Anikoto (when matched), TVMaze, and AniList relations in parallel
    // Pass title immediately when no explicit AniList/MAL ID is present so we don't wait a full round-trip
    const hasExplicitAlOrMal = Boolean(queryAlId || alIdMatch || shIdMatch);
    const [akRes, tvmRes, alMetaInitRes] = await Promise.allSettled([
      matchedAkId ? fetchAnikotoSeries(matchedAkId) : Promise.resolve(null),
      fetchTVMazeDetail(),
      fetchAniListMetaAndSeasons(queryAlId, undefined, hasExplicitAlOrMal ? undefined : title),
    ]);

    let akData = akRes.status === 'fulfilled' ? akRes.value : null;
    const tvmData = tvmRes.status === 'fulfilled' ? tvmRes.value : null;
    let alMedia = alMetaInitRes.status === 'fulfilled' ? alMetaInitRes.value : null;

    // Fallback only if initial AniList call missed and Anikoto provided explicit IDs
    if (!alMedia && akData?.anime && (akData.anime.anilistId || akData.anime.malId)) {
      alMedia = await fetchAniListMetaAndSeasons(akData.anime.anilistId, akData.anime.malId).catch(
        () => null
      );
    }

    const anilistId: number | undefined = alMedia?.id
      ? Number(alMedia.id)
      : alIdMatch
      ? Number(alIdMatch[1])
      : akData?.anime?.anilistId
      ? Number(akData.anime.anilistId)
      : undefined;

    const malId: number | undefined = alMedia?.idMal
      ? Number(alMedia.idMal)
      : shIdMatch
      ? Number(shIdMatch[1])
      : akData?.anime?.malId
      ? Number(akData.anime.malId)
      : undefined;

    // Secondary Anikoto index lookup if AniList revealed a matching malId or aniId
    if (!akData && (alMedia?.id || malId)) {
      const secondaryAkId =
        (alMedia?.id ? anikotoByAniId.get(Number(alMedia.id)) : undefined) ||
        (malId ? anikotoByMalId.get(malId) : undefined);
      if (secondaryAkId) {
        akData = await fetchAnikotoSeries(secondaryAkId).catch(() => null);
      }
    }
    const resolvedAkId = akData?.anime?.anikotoId || matchedAkId;

    const hasPrimaryEpisodes =
      Boolean(akData?.episodes?.length) ||
      Boolean(tvmData?.episodes?.length) ||
      Boolean(alMedia?.streamingEpisodes?.length);

    // Only hit Kitsu/Jikan when we genuinely need missing episodes (never block for optional fallback banners)
    const [ktData, jikanEps] = await Promise.all([
      !hasPrimaryEpisodes
        ? fetchKitsuDetail(true).catch(() => null)
        : Promise.resolve(null),
      !tvmData?.episodes?.length && !akData?.episodes?.length
        ? fetchJikanEpisodes(malId).catch(() => [])
        : Promise.resolve([]),
    ]);

    const tr = alMedia?.trailer;
    const alTrailer =
      tr?.id && tr?.site
        ? {
            id: String(tr.id),
            site: String(tr.site).toLowerCase(),
            thumbnail: tr.thumbnail ? toProxyImageUrl(String(tr.thumbnail)) : undefined,
          }
        : null;

    const ktYoutubeId = ktData?.anime?.attributes?.youtubeVideoId
      ? String(ktData.anime.attributes.youtubeVideoId)
      : undefined;
    const trailer =
      alTrailer ||
      (ktYoutubeId
        ? {
            id: ktYoutubeId,
            site: 'youtube',
            thumbnail: toProxyImageUrl(`https://i.ytimg.com/vi/${ktYoutubeId}/hqdefault.jpg`),
          }
        : undefined);

    const imdbId: string | undefined = tvmData?.show?.externals?.imdb
      ? String(tvmData.show.externals.imdb)
      : undefined;

    const tvmEps = tvmData?.episodes || [];
    const ktEps = ktData?.episodes || [];

    // Build lookup map of AniList streamingEpisodes by episode number (season 1)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const streamEpByNum = new Map<number, any>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (alMedia?.streamingEpisodes || []).forEach((sm: any, idx: number) => {
      const m = /^Episode\s+(\d+)/i.exec(String(sm?.title || ''));
      const num = m ? Number(m[1]) : idx + 1;
      if (num > 0 && !streamEpByNum.has(num)) {
        streamEpByNum.set(num, sm);
      }
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let enrichedEpisodes: any[] = [];
    let hasYearSeasons = false;

    const rawFallbackCover =
      alMedia?.bannerImage ||
      ktData?.anime?.attributes?.coverImage?.original ||
      ktData?.anime?.attributes?.coverImage?.large ||
      trailer?.thumbnail ||
      tvmData?.show?.image?.original ||
      alMedia?.coverImage?.extraLarge ||
      ktData?.anime?.attributes?.posterImage?.large;

    const fallbackCoverThumb = rawFallbackCover
      ? toProxyImageUrl(rawFallbackCover) || undefined
      : undefined;

    const upgradedBannerUrl =
      alMedia?.bannerImage ||
      ktData?.anime?.attributes?.coverImage?.original ||
      ktData?.anime?.attributes?.coverImage?.large ||
      (akData?.anime?.bannerUrl && akData.anime.bannerUrl !== akData.anime.posterUrl
        ? akData.anime.bannerUrl
        : undefined) ||
      trailer?.thumbnail;
    const upgradedPosterUrl =
      alMedia?.coverImage?.extraLarge ||
      ktData?.anime?.attributes?.posterImage?.large ||
      tvmData?.show?.image?.original ||
      akData?.anime?.posterUrl;

    if (tvmEps.length > 0) {
      // Detect year-based TVMaze seasons (e.g. One Piece 1999..2026, Detective Conan, etc.)
      hasYearSeasons = tvmEps.some((ep) => {
        const s = Number(ep?.season || 1);
        return s >= 1950 || s > 50;
      });

      // TVMaze has full multi-season episode lists; enrich with Jikan (MAL filler/recap) & Kitsu & AniList stream links
      enrichedEpisodes = tvmEps.map((tEp, idx) => {
        const seasonNum = hasYearSeasons ? 1 : Number(tEp?.season || 1);
        const epNum = hasYearSeasons ? idx + 1 : Number(tEp?.number || idx + 1);
        const kEp =
          hasYearSeasons || seasonNum === 1 ? ktEps[epNum - 1]?.attributes : undefined;
        const jEp =
          hasYearSeasons || seasonNum === 1 ? jikanEps[epNum - 1] : undefined;
        const sm = hasYearSeasons || seasonNum === 1 ? streamEpByNum.get(epNum) : undefined;
        const epTitle =
          tEp?.name ||
          jEp?.title ||
          kEp?.canonicalTitle ||
          kEp?.titles?.en_us ||
          `Episode ${epNum}`;
        const epSyn = cleanDescription(tEp?.summary || kEp?.synopsis);
        const rawThumb =
          tEp?.image?.original ||
          tEp?.image?.medium ||
          sm?.thumbnail ||
          kEp?.thumbnail?.original ||
          kEp?.thumbnail?.large;
        const durationSeconds = Math.max(
          60,
          Number(tEp?.runtime || kEp?.length || 24) * 60
        );

        return {
          seasonNumber: seasonNum,
          episodeNumber: epNum,
          title: epTitle,
          synopsis: epSyn !== 'Synopsis unavailable.' ? epSyn : undefined,
          airDate:
            tEp?.airdate ||
            (jEp?.aired ? String(jEp.aired).slice(0, 10) : undefined) ||
            kEp?.airdate ||
            undefined,
          durationSeconds,
          thumbnailUrl: rawThumb ? toProxyImageUrl(rawThumb) : fallbackCoverThumb,
          ...(jEp?.filler ? { isFiller: true } : {}),
          ...(jEp?.recap ? { isRecap: true } : {}),
          ...(sm?.url ? { officialUrl: String(sm.url) } : {}),
          ...(sm?.site ? { officialSite: String(sm.site) } : {}),
        };
      });
    } else if (jikanEps.length > 0 || ktEps.length > 0) {
      const count = Math.max(jikanEps.length, ktEps.length);
      const defaultDur = Math.max(60, Number(alMedia?.duration || 24) * 60);
      enrichedEpisodes = Array.from({ length: count }, (_, idx) => {
        const jEp = jikanEps[idx];
        const kEp = ktEps[idx]?.attributes;
        const epNum = Number(jEp?.mal_id || kEp?.number || idx + 1);
        const seasonNum = Number(kEp?.seasonNumber || 1);
        const sm = seasonNum === 1 ? streamEpByNum.get(epNum) : undefined;
        const epTitle =
          jEp?.title ||
          kEp?.canonicalTitle ||
          kEp?.titles?.en_us ||
          `Episode ${epNum}`;
        const epSyn = cleanDescription(kEp?.synopsis);
        const rawThumb = kEp?.thumbnail?.original || kEp?.thumbnail?.large || sm?.thumbnail;
        return {
          seasonNumber: seasonNum,
          episodeNumber: epNum,
          title: epTitle,
          synopsis: epSyn !== 'Synopsis unavailable.' ? epSyn : undefined,
          airDate:
            (jEp?.aired ? String(jEp.aired).slice(0, 10) : undefined) ||
            kEp?.airdate ||
            undefined,
          durationSeconds: Math.max(60, Number(kEp?.length || 0) * 60 || defaultDur),
          thumbnailUrl: rawThumb ? toProxyImageUrl(rawThumb) : fallbackCoverThumb,
          ...(jEp?.filler ? { isFiller: true } : {}),
          ...(jEp?.recap ? { isRecap: true } : {}),
          ...(sm?.url ? { officialUrl: String(sm.url) } : {}),
          ...(sm?.site ? { officialSite: String(sm.site) } : {}),
        };
      });
    }

    // Track per-season AniList / MAL IDs so multi-season series resolve the exact MegaPlay season stream
    const seasonMediaMap = new Map<number, { aniId?: number; malId?: number }>();
    if (anilistId || malId) {
      seasonMediaMap.set(1, { aniId: anilistId, malId });
    }

    interface ServerSeasonMapping {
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

    const ALLOWED_SEASON_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA', 'OVA', 'SPECIAL', 'MOVIE']);
    const SERIES_SEASON_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA']);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const getNodeChronoKey = (node: any): number => {
      const sy = Number(node?.startDate?.year || 0);
      const sm = Number(node?.startDate?.month || 0);
      const sd = Number(node?.startDate?.day || 0);
      if (sy > 0) return sy * 10000 + sm * 100 + sd;
      const seasonYear = Number(node?.seasonYear || 0);
      if (seasonYear > 0) {
        const sOffset =
          node?.season === 'WINTER' ? 1 : node?.season === 'SPRING' ? 4 : node?.season === 'SUMMER' ? 7 : 10;
        return seasonYear * 10000 + sOffset * 100;
      }
      return 99990000 + Number(node?.id || 0);
    };

    // Walk full PREQUEL/SEQUEL chain (bounded hops, cached 60m) so Season 3 also sees Season 1 & 2
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const collectFranchiseNodes = async (seed: any): Promise<any[]> => {
      const seedId = Number(seed?.id || 0);
      if (!seedId) return [];
      const chainCacheKey = `franchise_chain_v1_${seedId}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const cachedChain = getCached<any[]>(chainCacheKey);
      if (cachedChain) return cachedChain;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nodeMap = new Map<number, any>();
      nodeMap.set(seedId, seed);
      const visitedRelations = new Set<number>([seedId]);
      const frontier = new Set<number>();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ingestEdges = (media: any) => {
        for (const edge of media?.relations?.edges || []) {
          const rel = edge?.relationType;
          const node = edge?.node;
          if (rel !== 'PREQUEL' && rel !== 'SEQUEL') continue;
          if (node?.type !== 'ANIME' || !ALLOWED_SEASON_FORMATS.has(String(node?.format || ''))) continue;
          const nId = Number(node?.id || 0);
          if (!nId) continue;
          if (!nodeMap.has(nId)) nodeMap.set(nId, node);
          if (!visitedRelations.has(nId) && nodeMap.size < 16) {
            frontier.add(nId);
          }
        }
      };

      ingestEdges(seed);

      // Walk up to 2 hops to capture complete Season 1 → 2 → 3 → 4 chains quickly
      for (let hop = 0; hop < 2 && frontier.size > 0 && visitedRelations.size < 12; hop++) {
        const batchIds = Array.from(frontier).slice(0, 6);
        frontier.clear();
        batchIds.forEach((bId) => visitedRelations.add(bId));
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const pageData = await queryAniListServer<any>(
            `query FranchiseHop($ids: [Int]) {
              Page(page: 1, perPage: 10) {
                media(id_in: $ids, type: ANIME) {
                  id
                  idMal
                  type
                  format
                  episodes
                  duration
                  season
                  seasonYear
                  status
                  startDate { year month day }
                  title { english romaji }
                  bannerImage
                  coverImage { extraLarge }
                  streamingEpisodes { title thumbnail url site }
                  relations {
                    edges {
                      relationType
                      node {
                        id
                        idMal
                        type
                        format
                        episodes
                        duration
                        season
                        seasonYear
                        status
                        startDate { year month day }
                        title { english romaji }
                        bannerImage
                        coverImage { extraLarge }
                        streamingEpisodes { title thumbnail url site }
                      }
                    }
                  }
                }
              }
            }`,
            { ids: batchIds }
          );
          for (const m of pageData?.Page?.media || []) {
            const mId = Number(m?.id || 0);
            if (!mId) continue;
            nodeMap.set(mId, m);
            ingestEdges(m);
          }
        } catch {
          break;
        }
      }

      const ordered = Array.from(nodeMap.values()).sort(
        (a, b) => getNodeChronoKey(a) - getNodeChronoKey(b) || Number(a.id || 0) - Number(b.id || 0)
      );
      setCached(chainCacheKey, ordered, 60 * 60 * 1000);
      // Warm cache for sibling IDs in the same franchise
      for (const n of ordered) {
        const nId = Number(n?.id || 0);
        if (nId && nId !== seedId) {
          setCached(`franchise_chain_v1_${nId}`, ordered, 60 * 60 * 1000);
        }
      }
      return ordered;
    };

    let seasonMappings: ServerSeasonMapping[] = [];

    // Supplement with full chronological AniList franchise chain
    if (alMedia) {
      const franchiseNodes = await collectFranchiseNodes(alMedia);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const allSeasonNodes = franchiseNodes.filter(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (n: any) =>
          SERIES_SEASON_FORMATS.has(String(n?.format || '')) &&
          (Number(n?.episodes || 0) > 0 || n.id === alMedia.id || n.status === 'NOT_YET_RELEASED' || n.status === 'RELEASING')
      );

      let tvCounter = 0;
      let movieCounter = 0;
      let ovaCounter = 0;
      let specialCounter = 0;
      const totalMovies = franchiseNodes.filter((n) => n?.format === 'MOVIE').length;
      const totalOvas = franchiseNodes.filter((n) => n?.format === 'OVA').length;
      const totalSpecials = franchiseNodes.filter((n) => n?.format === 'SPECIAL').length;

      seasonMappings = franchiseNodes
        .filter((n) => ALLOWED_SEASON_FORMATS.has(String(n?.format || '')))
        .map((node) => {
          const fmt = String(node.format) as ServerSeasonMapping['format'];
          let label = '';
          let sNum = 1;
          if (SERIES_SEASON_FORMATS.has(fmt)) {
            tvCounter++;
            sNum = tvCounter;
            label = `Season ${tvCounter}`;
          } else if (fmt === 'MOVIE') {
            movieCounter++;
            sNum = 100 + movieCounter;
            label = totalMovies > 1 ? `Movie ${movieCounter}` : 'Movie';
          } else if (fmt === 'OVA') {
            ovaCounter++;
            sNum = 200 + ovaCounter;
            label = totalOvas > 1 ? `OVA ${ovaCounter}` : 'OVA';
          } else {
            specialCounter++;
            sNum = 300 + specialCounter;
            label = totalSpecials > 1 ? `Special ${specialCounter}` : 'Special';
          }
          const nYear = Number(node?.startDate?.year || node?.seasonYear || 0) || undefined;
          return {
            id: `al-${node.id}`,
            seasonNumber: sNum,
            label,
            title: String(node?.title?.english || node?.title?.romaji || title),
            anilistId: Number(node.id),
            ...(node?.idMal ? { malId: Number(node.idMal) } : {}),
            format: fmt,
            ...(nYear ? { year: nYear } : {}),
            ...(node?.season ? { releaseSeason: String(node.season) } : {}),
            ...(Number(node?.episodes || 0) > 0 ? { episodes: Number(node.episodes) } : {}),
            ...(node?.status ? { status: String(node.status) } : {}),
            ...(node?.coverImage?.extraLarge
              ? { posterUrl: toProxyImageUrl(String(node.coverImage.extraLarge)) || undefined }
              : {}),
            ...(node?.bannerImage
              ? { bannerUrl: toProxyImageUrl(String(node.bannerImage)) || undefined }
              : {}),
            isCurrent: Number(node.id) === Number(alMedia.id),
          };
        });

      allSeasonNodes.forEach((node, sIdx) => {
        const sNum = sIdx + 1;
        if (!seasonMediaMap.has(sNum) || sNum > 1) {
          seasonMediaMap.set(sNum, {
            aniId: node.id ? Number(node.id) : undefined,
            malId: node.idMal ? Number(node.idMal) : undefined,
          });
        }
      });

      const shouldFillSeriesEpisodes = alMedia.format !== 'MOVIE' && allSeasonNodes.length > 0;
      const existingSeasons = new Set(shouldFillSeriesEpisodes ? enrichedEpisodes.map((e) => e.seasonNumber) : []);
      const selfIdx = allSeasonNodes.findIndex((n) => n.id === alMedia.id);
      const expectedTotalEps = allSeasonNodes.reduce(
        (acc, n) => acc + Math.max(1, Number(n.episodes || 12)),
        0
      );

      if (shouldFillSeriesEpisodes && enrichedEpisodes.length === 0) {
        allSeasonNodes.forEach((node, sIdx) => {
          const seasonNum = sIdx + 1;
          seasonMediaMap.set(seasonNum, {
            aniId: node.id ? Number(node.id) : undefined,
            malId: node.idMal ? Number(node.idMal) : undefined,
          });
          const count = Math.min(500, Math.max(1, Number(node.episodes || 12)));
          const dur = Math.max(60, Number(node.duration || 24) * 60);
          const sTitle = node.title?.english || node.title?.romaji || title;
          const thumb = toProxyImageUrl(node.bannerImage || node.coverImage?.extraLarge);
          const streamEps = node.streamingEpisodes || [];
          for (let ep = 1; ep <= count; ep++) {
            const sm = streamEps[ep - 1];
            enrichedEpisodes.push({
              seasonNumber: seasonNum,
              episodeNumber: ep,
              title: sm?.title
                ? String(sm.title).replace(/^Episode\s+\d+\s*[-–:]\s*/i, '').trim() || `Episode ${ep}`
                : `${sTitle} — Episode ${ep}`,
              airDate: node.seasonYear ? `${node.season || ''} ${node.seasonYear}`.trim() : undefined,
              durationSeconds: dur,
              thumbnailUrl: sm?.thumbnail ? toProxyImageUrl(sm.thumbnail) : thumb,
              ...(sm?.url ? { officialUrl: String(sm.url) } : {}),
              ...(sm?.site ? { officialSite: String(sm.site) } : {}),
            });
          }
        });
      } else if (
        shouldFillSeriesEpisodes &&
        !hasYearSeasons &&
        selfIdx >= 0 &&
        allSeasonNodes.length > Math.max(selfIdx + 1, existingSeasons.size) &&
        enrichedEpisodes.length < expectedTotalEps * 0.75
      ) {
        // Fill sequel seasons missing from single-season TVMaze/Jikan/Kitsu payloads
        const maxExistingSeason = Math.max(1, ...existingSeasons);
        const sequelNodes = allSeasonNodes.slice(
          Math.max(selfIdx + 1, existingSeasons.size)
        );
        const sequelJikanLists = await Promise.all(
          sequelNodes.slice(0, 4).map((n) => fetchJikanEpisodes(n.idMal).catch(() => []))
        );

        sequelNodes.forEach((node, idx) => {
          const seasonNum = maxExistingSeason + idx + 1;
          seasonMediaMap.set(seasonNum, {
            aniId: node.id ? Number(node.id) : undefined,
            malId: node.idMal ? Number(node.idMal) : undefined,
          });
          const jList = sequelJikanLists[idx] || [];
          const count = Math.min(250, Math.max(jList.length, Number(node.episodes || 12)));
          const dur = Math.max(60, Number(node.duration || 24) * 60);
          const sTitle = node.title?.english || node.title?.romaji || title;
          const thumb = toProxyImageUrl(node.bannerImage || node.coverImage?.extraLarge);
          const streamEps = node.streamingEpisodes || [];
          for (let ep = 1; ep <= count; ep++) {
            const jEp = jList[ep - 1];
            const sm = streamEps[ep - 1];
            enrichedEpisodes.push({
              seasonNumber: seasonNum,
              episodeNumber: ep,
              title: jEp?.title || `${sTitle} — Episode ${ep}`,
              airDate:
                (jEp?.aired ? String(jEp.aired).slice(0, 10) : undefined) ||
                (node.seasonYear ? `${node.season || ''} ${node.seasonYear}`.trim() : undefined),
              durationSeconds: dur,
              thumbnailUrl: sm?.thumbnail ? toProxyImageUrl(sm.thumbnail) : thumb,
              ...(jEp?.filler ? { isFiller: true } : {}),
              ...(jEp?.recap ? { isRecap: true } : {}),
              ...(sm?.url ? { officialUrl: String(sm.url) } : {}),
              ...(sm?.site ? { officialSite: String(sm.site) } : {}),
            });
          }
        });
      }
    }

    const seenExtra = new Set<string>();
    const extraLinks: { site: string; url: string; type?: string }[] = [];
    const pushLink = (site: string, url: string, type?: string) => {
      const key = `${site}::${url}`;
      if (!seenExtra.has(key)) {
        seenExtra.add(key);
        extraLinks.push({ site, url, type });
      }
    };

    for (const l of alMedia?.externalLinks || []) {
      if (
        STREAM_SITES.has(l.site) ||
        l.type === 'STREAMING' ||
        l.site === 'Official Site'
      ) {
        pushLink(String(l.site), String(l.url), l.type ? String(l.type) : undefined);
      }
    }

    if (malId) {
      pushLink('MyAnimeList', `https://myanimelist.net/anime/${malId}`, 'INFO');
    }
    if (imdbId) {
      pushLink('IMDb', `https://www.imdb.com/title/${imdbId}`, 'INFO');
    }
    if (tvmData?.show?.url) {
      pushLink('TVMaze', String(tvmData.show.url), 'INFO');
    }
    if (ktData?.anime?.attributes?.slug) {
      pushLink('Kitsu', `https://kitsu.io/anime/${ktData.anime.attributes.slug}`, 'INFO');
    }

    // Attach Anikoto / MegaPlay episode embed IDs and URLs
    const akEps = akData?.episodes || [];
    if (akEps.length > 0) {
      const akByNum = new Map(akEps.map((e) => [e.episodeNumber, e]));
      if (akMatch || enrichedEpisodes.length === 0) {
        // Prefer Anikoto's complete episode list for ak-* series or when other sources returned none,
        // while keeping thumbnails/synopses/filler tags from other sources when available
        const metaByNum = new Map<number, (typeof enrichedEpisodes)[number]>();
        for (const existingEp of enrichedEpisodes) {
          if (existingEp.seasonNumber === 1 || hasYearSeasons) {
            metaByNum.set(existingEp.episodeNumber, existingEp);
          }
        }
        enrichedEpisodes = akEps.map((aEp) => {
          const meta = metaByNum.get(aEp.episodeNumber);
          return {
            seasonNumber: 1,
            episodeNumber: aEp.episodeNumber,
            title: aEp.title && !/^Episode \d+$/i.test(aEp.title) ? aEp.title : meta?.title || aEp.title,
            synopsis: meta?.synopsis || aEp.synopsis,
            airDate: meta?.airDate || aEp.airDate,
            durationSeconds: meta?.durationSeconds || aEp.durationSeconds,
            thumbnailUrl: meta?.thumbnailUrl || aEp.thumbnailUrl || fallbackCoverThumb,
            ...(meta?.isFiller ? { isFiller: true } : {}),
            ...(meta?.isRecap ? { isRecap: true } : {}),
            ...(meta?.officialUrl ? { officialUrl: meta.officialUrl } : {}),
            ...(meta?.officialSite ? { officialSite: meta.officialSite } : {}),
            ...(aEp.megaplayId ? { megaplayId: aEp.megaplayId } : {}),
            ...(aEp.embedUrls ? { embedUrls: aEp.embedUrls } : {}),
          };
        });
      } else {
        enrichedEpisodes = enrichedEpisodes.map((ep) => {
          const isPrimarySeason = ep.seasonNumber === 1 || hasYearSeasons;
          const aEp = isPrimarySeason ? akByNum.get(ep.episodeNumber) : undefined;
          if (!aEp) return ep;
          return {
            ...ep,
            ...(aEp.megaplayId ? { megaplayId: aEp.megaplayId } : {}),
            ...(aEp.embedUrls ? { embedUrls: aEp.embedUrls } : {}),
          };
        });
      }
    }

    // Fallback: populate MegaPlay MyAnimeList / AniList embed URLs for EVERY episode
    // that did not receive an exact Anikoto s-2 embed ID (preferring MAL, which has
    // broader coverage on MegaPlay, with automatic fallback probe to AniList).
    if (anilistId || malId) {
      const probeMegaPlayKind = async (
        probeAniId?: number,
        probeMalId?: number
      ): Promise<'mal' | 'ani'> => {
        if (!probeMalId) return 'ani';
        if (!probeAniId) return 'mal';
        const probeKey = `mp_route_v1_${probeMalId}_${probeAniId}`;
        const cachedRoute = getCached<'mal' | 'ani'>(probeKey);
        if (cachedRoute) return cachedRoute;

        const isWorking = async (url: string): Promise<boolean> => {
          try {
            const resp = await fetch(url, {
              headers: {
                Accept: 'text/html',
                Referer: 'https://megaplay.buzz/',
                'User-Agent': 'AnimexCatalog/1.0',
              },
              signal: AbortSignal.timeout(2200),
            });
            if (!resp.ok) return false;
            const text = await resp.text();
            return !/Error\s*-\s*MegaPlay|Error Code:\s*404|Oops!\s*Something went wrong/i.test(text);
          } catch {
            return false;
          }
        };

        // Probe MAL and AniList routes in parallel instead of waiting sequentially
        const [malOk, aniOk] = await Promise.all([
          isWorking(`https://megaplay.buzz/stream/mal/${probeMalId}/1/sub`),
          isWorking(`https://megaplay.buzz/stream/ani/${probeAniId}/1/sub`),
        ]);
        const chosen: 'mal' | 'ani' = malOk ? 'mal' : aniOk ? 'ani' : 'mal';
        setCached(probeKey, chosen, (malOk || aniOk ? 60 : 10) * 60 * 1000);
        return chosen;
      };

      const seasonCount = new Set(enrichedEpisodes.map((e) => e.seasonNumber)).size;
      const isSingleAniListContinuous =
        seasonCount > 1 &&
        Number(alMedia?.episodes || 0) >= Math.max(2, enrichedEpisodes.length * 0.8);

      const buildRouteUrl = (
        route: 'mal' | 'ani',
        epNum: number,
        audio: 'sub' | 'dub',
        tAni?: number,
        tMal?: number
      ): string | undefined => {
        if (route === 'mal' && tMal) {
          return `https://megaplay.buzz/stream/mal/${tMal}/${epNum}/${audio}`;
        }
        if (route === 'ani' && tAni) {
          return `https://megaplay.buzz/stream/ani/${tAni}/${epNum}/${audio}`;
        }
        if (tMal) return `https://megaplay.buzz/stream/mal/${tMal}/${epNum}/${audio}`;
        if (tAni) return `https://megaplay.buzz/stream/ani/${tAni}/${epNum}/${audio}`;
        return undefined;
      };

      const seasonRouteCache = new Map<string, 'mal' | 'ani'>();
      const getSeasonRoute = async (tAni?: number, tMal?: number): Promise<'mal' | 'ani'> => {
        const key = `${tMal || 0}_${tAni || 0}`;
        const existing = seasonRouteCache.get(key);
        if (existing) return existing;
        const route = await probeMegaPlayKind(tAni, tMal);
        seasonRouteCache.set(key, route);
        return route;
      };

      if (enrichedEpisodes.length === 0 && alMedia?.format === 'MOVIE') {
        const route = await getSeasonRoute(anilistId, malId);
        const sub = buildRouteUrl(route, 1, 'sub', anilistId, malId);
        const dub = buildRouteUrl(route, 1, 'dub', anilistId, malId);
        enrichedEpisodes.push({
          seasonNumber: 1,
          episodeNumber: 1,
          title: `Feature Film — ${title}`,
          durationSeconds: Math.max(60, Number(alMedia.duration || 95) * 60),
          thumbnailUrl: fallbackCoverThumb,
          embedUrls: { ...(sub ? { sub } : {}), ...(dub ? { dub } : {}) },
        });
      } else {
        // Resolve unique (aniId, malId) route preferences once per season
        const uniqueTargets = new Map<string, { tAni?: number; tMal?: number }>();
        for (const ep of enrichedEpisodes) {
          if (ep.embedUrls?.sub || ep.embedUrls?.dub || ep.megaplayId) continue;
          const seasonIds = seasonMediaMap.get(ep.seasonNumber);
          const tAni = seasonIds?.aniId || anilistId;
          const tMal = seasonIds?.malId || malId;
          uniqueTargets.set(`${tMal || 0}_${tAni || 0}`, { tAni, tMal });
        }
        await Promise.all(
          Array.from(uniqueTargets.values()).map(({ tAni, tMal }) => getSeasonRoute(tAni, tMal))
        );

        enrichedEpisodes = enrichedEpisodes.map((ep, idx) => {
          if (ep.embedUrls?.sub || ep.embedUrls?.dub || ep.megaplayId) return ep;
          const seasonIds = seasonMediaMap.get(ep.seasonNumber);
          const targetAniId = seasonIds?.aniId || anilistId;
          const targetMalId = seasonIds?.malId || malId;
          const useRunningEpNum =
            !seasonIds?.aniId &&
            !seasonIds?.malId &&
            isSingleAniListContinuous;
          const streamEpNum = useRunningEpNum ? idx + 1 : ep.episodeNumber;
          if (!Number.isFinite(streamEpNum) || streamEpNum <= 0) return ep;
          const route = seasonRouteCache.get(`${targetMalId || 0}_${targetAniId || 0}`) || (targetMalId ? 'mal' : 'ani');
          const sub = buildRouteUrl(route, streamEpNum, 'sub', targetAniId, targetMalId);
          const dub = buildRouteUrl(route, streamEpNum, 'dub', targetAniId, targetMalId);
          if (!sub && !dub) return ep;
          return {
            ...ep,
            embedUrls: {
              ...(sub ? { sub } : {}),
              ...(dub ? { dub } : {}),
            },
          };
        });
      }
    }

    const hasAnyMegaPlay =
      akEps.length > 0 ||
      Boolean(anilistId || malId) ||
      enrichedEpisodes.some((e) => Boolean(e.embedUrls?.sub || e.embedUrls?.dub || e.megaplayId));

    const sources: string[] = [];
    if (akEps.length > 0) sources.push('Anikoto');
    if (hasAnyMegaPlay) sources.push('MegaPlay');
    if (jikanEps.length > 0) sources.push('MyAnimeList');
    if (tvmData) sources.push(imdbId ? 'TVMaze / IMDb' : 'TVMaze');
    if (ktData) sources.push('Kitsu');

    const payload = {
      anilistId,
      imdbId,
      malId,
      anikotoId: resolvedAkId,
      bannerUrl: upgradedBannerUrl ? toProxyImageUrl(upgradedBannerUrl) || undefined : undefined,
      posterUrl: upgradedPosterUrl ? toProxyImageUrl(upgradedPosterUrl) || undefined : undefined,
      trailer,
      sources,
      extraLinks,
      seasonMappings,
      episodes: enrichedEpisodes,
    };

    setCached(cacheKey, payload, 30 * 60 * 1000);
    res.json(payload);
  });

  const httpServer = http.createServer(app);

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        // Share the app's HTTP server so the HMR WebSocket rides the same
        // origin/port (proxied in previews) instead of a separate 24678 port.
        ws: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Animex server running on http://0.0.0.0:${port}`);
  });
}

void createAppServer();
