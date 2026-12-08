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
  politics: '🏛',
  tech: '💻',
  ai: '🤖',
  space: '🚀',
  crypto: '₿',
  finance: '📈',
  war: '⚔️',
  sports: '🏆',
  health: '🩺',
  science: '🔬',
  climate: '🌍',
  entertainment: '🎬',
};

export const ALL_CATEGORIES: Category[] = [
  'politics',
  'tech',
  'ai',
  'space',
  'crypto',
  'finance',
  'war',
  'sports',
  // Added 2026-12-07 (the pipeline has feeds for these too)
  'health',
  'science',
  'climate',
  'entertainment',
];

/** One-line scope for each topic, shown in Curate and onboarding. */
export const CATEGORY_DESCRIPTIONS: Record<Category, string> = {
  politics: 'Elections, government, diplomacy',
  tech: 'Big Tech, gadgets, startups',
  ai: 'Models, labs, policy, chips',
  space: 'Launches, missions, astronomy',
  crypto: 'Bitcoin, markets, regulation',
  finance: 'Markets, economy, earnings',
  war: 'Conflict, defence, security',
  sports: 'Results, transfers, leagues',
  health: 'Medicine, drugs, public health',
  science: 'Research and discoveries',
  climate: 'Climate, energy, environment',
  entertainment: 'Film, TV, music, gaming',
};
