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
  science: '🔬',
  climate: '🌍',
  entertainment: '🎬',
};

/** Topics shown in the app. Since 2026-12-21 HiveMind covers AI, tech, markets and crypto,
 * plus a small World section ("politics" in the database). Older categories stay in the
 * type and colour maps so old cards still render, but are no longer offered or queried. */
export const ALL_CATEGORIES: Category[] = ['ai', 'tech', 'finance', 'crypto', 'politics'];

/** One-line scope for each topic, shown in Curate and onboarding. */
export const CATEGORY_DESCRIPTIONS: Record<Category, string> = {
  politics: 'The biggest headlines',
  tech: 'Big Tech, startups, space',
  ai: 'Models, labs, chips, policy',
  space: 'Launches, missions, astronomy',
  crypto: 'Bitcoin, ETFs, stablecoins',
  finance: 'Stocks, earnings, the Fed',
  war: 'Conflict, defence, security',
  sports: 'Results, transfers, leagues',
  health: 'Medicine, drugs, public health',
  science: 'Research and discoveries',
  climate: 'Climate, energy, environment',
  entertainment: 'Film, TV, music, gaming',
};
