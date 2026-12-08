import AsyncStorage from '@react-native-async-storage/async-storage';
import { db } from './supabase';

/** A freeze is earned every FREEZE_EVERY days of streak; you can hold MAX_FREEZES. */
export const FREEZE_EVERY = 7;
export const MAX_FREEZES = 2;
const frozenKey = (uid: string) => `hivemind-frozen-days-${uid}`;

export interface StreakData {
  streakCount: number;
  isNewDay: boolean;
  visitedDates: string[]; // 'YYYY-MM-DD', current week Mon–Sun
  /** Days this week covered by a freeze (shown as ❄️ in the week strip). */
  frozenDates: string[];
  /** Freezes the user holds now; null if the database column doesn't exist yet. */
  freezes: number | null;
  /** Freezes spent today to save the streak. */
  usedFreezes: number;
  /** A freeze was earned today. */
  earnedFreeze: boolean;
}

function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5);
}

/** streak_freezes lives in its own query: if the column hasn't been added yet (see the
 * 20261207 migration) the streak keeps working and freezes are simply off. */
async function readFreezes(client: ReturnType<typeof db>, userId: string): Promise<number | null> {
  const { data, error } = await client.from('profiles').select('streak_freezes').eq('user_id', userId).maybeSingle();
  if (error) return null;
  return (data?.streak_freezes as number) ?? 0;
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
  let freezes = await readFreezes(client, userId);
  let usedFreezes = 0;
  let earnedFreeze = false;
  const newlyFrozen: string[] = [];

  if (lastSeen !== today) {
    isNewDay = true;
    const missed = lastSeen ? daysBetween(lastSeen, today) - 1 : Infinity;
    if (lastSeen === yesterday) {
      newStreak = currentStreak + 1;
    } else if (freezes !== null && currentStreak > 0 && missed >= 1 && missed <= freezes) {
      // Spend one freeze per missed day and carry the streak on.
      usedFreezes = missed;
      freezes -= missed;
      for (let i = 1; i <= missed; i++) newlyFrozen.push(addDays(lastSeen!, i));
      newStreak = currentStreak + 1;
    } else {
      newStreak = 1;
    }
    if (freezes !== null && newStreak % FREEZE_EVERY === 0 && freezes < MAX_FREEZES) {
      freezes += 1;
      earnedFreeze = true;
    }

    await Promise.all([
      client
        .from('profiles')
        .update({ streak_count: newStreak, last_seen_date: today })
        .eq('user_id', userId),
      client
        .from('streak_days')
        .upsert({ user_id: userId, visited_date: today }),
      freezes !== null && (usedFreezes > 0 || earnedFreeze)
        ? client.from('profiles').update({ streak_freezes: freezes }).eq('user_id', userId)
        : Promise.resolve(),
    ]);
  }

  let frozenAll: string[] = [];
  try {
    frozenAll = JSON.parse((await AsyncStorage.getItem(frozenKey(userId))) ?? '[]');
    if (newlyFrozen.length) {
      frozenAll = [...frozenAll, ...newlyFrozen].slice(-30);
      await AsyncStorage.setItem(frozenKey(userId), JSON.stringify(frozenAll));
    }
  } catch {}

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

  const frozenDates = frozenAll.filter((d) => d >= monday && d <= sunday);
  return { streakCount: newStreak, isNewDay, visitedDates, frozenDates, freezes, usedFreezes, earnedFreeze };
}

export async function getStreakFreezes(token: string | null, userId: string): Promise<number | null> {
  return readFreezes(db(token), userId);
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
