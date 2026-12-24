export type Category =
  | 'politics'
  | 'tech'
  | 'ai'
  | 'space'
  | 'crypto'
  | 'finance'
  | 'war'
  | 'sports'
  | 'health'
  | 'science'
  | 'climate'
  | 'entertainment'
  // Finer tech topics (2026-12-24)
  | 'chips'
  | 'gadgets'
  | 'software'
  | 'dev'
  | 'security'
  | 'startups'
  | 'bigtech';

export type PredictionType = 'prediction' | 'versus' | 'opinion';

export interface NewsCard {
  id: string;
  category: Category;
  headline: string;
  body: string;
  image_url: string | null;
  source_name: string;
  source_url: string;
  published_at: string;
}

export interface Prediction {
  id: string;
  news_card_id: string;
  type: PredictionType;
  question: string;
  option_a: string;
  option_b: string;
  resolution_criteria: string;
  resolution_source_url: string;
  resolves_at: string;
  status: string;
}

export interface SponsoredCard {
  id: string;
  headline: string;
  body: string;
  image_url: string | null;
  source_name: string;
  cta_label: string;
  /** External https URL, an in-app route starting with "/", or "share:" to open the share sheet. */
  cta_url: string;
  /** House promos (our own) are labelled "FROM HIVEMIND"; paid placements "SPONSORED". */
  house?: boolean;
  emoji?: string;
  accent?: string;
}

export interface UserResponse {
  user_id: string;
  prediction_id: string;
  choice: 'a' | 'b';
  created_at: string;
}

export interface Profile {
  user_id: string;
  daily_card_count: number;
  is_subscribed: boolean;
  last_reset_at: string | null;
  onboarding_complete: boolean;
  username?: string | null;
  username_custom?: boolean;
}

export interface UserInterest {
  user_id: string;
  category: Category;
  weight: number;
}

export type IdeaKind = 'history' | 'how' | 'company' | 'idea' | 'people';

/** A short original piece (5 cards) on tech history, how things work, a company story,
 * a big idea or a person. Written by the pipeline (ideas.py) from cited sources. */
/** A freely licensed picture (Wikimedia Commons) with its required credit line. */
export interface IdeaImage { url: string; credit: string; page?: string }

export interface Idea {
  id: string;
  slug: string;
  title: string;
  kind: IdeaKind;
  topic: 'ai' | 'tech';
  read_minutes: number;
  /** cards[0].cover is the cover picture; any card may have its own picture. */
  cards: { heading: string; body: string; image?: IdeaImage; cover?: IdeaImage }[];
  why_today: string | null;
  sources: { title: string; url: string }[];
  keywords: string[];
  published_at: string | null;
  /** 0-100: how well known and interesting (pipeline). Null until scored. */
  score?: number | null;
}

export type FeedCard =
  | { type: 'news'; data: NewsCard }
  | { type: 'combined'; data: { news: NewsCard; prediction: Prediction & { news_card: NewsCard } } }
  | { type: 'sponsored'; data: SponsoredCard }
  | { type: 'notice'; data: { id: string; emoji: string; title: string; body: string } }
  | { type: 'idea'; data: Idea };
