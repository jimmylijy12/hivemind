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

/** Polls are off. Kept as a switch so the old CombinedCard code path stays intact. */
export const SHOW_POLLS: boolean = false;

export const SPONSORED_EVERY = 8; // one sponsored card after every 7 stories

export function assembleFeed(
  news: NewsCard[],
  predictions: (Prediction & { news_card: NewsCard })[],
  seed: number,
  { includeSponsored = true }: { includeSponsored?: boolean } = {}
): FeedCard[] {
  if (news.length === 0) return [];

  // Polls were retired on 2026-12-24: every feed (main, category, search, trending)
  // shows plain stories, even for older cards that still have a poll in the database.
  if (SHOW_POLLS === false) predictions = [];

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

  if (!includeSponsored || SPONSORED_CARDS.length === 0) return deck;

  // Insert (not replace) a sponsored card after every 7 stories, so no story is lost.
  // Previously the 8th story was overwritten, and subscribers (who filter sponsored
  // cards out) never saw those stories at all.
  const sponsoredCycle = shuffleWithSeed(SPONSORED_CARDS, seed);
  const out: FeedCard[] = [];
  let sponsoredIdx = 0;
  deck.forEach((card, i) => {
    out.push(card);
    if ((i + 1) % (SPONSORED_EVERY - 1) === 0 && i < deck.length - 1) {
      out.push({ type: 'sponsored', data: sponsoredCycle[sponsoredIdx % sponsoredCycle.length] });
      sponsoredIdx++;
    }
  });
  return out;
}
