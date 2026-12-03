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
];
