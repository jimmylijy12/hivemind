import { Category } from '../types';

export const CATEGORY_COLORS: Record<Category, string> = {
  politics: '#4A90D9',
  tech: '#7B61FF',
  ai: '#FF6B6B',
  space: '#FFB347',
  crypto: '#F7931A',
  finance: '#2ECC71',
  war: '#E74C3C',
  sports: '#1ABC9C',
  health: '#EC4899',
  science: '#06B6D4',
  climate: '#84CC16',
  entertainment: '#A855F7',
  chips: '#22C55E',
  gadgets: '#F59E0B',
  software: '#3B82F6',
  dev: '#64748B',
  security: '#EF4444',
  startups: '#EC4899',
  bigtech: '#8B5CF6',
};

export const CATEGORY_ICONS: Record<Category, string> = {
  politics: '🌍',
  tech: '💻',
  ai: '🤖',
  space: '🚀',
  crypto: '🪙',
  finance: '📈',
  war: '⚔️',
  sports: '🏆',
  health: '🩺',
  science: '🛰️',
  climate: '🌍',
  entertainment: '🎬',
  chips: '🔌',
  gadgets: '📱',
  software: '🧩',
  dev: '👩‍💻',
  security: '🔒',
  startups: '🚀',
  bigtech: '🏢',
};

/** Topics shown in the app. Since 2026-12-24 HiveMind is tech news in nine topics plus Ideas.
 * Older categories stay in the type and colour maps so old cards still render, but are no
 * longer offered or queried. */
export const ALL_CATEGORIES: Category[] = [
  'ai', 'chips', 'gadgets', 'software', 'dev', 'security', 'startups', 'bigtech', 'science',
];

/** Every tech topic except AI: what an older "tech" interest expands to. */
export const TECH_SUBTOPICS: Category[] = ALL_CATEGORIES.filter((c) => c !== 'ai');

/** Topics to query when showing "everything": the current ones plus the older catch-all
 * "tech", whose cards (before 2026-12-24) still show in For You, search and trending. */
/** "science" meant general science before 2026-12-24; since then it is Space & Science
 * technology. Older science cards are left out with this PostgREST filter. */
export const SCIENCE_SINCE = '2026-12-24T00:00:00Z';
export const NO_OLD_SCIENCE = `category.neq.science,published_at.gte.${SCIENCE_SINCE}`;

export const QUERY_CATEGORIES: Category[] = [...ALL_CATEGORIES, 'tech'];

/** One-line scope for each topic, shown in Curate and onboarding. */
export const CATEGORY_DESCRIPTIONS: Record<Category, string> = {
  politics: 'The biggest headlines',
  tech: 'Big Tech, chips, software, gadgets',
  ai: 'Models, labs, AI products, policy',
  space: 'Launches, missions, astronomy',
  crypto: 'Bitcoin, ETFs, stablecoins',
  finance: 'Stocks, earnings, the Fed',
  war: 'Conflict, defence, security',
  sports: 'Results, transfers, leagues',
  health: 'Medicine, drugs, public health',
  science: 'Space, rockets, quantum, energy tech',
  climate: 'Climate, energy, environment',
  entertainment: 'Film, TV, music, gaming',
  chips: 'Chipmakers, GPUs, PCs, data centres',
  gadgets: 'Phones, wearables, devices',
  software: 'Apps, operating systems, platforms',
  dev: 'Code, open source, cloud, dev tools',
  security: 'Hacks, breaches, privacy',
  startups: 'Funding, founders, acquisitions',
  bigtech: 'Big Tech business, antitrust, policy',
};
