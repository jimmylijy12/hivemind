import { NewsCard, Prediction, FeedCard } from '../types';
import { SPONSORED_CARDS } from '../constants/sponsored';

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function shuffleWithSeed<T>(arr: T[], seed: number): T[] {
  const rand = seededRandom(seed);
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function assembleFeed(
  news: NewsCard[],
  predictions: (Prediction & { news_card: NewsCard })[],
  seed: number
): FeedCard[] {
  if (news.length === 0) return [];

  // Index predictions by their parent news card (first pred per news card wins)
  const predByNewsId = new Map<string, Prediction & { news_card: NewsCard }>();
  for (const p of predictions) {
    if (!predByNewsId.has(p.news_card_id)) {
      predByNewsId.set(p.news_card_id, p);
    }
  }

  // Build deck: news with a prediction becomes a single combined card
  const deck: FeedCard[] = [];
  for (const n of news) {
    const pred = predByNewsId.get(n.id);
    if (pred) {
      deck.push({ type: 'combined', data: { news: n, prediction: pred } });
    } else {
      deck.push({ type: 'news', data: n });
    }
  }

  // Replace every 8th slot (index 7, 15, 23…) with a sponsored card
  const sponsoredCycle = shuffleWithSeed(SPONSORED_CARDS, seed);
  let sponsoredIdx = 0;
  for (let i = 7; i < deck.length; i += 8) {
    deck[i] = { type: 'sponsored', data: sponsoredCycle[sponsoredIdx % sponsoredCycle.length] };
    sponsoredIdx++;
  }

  return deck;
}
