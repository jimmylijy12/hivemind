import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';

/**
 * Local notifications: scheduled on the phone, so they need no server, push certificates
 * or tokens. Three kinds, each with its own on/off switch in Profile:
 *  - streak:   tomorrow at 7pm, "Keep your 5-day streak going". Every app open
 *              reschedules it for the following day, so it only fires on days you haven't
 *              opened the app by 7pm.
 *  - briefing: tomorrow at 8am, opens "Today in 5" (shows the current top headline).
 *  - polls:    a day after you vote, "See how the hive voted on …" (at most one pending).
 * Server-sent push (e.g. breaking news) would need APNs keys and a backend job; see
 * AGENTS.md.
 */

export type NotifKind = 'streak' | 'briefing' | 'polls';
export type NotifPrefs = Record<NotifKind, boolean>;

const PREFS_KEY = 'hivemind-notif-prefs';
const ASKED_KEY = 'hivemind-notif-asked';
const DEFAULT_PREFS: NotifPrefs = { streak: true, briefing: true, polls: true };
const ID: Record<NotifKind, string> = {
  streak: 'hivemind-streak',
  briefing: 'hivemind-briefing',
  polls: 'hivemind-poll',
};

// Show notifications as banners even if the app is open when one fires.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function getNotifPrefs(): Promise<NotifPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function setNotifPref(kind: NotifKind, on: boolean): Promise<NotifPrefs> {
  const prefs = { ...(await getNotifPrefs()), [kind]: on };
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  if (!on) await Notifications.cancelScheduledNotificationAsync(ID[kind]).catch(() => {});
  return prefs;
}

export async function notificationsGranted(): Promise<boolean> {
  const { granted } = await Notifications.getPermissionsAsync();
  return granted;
}

/** Shows the iOS permission prompt (only the first time iOS allows it). */
export async function requestNotifications(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const { granted } = await Notifications.requestPermissionsAsync();
  return granted;
}

/**
 * Soft ask after the user finishes their first Idea: a plain alert explains the value first, and the
 * system prompt only appears if they say yes. iOS lets an app show its prompt once, so
 * spending it at a moment of engagement (not on first launch) gets far more opt-ins.
 */
export async function maybeAskForNotifications(): Promise<void> {
  if (await AsyncStorage.getItem(ASKED_KEY)) return;
  if (await notificationsGranted()) return;
  await AsyncStorage.setItem(ASKED_KEY, '1');
  Alert.alert(
    'Want a nudge?',
    'Get the top tech story each morning, and a reminder before your streak runs out. No spam.',
    [
      { text: 'Not now', style: 'cancel' },
      { text: 'Turn on', onPress: () => { requestNotifications().catch(() => {}); } },
    ]
  );
}

function tomorrowAt(hour: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, 0, 0, 0);
  return d;
}

async function schedule(kind: NotifKind, content: Notifications.NotificationContentInput, date: Date) {
  const prefs = await getNotifPrefs();
  if (!prefs[kind] || !(await notificationsGranted())) return;
  await Notifications.cancelScheduledNotificationAsync(ID[kind]).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: ID[kind],
    content,
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
  });
}

/** Call once per app open, after the streak has been updated. */
export async function scheduleDailyNotifications(streakCount: number, topHeadline?: string | null) {
  try {
    if (streakCount >= 1) {
      await schedule(
        'streak',
        {
          title: streakCount >= 2 ? `🔥 Keep your ${streakCount}-day streak going` : '🔥 Start a streak',
          body: 'A couple of stories keeps it alive.',
          data: { url: '/' },
        },
        tomorrowAt(19)
      );
    }
    if (topHeadline) {
      await schedule(
        'briefing',
        { title: 'Your Today in 5 is ready', body: topHeadline, data: { url: '/briefing' } },
        tomorrowAt(8)
      );
    }
  } catch (e) {
    console.warn('[notifications] schedule failed', e);
  }
}

/** Call after a vote: one "see the results" nudge, 24h later (replaces any pending one). */
export async function schedulePollFollowUp(question: string) {
  try {
    const at = new Date(Date.now() + 24 * 3600e3);
    await schedule(
      'polls',
      {
        title: 'See how the hive voted',
        body: question.length > 110 ? question.slice(0, 107) + '…' : question,
        data: { url: '/notifications' },
      },
      at
    );
  } catch {}
}
