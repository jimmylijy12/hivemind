import { Category } from '../types';

/** "5m ago" style relative time. Clamped so clock skew never shows negative values. */
export function timeAgo(dateStr: string, suffix = ' ago'): string {
  const diff = Math.max(0, (Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m${suffix}`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h${suffix}`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d${suffix}`;
  return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function fmtCount(n: number): string {
  const v = Math.max(0, n);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(v);
}

export function catLabel(cat: Category | string): string {
  const LABELS: Record<string, string> = {
    ai: 'AI', chips: 'Chips', gadgets: 'Gadgets', software: 'Software', dev: 'Developers',
    security: 'Security', startups: 'Startups', bigtech: 'Big Tech', science: 'Space & Science',
  };
  if (LABELS[cat]) return LABELS[cat];
  if (cat === 'finance') return 'Markets';
  if (cat === 'politics') return 'World';
  return cat.charAt(0).toUpperCase() + cat.slice(1);
}

/** "www.theguardian.com" -> "theguardian.com" */
export function displaySource(source: string): string {
  return source.replace(/^www\./, '');
}

/** "Resolves 31 Mar" / "Resolves today" / "Resolved". Returns null for missing or bad dates. */
export function resolvesLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  if (d.getTime() < now.getTime()) return 'Awaiting result';
  if (d.toDateString() === now.toDateString()) return 'Resolves today';
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return `Resolves ${d.toLocaleDateString(undefined, opts)}`;
}
