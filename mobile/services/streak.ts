import { db } from './supabase';

export interface StreakData {
  streakCount: number;
  isNewDay: boolean;
  visitedDates: string[]; // 'YYYY-MM-DD', current week Mon–Sun
}

function localDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr: string, n: number): string {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const date = new Date(y, mo - 1, d);
  date.setDate(date.getDate() + n);
  return localDateString(date);
}

function getMondayOfWeek(dateStr: string): string {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const date = new Date(y, mo - 1, d);
  const dow = date.getDay(); // 0=Sun
  const diff = dow === 0 ? -6 : 1 - dow;
  date.setDate(date.getDate() + diff);
  return localDateString(date);
}

export async function checkAndUpdateStreak(
  token: string | null,
  userId: string
): Promise<StreakData> {
  const client = db(token);
  const today = localDateString();
  const yesterday = addDays(today, -1);

  const { data: profile } = await client
    .from('profiles')
    .select('streak_count, last_seen_date')
    .eq('user_id', userId)
    .single();

  const lastSeen: string | null = profile?.last_seen_date ?? null;
  const currentStreak: number = profile?.streak_count ?? 0;

  let newStreak = currentStreak;
  let isNewDay = false;

  if (lastSeen !== today) {
    isNewDay = true;
    newStreak = lastSeen === yesterday ? currentStreak + 1 : 1;

    await Promise.all([
      client
        .from('profiles')
        .update({ streak_count: newStreak, last_seen_date: today })
        .eq('user_id', userId),
      client
        .from('streak_days')
        .upsert({ user_id: userId, visited_date: today }),
    ]);
  }

  // Fetch visited days for the current calendar week
  const monday = getMondayOfWeek(today);
  const sunday = addDays(monday, 6);

  const { data: rows } = await client
    .from('streak_days')
    .select('visited_date')
    .eq('user_id', userId)
    .gte('visited_date', monday)
    .lte('visited_date', sunday);

  const visitedDates = (rows ?? []).map((r: any) => r.visited_date as string);

  return { streakCount: newStreak, isNewDay, visitedDates };
}

export async function getStreakCount(
  token: string | null,
  userId: string
): Promise<number> {
  const { data } = await db(token)
    .from('profiles')
    .select('streak_count')
    .eq('user_id', userId)
    .single();
  return (data?.streak_count as number) ?? 0;
}
