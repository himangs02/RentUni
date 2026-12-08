import { Item } from '@/types';

export type InteractionType =
  | 'view'
  | 'search'
  | 'filter'
  | 'inquiry'
  | 'rent'
  | 'buy'
  | 'click';

export interface InteractionEvent {
  type: InteractionType;
  itemId?: string;
  category?: string;
  listingType?: string;
  condition?: string;
  price?: number | null;
  keywords?: string[];
  university?: string;
  timestamp: number;
}

export interface AdaptiveUserProfile {
  version: number;
  totalSignals: number;
  learningRate: number;
  explorationRate: number;
  categoryWeights: Record<string, number>;
  listingTypeWeights: Record<string, number>;
  conditionWeights: Record<string, number>;
  keywordWeights: Record<string, number>;
  universityWeights: Record<string, number>;
  targetPriceMean: number | null;
  targetPriceStd: number;
  recentItemIds: string[];
  lastUpdated: number;
}

export interface RankedItemResult {
  item: Item;
  score: number; // 0 - 100
  confidence: number; // 0 - 1
  reasons: string[];
  dealLabel: 'Great Deal' | 'Fair Price' | 'Premium';
  estimatedMarketPrice: number;
}

export interface PriceSuggestionResult {
  suggestedPrice: number;
  minPrice: number;
  maxPrice: number;
  suggestedDeposit: number;
  confidence: number;
  demandScore: number; // 0 - 100
  demandLabel: 'High Demand' | 'Steady Demand' | 'Niche';
  comparablesCount: number;
  rationale: string[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'are',
  'was', 'were', 'will', 'can', 'all', 'item', 'dorm', 'good', 'used', 'campus',
  'student', 'college', 'great', 'nice', 'clean', 'works', 'perfect',
]);

const SIGNAL_STRENGTH: Record<InteractionType, number> = {
  view: 1.0,
  click: 1.2,
  search: 1.5,
  filter: 0.9,
  inquiry: 2.5,
  rent: 4.0,
  buy: 4.0,
};

const CONDITION_MULTIPLIER: Record<string, number> = {
  'Like New': 1.15,
  Good: 1.0,
  Fair: 0.82,
};

const CATEGORY_BASE_PRICE: Record<string, { rentDaily: number; rentMonthly: number; sell: number }> = {
  Appliances: { rentDaily: 2.5, rentMonthly: 32, sell: 85 },
  Furniture: { rentDaily: 3.0, rentMonthly: 38, sell: 110 },
  Books: { rentDaily: 1.0, rentMonthly: 15, sell: 42 },
  Electronics: { rentDaily: 4.0, rentMonthly: 48, sell: 165 },
  Others: { rentDaily: 2.0, rentMonthly: 25, sell: 60 },
};

export function createInitialProfile(): AdaptiveUserProfile {
  return {
    version: 1,
    totalSignals: 0,
    learningRate: 0.28,
    explorationRate: 0.15,
    categoryWeights: {
      Appliances: 0.2,
      Furniture: 0.2,
      Books: 0.2,
      Electronics: 0.2,
      Others: 0.1,
    },
    listingTypeWeights: {
      RENT: 0.5,
      SELL: 0.5,
    },
    conditionWeights: {
      'Like New': 0.4,
      Good: 0.35,
      Fair: 0.2,
    },
    keywordWeights: {},
    universityWeights: {},
    targetPriceMean: null,
    targetPriceStd: 45,
    recentItemIds: [],
    lastUpdated: Date.now(),
  };
}

export function extractTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getEffectiveItemPrice(item: Item): number {
  if (item.listingType === 'RENT') {
    return item.rentalRate || 0;
  }
  return item.price || 0;
}

/**
 * Online adaptive update step: applies exponential time decay to existing weights
 * and reinforces features from the new interaction event.
 */
export function updateAdaptiveProfile(
  profile: AdaptiveUserProfile,
  event: InteractionEvent
): AdaptiveUserProfile {
  const now = event.timestamp || Date.now();
  const hoursElapsed = Math.max(0, (now - profile.lastUpdated) / (1000 * 60 * 60));
  // Gentle exponential forgetting factor so preferences adapt to changing student needs
  const decay = Math.exp(-0.015 * Math.min(hoursElapsed, 168));

  const next: AdaptiveUserProfile = {
    ...profile,
    categoryWeights: { ...profile.categoryWeights },
    listingTypeWeights: { ...profile.listingTypeWeights },
    conditionWeights: { ...profile.conditionWeights },
    keywordWeights: { ...profile.keywordWeights },
    universityWeights: { ...profile.universityWeights },
    recentItemIds: [...profile.recentItemIds],
    totalSignals: profile.totalSignals + 1,
    lastUpdated: now,
  };

  // Decay weights slightly on every update + time decay
  const stepDecay = 0.96 * decay;
  for (const k of Object.keys(next.categoryWeights)) {
    next.categoryWeights[k] *= stepDecay;
  }
  for (const k of Object.keys(next.listingTypeWeights)) {
    next.listingTypeWeights[k] *= stepDecay;
  }
  for (const k of Object.keys(next.conditionWeights)) {
    next.conditionWeights[k] *= stepDecay;
  }
  for (const k of Object.keys(next.keywordWeights)) {
    next.keywordWeights[k] *= stepDecay;
    if (next.keywordWeights[k] < 0.02) {
      delete next.keywordWeights[k];
    }
  }
  for (const k of Object.keys(next.universityWeights)) {
    next.universityWeights[k] *= stepDecay;
  }

  // Adaptive learning rate & exploration decay (epsilon-greedy annealing)
  const strength = SIGNAL_STRENGTH[event.type] || 1.0;
  const lr = clamp(0.32 / Math.sqrt(1 + next.totalSignals * 0.08), 0.08, 0.32);
  next.learningRate = Number(lr.toFixed(3));
  next.explorationRate = Number(clamp(0.22 * Math.exp(-0.04 * next.totalSignals), 0.05, 0.22).toFixed(3));

  const delta = lr * strength;

  if (event.category && event.category !== 'all') {
    next.categoryWeights[event.category] = clamp(
      (next.categoryWeights[event.category] || 0) + delta,
      0,
      3.0
    );
  }

  if (event.listingType && event.listingType !== 'all') {
    next.listingTypeWeights[event.listingType] = clamp(
      (next.listingTypeWeights[event.listingType] || 0) + delta,
      0,
      3.0
    );
  }

  if (event.condition && event.condition !== 'all') {
    next.conditionWeights[event.condition] = clamp(
      (next.conditionWeights[event.condition] || 0) + delta * 0.7,
      0,
      2.5
    );
  }

  if (event.university) {
    next.universityWeights[event.university] = clamp(
      (next.universityWeights[event.university] || 0) + delta * 0.6,
      0,
      2.5
    );
  }

  if (event.keywords && event.keywords.length > 0) {
    for (const kw of event.keywords.slice(0, 12)) {
      const token = kw.toLowerCase();
      next.keywordWeights[token] = clamp(
        (next.keywordWeights[token] || 0) + delta * 0.5,
        0,
        2.5
      );
    }
  }

  if (typeof event.price === 'number' && event.price > 0) {
    if (next.targetPriceMean === null) {
      next.targetPriceMean = event.price;
    } else {
      // Exponential moving average & variance tracking
      const alpha = clamp(lr * 0.6, 0.08, 0.25);
      const diff = event.price - next.targetPriceMean;
      next.targetPriceMean = Number((next.targetPriceMean + alpha * diff).toFixed(2));
      next.targetPriceStd = Number(
        clamp(Math.sqrt((1 - alpha) * next.targetPriceStd ** 2 + alpha * diff ** 2), 10, 200).toFixed(2)
      );
    }
  }

  if (event.itemId) {
    next.recentItemIds = [
      event.itemId,
      ...next.recentItemIds.filter((id) => id !== event.itemId),
    ].slice(0, 20);
  }

  return next;
}

/**
 * Estimates fair market price for an item using category, condition,
 * listing type, and live peer comparables from the catalog.
 */
export function estimateMarketPrice(item: Partial<Item>, catalog: Item[]): PriceSuggestionResult {
  const category = item.category || 'Others';
  const listingType = item.listingType || 'RENT';
  const condition = item.condition || 'Good';
  const rentalPeriod = item.rentalPeriod || 'daily';

  const titleTokens = new Set(extractTokens(`${item.title || ''} ${item.description || ''}`));

  // Find peer comparables in same category & listingType
  const comparables = catalog.filter(
    (c) =>
      c.category === category &&
      c.listingType === listingType &&
      c.id !== item.id &&
      getEffectiveItemPrice(c) > 0
  );

  const condMult = CONDITION_MULTIPLIER[condition] || 1.0;

  let weightedSum = 0;
  let weightTotal = 0;
  let totalViews = 0;

  for (const comp of comparables) {
    const compPrice = getEffectiveItemPrice(comp);
    const compCondMult = CONDITION_MULTIPLIER[comp.condition] || 1.0;
    // Normalize comparable price to target condition
    let normalizedPrice = (compPrice / compCondMult) * condMult;

    if (listingType === 'RENT' && comp.rentalPeriod !== rentalPeriod) {
      if (comp.rentalPeriod === 'daily' && rentalPeriod === 'monthly') normalizedPrice *= 14;
      else if (comp.rentalPeriod === 'monthly' && rentalPeriod === 'daily') normalizedPrice /= 14;
      else if (comp.rentalPeriod === 'weekly' && rentalPeriod === 'daily') normalizedPrice /= 5;
      else if (comp.rentalPeriod === 'daily' && rentalPeriod === 'weekly') normalizedPrice *= 5;
    }

    // Token similarity weight
    const compTokens = extractTokens(`${comp.title} ${comp.description}`);
    let overlap = 0;
    for (const t of compTokens) {
      if (titleTokens.has(t)) overlap += 1;
    }
    const simWeight = 1 + overlap * 1.5;

    weightedSum += normalizedPrice * simWeight;
    weightTotal += simWeight;
    totalViews += comp.viewsCount || 0;
  }

  const baseFallback = CATEGORY_BASE_PRICE[category] || CATEGORY_BASE_PRICE.Others;
  const fallbackPrice =
    listingType === 'RENT'
      ? (rentalPeriod === 'monthly' ? baseFallback.rentMonthly : baseFallback.rentDaily) * condMult
      : baseFallback.sell * condMult;

  const rawEstimate =
    weightTotal > 0
      ? (weightedSum / weightTotal) * 0.78 + fallbackPrice * 0.22
      : fallbackPrice;

  const suggestedPrice =
    listingType === 'RENT' && rentalPeriod === 'daily'
      ? Math.max(1, Number(rawEstimate.toFixed(1)))
      : Math.max(5, Math.round(rawEstimate));

  const spread = comparables.length >= 3 ? 0.16 : 0.25;
  const minPrice = Math.max(1, Math.round(suggestedPrice * (1 - spread)));
  const maxPrice = Math.max(minPrice + 1, Math.round(suggestedPrice * (1 + spread)));

  const suggestedDeposit =
    listingType === 'RENT'
      ? Math.max(10, Math.round((rentalPeriod === 'daily' ? suggestedPrice * 8 : suggestedPrice * 1.2) / 5) * 5)
      : 0;

  const avgViews = comparables.length > 0 ? totalViews / comparables.length : 18;
  const demandScore = Math.round(clamp((avgViews / 60) * 75 + (comparables.length > 0 ? 20 : 10), 25, 98));
  const demandLabel: PriceSuggestionResult['demandLabel'] =
    demandScore >= 72 ? 'High Demand' : demandScore >= 45 ? 'Steady Demand' : 'Niche';

  const confidence = Number(clamp(0.45 + comparables.length * 0.12, 0.45, 0.94).toFixed(2));

  const rationale: string[] = [];
  if (comparables.length > 0) {
    rationale.push(`Benchmarked against ${comparables.length} active ${category} ${listingType.toLowerCase()} listings`);
  } else {
    rationale.push(`Estimated from ${category} campus baseline & ${condition} condition curve`);
  }
  rationale.push(`${condition} condition applies a ${Math.round((condMult - 1) * 100)}% market adjustment`);
  if (demandScore >= 72) {
    rationale.push(`High student search velocity in ${category}`);
  }

  return {
    suggestedPrice,
    minPrice,
    maxPrice,
    suggestedDeposit,
    confidence,
    demandScore,
    demandLabel,
    comparablesCount: comparables.length,
    rationale,
  };
}

/**
 * Ranks a list of marketplace items for the user using the adaptive preference vector,
 * content similarity, popularity priors, and UCB-style exploration bonus.
 */
export function rankItemsAdaptively(
  items: Item[],
  profile: AdaptiveUserProfile,
  searchQuery = ''
): RankedItemResult[] {
  const maxCat = Math.max(0.01, ...Object.values(profile.categoryWeights));
  const maxType = Math.max(0.01, ...Object.values(profile.listingTypeWeights));
  const maxCond = Math.max(0.01, ...Object.values(profile.conditionWeights));
  const maxViews = Math.max(1, ...items.map((it) => it.viewsCount || 1));
  const queryTokens = extractTokens(searchQuery);

  const results: RankedItemResult[] = items.map((item) => {
    const reasons: string[] = [];

    // 1. Category affinity (0 - 28 pts)
    const catWeight = (profile.categoryWeights[item.category] || 0) / maxCat;
    const catScore = catWeight * 28;
    if (catWeight >= 0.65 && profile.totalSignals > 0) {
      reasons.push(`Matches your interest in ${item.category}`);
    }

    // 2. Listing type affinity (0 - 16 pts)
    const typeWeight = (profile.listingTypeWeights[item.listingType] || 0) / maxType;
    const typeScore = typeWeight * 16;
    if (typeWeight >= 0.7 && profile.totalSignals >= 2) {
      reasons.push(`Preferred ${item.listingType === 'RENT' ? 'Rental' : 'Purchase'} mode`);
    }

    // 3. Condition affinity (0 - 10 pts)
    const condWeight = (profile.conditionWeights[item.condition] || 0.2) / maxCond;
    const condScore = condWeight * 10;

    // 4. Keyword & semantic overlap (0 - 22 pts)
    const itemTokens = extractTokens(`${item.title} ${item.description} ${item.category}`);
    let kwScore = 0;
    let matchedKwCount = 0;
    for (const token of itemTokens) {
      if (profile.keywordWeights[token]) {
        kwScore += profile.keywordWeights[token] * 6;
        matchedKwCount += 1;
      }
      if (queryTokens.includes(token)) {
        kwScore += 8;
      }
    }
    kwScore = clamp(kwScore, 0, 22);
    if (matchedKwCount >= 1 && profile.totalSignals > 0) {
      reasons.push('Similar to items you explored');
    }

    // 5. Price fit & deal value (0 - 14 pts)
    const market = estimateMarketPrice(item, items);
    const actualPrice = getEffectiveItemPrice(item);
    let dealLabel: RankedItemResult['dealLabel'] = 'Fair Price';
    let dealScore = 7;

    if (actualPrice > 0 && market.suggestedPrice > 0) {
      const ratio = actualPrice / market.suggestedPrice;
      if (ratio <= 0.88) {
        dealLabel = 'Great Deal';
        dealScore = 13;
        reasons.push('Priced below campus average');
      } else if (ratio >= 1.2) {
        dealLabel = 'Premium';
        dealScore = 4;
      }
    }

    if (profile.targetPriceMean !== null && actualPrice > 0) {
      const z = Math.abs(actualPrice - profile.targetPriceMean) / profile.targetPriceStd;
      const budgetFit = Math.exp(-0.5 * z * z) * 6;
      dealScore = clamp(dealScore + budgetFit - 3, 0, 14);
    }

    // 6. Popularity + UCB exploration bonus (0 - 10 pts)
    const popularity = ((item.viewsCount || 1) / maxViews) * 7;
    const noveltyPenalty = profile.recentItemIds.slice(0, 3).includes(item.id) ? -4 : 0;
    // Exploration bonus for less-viewed listings scaled by explorationRate
    const ucbExploration =
      profile.explorationRate * Math.sqrt(Math.log(items.length + 2) / ((item.viewsCount || 1) + 1)) * 12;

    const rawScore =
      catScore + typeScore + condScore + kwScore + dealScore + popularity + ucbExploration + noveltyPenalty;

    const normalizedScore = Math.round(clamp(rawScore + 18, 35, 99));
    const confidence = Number(clamp(0.4 + Math.min(profile.totalSignals, 15) * 0.038, 0.4, 0.97).toFixed(2));

    if (reasons.length === 0) {
      if ((item.viewsCount || 0) >= 35) {
        reasons.push('Trending on campus');
      } else {
        reasons.push(`${item.condition} condition in ${item.category}`);
      }
    }

    return {
      item,
      score: normalizedScore,
      confidence,
      reasons: reasons.slice(0, 2),
      dealLabel,
      estimatedMarketPrice: market.suggestedPrice,
    };
  });

  results.sort((a, b) => b.score - a.score);
  return results;
}
