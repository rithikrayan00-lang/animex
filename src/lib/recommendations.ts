import {
  AnimeSeries,
  EpisodeProgress,
  WatchlistEntry,
} from '../types/anime';

export interface RecommendedAnime {
  anime: AnimeSeries;
  matchPercent: number;
  reason: string;
  isColdStart: boolean;
}

interface SeedProfile {
  anime: AnimeSeries;
  weight: number;
}

/**
 * Deterministic completion-weighted anime recommendation engine.
 * Weights:
 *   50% Genre overlap against user's weighted taste profile
 *   20% Demographic match (Shonen, Seinen, Shojo, Josei)
 *   15% Studio affinity
 *   15% Normalized community rating tie-breaker
 */
export function getPersonalizedRecommendations(
  catalog: AnimeSeries[],
  progressMap: Record<string, EpisodeProgress>,
  watchlist: Record<string, WatchlistEntry>,
  matureContent: boolean,
  limit = 5
): RecommendedAnime[] {
  const available = matureContent
    ? catalog
    : catalog.filter((a) => a.maturityRating !== 'TV-MA');

  // 1. Build seed profile from watch progress & watchlist signals
  const seeds: SeedProfile[] = [];
  const activelyWatchingOrDoneIds = new Set<string>();

  for (const anime of available) {
    const epProgressList = Object.values(progressMap).filter(
      (p) => p.animeId === anime.id
    );
    const wlEntry = watchlist[anime.id];

    if (epProgressList.length === 0 && !wlEntry) continue;

    let maxCompletion = 0;
    let hasCompleted = false;
    for (const p of epProgressList) {
      const ratio = p.completed
        ? 1
        : Math.min(1, p.progressSeconds / Math.max(1, p.durationSeconds));
      if (ratio > maxCompletion) maxCompletion = ratio;
      if (p.completed) hasCompleted = true;
    }

    if (epProgressList.length > 0 || wlEntry?.status === 'completed') {
      activelyWatchingOrDoneIds.add(anime.id);
    }

    // Completion-weighted influence
    let weight = epProgressList.length > 0 ? 0.4 + 0.6 * maxCompletion : 0.25;
    if (wlEntry?.isFavorite) weight += 0.35;
    if (wlEntry?.status === 'completed' || hasCompleted) weight += 0.25;

    seeds.push({ anime, weight });
  }

  // Cold-start fallback when user has no history or watchlist
  if (seeds.length === 0) {
    const topLive = [...available].sort(
      (a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount
    );
    return topLive.slice(0, limit).map((anime) => ({
      anime,
      matchPercent: Math.min(99, Math.max(75, Math.round(anime.rating * 19))),
      reason: `Top Live Pick · ${anime.demographic}`,
      isColdStart: true,
    }));
  }

  // 2. Aggregate weighted taste vectors across genres, demographics, studios
  const genreWeights: Record<string, number> = {};
  const demoWeights: Record<string, number> = {};
  const studioWeights: Record<string, number> = {};
  let totalWeight = 0;

  for (const { anime, weight } of seeds) {
    totalWeight += weight;
    for (const g of anime.genres) {
      genreWeights[g] = (genreWeights[g] || 0) + weight;
    }
    demoWeights[anime.demographic] = (demoWeights[anime.demographic] || 0) + weight;
    studioWeights[anime.studio] = (studioWeights[anime.studio] || 0) + weight;
  }

  const maxGenreWeight = Math.max(0.001, ...Object.values(genreWeights));
  const maxDemoWeight = Math.max(0.001, ...Object.values(demoWeights));
  const maxStudioWeight = Math.max(0.001, ...Object.values(studioWeights));

  // 3. Score candidates not actively in Continue Watching / Completed (fallback to all if catalog is small)
  const freshCandidates = available.filter(
    (a) => !activelyWatchingOrDoneIds.has(a.id)
  );
  const candidatePool =
    freshCandidates.length >= limit ? freshCandidates : available.filter((a) => !seeds.some((s) => s.anime.id === a.id && s.weight > 0.9));

  const scored: RecommendedAnime[] = candidatePool.map((candidate) => {
    // Genre overlap (0..1)
    const matchedGenreScore =
      candidate.genres.reduce(
        (sum, g) => sum + (genreWeights[g] || 0) / maxGenreWeight,
        0
      ) / Math.max(1, candidate.genres.length);

    // Demographic match (0..1)
    const demoScore = (demoWeights[candidate.demographic] || 0) / maxDemoWeight;

    // Studio affinity (0..1)
    const studioScore = (studioWeights[candidate.studio] || 0) / maxStudioWeight;

    // Rating quality tie-breaker (0..1)
    const ratingScore = Math.min(1, Math.max(0, (candidate.rating - 4.0) / 1.0));

    const composite =
      0.5 * matchedGenreScore +
      0.2 * demoScore +
      0.15 * studioScore +
      0.15 * ratingScore;

    // Find top contributing seed title for transparent explanation
    let bestSeed: AnimeSeries | null = null;
    let bestPairScore = -1;
    for (const { anime: seedAnime, weight } of seeds) {
      if (seedAnime.id === candidate.id) continue;
      const sharedGenres = candidate.genres.filter((g) =>
        seedAnime.genres.includes(g)
      ).length;
      const sameDemo = candidate.demographic === seedAnime.demographic ? 1 : 0;
      const sameStudio = candidate.studio === seedAnime.studio ? 1.5 : 0;
      const pairScore = (sharedGenres * 2 + sameDemo + sameStudio) * weight;
      if (pairScore > bestPairScore) {
        bestPairScore = pairScore;
        bestSeed = seedAnime;
      }
    }

    const matchPercent = Math.min(99, Math.max(68, Math.round(62 + composite * 36)));
    const reason =
      bestSeed && bestPairScore > 0
        ? `Because you watched ${bestSeed.title}`
        : `Matches your ${candidate.demographic} taste`;

    // Suppress unused variable warning for totalWeight
    void totalWeight;

    return {
      anime: candidate,
      matchPercent,
      reason,
      isColdStart: false,
    };
  });

  return scored
    .sort((a, b) => b.matchPercent - a.matchPercent || b.anime.rating - a.anime.rating)
    .slice(0, limit);
}
