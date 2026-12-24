import { useSyncExternalStore } from 'react';
import * as Speech from 'expo-speech';
import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NewsCard } from '../types';
import { narrationUrl, NarrationStyle } from './storyAudio';

/**
 * Playback engine for "Today in 5", shared by the briefing list and the full-screen player.
 *
 * Two engines behind one state shape:
 *  - 'ai'    : OpenAI narration (story-audio Edge Function), one cached MP3 per story.
 *              Real seeking, pitch-corrected speed, lock-screen controls.
 *  - 'phone' : the phone's built-in voice (expo-speech). Free and offline, but it can't
 *              seek inside a sentence, so the briefing is split into sentences and the
 *              timeline is built from calibrated sentence lengths.
 * If narration isn't available (not set up, offline, daily cap), it falls back to 'phone'.
 */

export const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
export const AI_VOICES = [
  { id: 'marin', label: 'Marin' }, { id: 'cedar', label: 'Cedar' }, { id: 'coral', label: 'Coral' },
  { id: 'nova', label: 'Nova' }, { id: 'shimmer', label: 'Shimmer' }, { id: 'sage', label: 'Sage' },
  { id: 'ash', label: 'Ash' }, { id: 'ballad', label: 'Ballad' }, { id: 'echo', label: 'Echo' },
  { id: 'fable', label: 'Fable' }, { id: 'onyx', label: 'Onyx' }, { id: 'verse', label: 'Verse' }, { id: 'alloy', label: 'Alloy' },
] as const;
export const DEFAULT_VOICE = 'ai:marin';
export const DEFAULT_STYLE: NarrationStyle = 'energetic';
const ORDINALS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
const PREFS_KEY = 'hivemind-briefing-prefs';
const INTRO_PHONE = (day: string) => `Here’s your HiveMind briefing for ${day}.`;
const OUTRO = 'That’s your briefing. See you tomorrow.';

export type Segment = {
  text: string;      // phone: the sentence; ai: the story text (for captions)
  story: number;     // -1 intro, 0..n-1 stories, n outro
  start: number;     // seconds on the 1x timeline
  dur: number;
  known?: boolean;   // ai: real duration loaded
};

/** voice: 'ai:<id>' for narration, 'phone:<identifier>' or 'phone' for the phone voice. */
type Prefs = { rate: number; voice: string; style: NarrationStyle; spedUp: boolean };

type State = Prefs & {
  engine: 'ai' | 'phone';
  stories: NewsCard[];
  segments: Segment[];
  total: number;
  index: number;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'done';
  notice: string | null; // e.g. why it fell back to the phone voice
  // phone bookkeeping
  segStartedAt: number | null;
  segOffset: number;
  segFrac: number;
  // ai bookkeeping
  trackTime: number;
};

let state: State = {
  rate: 1, voice: 'ai:marin', style: 'energetic', spedUp: false,
  engine: 'ai', stories: [], segments: [], total: 0, index: 0, status: 'idle', notice: null,
  segStartedAt: null, segOffset: 0, segFrac: 0, trackTime: 0,
};
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

let getToken: () => Promise<string | null> = async () => null;
// Free accounts use the default narrator; choosing a voice or style is Premium.
let premium = false;
function allowedVoice(): Partial<Prefs> {
  return premium ? {} : { voice: DEFAULT_VOICE, style: DEFAULT_STYLE, spedUp: false };
}

// ─── prefs / audio session ──────────────────────────────────────────────────

let prefsLoaded = false;
async function loadPrefs() {
  if (prefsLoaded) return;
  prefsLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      set({
        rate: SPEEDS.includes(p.rate) ? p.rate : 1,
        voice: typeof p.voice === 'string' && /^(ai:|phone)/.test(p.voice) ? p.voice : 'ai:marin',
        style: p.style === 'calm' || p.style === 'hype' ? p.style : 'energetic',
        spedUp: !!p.spedUp,
      });
    }
  } catch {}
}
function savePrefs() {
  AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ rate: state.rate, voice: state.voice, style: state.style, spedUp: state.spedUp })).catch(() => {});
}

let audioMode: 'ai' | 'phone' | null = null;
async function prepareAudio(engine: 'ai' | 'phone') {
  if (audioMode === engine) return;
  try {
    // iOS mutes speech on the silent switch unless the app declares audio playback.
    // Narration keeps playing with the screen locked (like a podcast); the phone voice can't.
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: engine === 'ai' });
    audioMode = engine;
  } catch (e) {
    console.warn('[briefing] audio mode failed', e);
  }
}

// ─── shared helpers ─────────────────────────────────────────────────────────

function sentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) ?? [text]).map((s) => s.trim()).filter(Boolean);
}
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

let secPerWord = 1 / 2.6; // phone voice pace, calibrated while playing
const AI_SEC_PER_WORD = 1 / 2.8; // estimate until the real MP3 duration is known

function retime(segs: Segment[], engine: 'ai' | 'phone' = state.engine): { segments: Segment[]; total: number } {
  let t = 0;
  const segments = segs.map((sg) => {
    const dur = sg.known ? sg.dur : words(sg.text) * (engine === 'ai' ? AI_SEC_PER_WORD : secPerWord) + 0.3;
    const out = { ...sg, start: t, dur };
    t += dur;
    return out;
  });
  return { segments, total: t };
}

function buildSegments(stories: NewsCard[], engine: 'ai' | 'phone'): Segment[] {
  const day = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  // A single story (Listen on a card) plays on its own: no briefing intro or outro.
  if (stories.length === 1) {
    const s0 = stories[0];
    return engine === 'ai'
      ? [{ text: `${s0.headline}. ${s0.body}`, story: 0, start: 0, dur: 0 }]
      : [{ text: `${s0.headline}.`, story: 0, start: 0, dur: 0 }, ...sentences(s0.body).map((t) => ({ text: t, story: 0, start: 0, dur: 0 }))];
  }
  if (engine === 'ai') {
    return [
      { text: 'Here’s your HiveMind briefing. Five stories, about five minutes.', story: -1, start: 0, dur: 0 },
      ...stories.map((s, i) => ({ text: `${s.headline}. ${s.body}`, story: i, start: 0, dur: 0 })),
      { text: OUTRO, story: stories.length, start: 0, dur: 0 },
    ];
  }
  const parts: Segment[] = [{ text: INTRO_PHONE(day), story: -1, start: 0, dur: 0 }];
  stories.forEach((s, i) => {
    parts.push({ text: `${ORDINALS[i] ?? i + 1}. ${s.headline}.`, story: i, start: 0, dur: 0 });
    sentences(s.body).forEach((t) => parts.push({ text: t, story: i, start: 0, dur: 0 }));
  });
  parts.push({ text: OUTRO, story: stories.length, start: 0, dur: 0 });
  return parts;
}

function segmentAt(sec: number): number {
  const segs = state.segments;
  for (let i = segs.length - 1; i >= 0; i--) if (segs[i].start <= sec + 0.01) return i;
  return 0;
}

/** Actual playback speed: the chosen speed, times 1.25 with the "sped-up" voice effect. */
const SPED_UP = 1.25;
export function effRate(s: { rate: number; spedUp: boolean } = state): number {
  return s.rate * (s.spedUp ? SPED_UP : 1);
}

/** Position on the 1x timeline, in seconds. */
export function positionOf(s: State = state, now = Date.now()): number {
  const seg = s.segments[s.index];
  if (!seg) return 0;
  if (s.engine === 'ai') return seg.start + Math.min(seg.dur, s.trackTime);
  if (s.status === 'playing' && s.segFrac > 0) return seg.start + seg.dur * s.segFrac;
  const into = s.segStartedAt ? ((now - s.segStartedAt) / 1000) * effRate(s) : s.segOffset;
  return seg.start + Math.min(seg.dur * 0.98, into);
}

/** The sentence being read right now (for the live caption). */
export function captionOf(s: State = state): string {
  const seg = s.segments[s.index];
  if (!seg) return '';
  if (s.engine === 'phone') return seg.text;
  const parts = sentences(seg.text);
  const frac = seg.dur ? Math.min(0.999, s.trackTime / seg.dur) : 0;
  // Pick the sentence by how far through the story's text we are (by characters).
  const totalChars = parts.reduce((n, p) => n + p.length, 0) || 1;
  let acc = 0;
  for (const p of parts) {
    acc += p.length;
    if (acc / totalChars >= frac) return p;
  }
  return parts[parts.length - 1] ?? '';
}

// ─── phone engine ───────────────────────────────────────────────────────────

let generation = 0;
let resumable = false;

function phoneSpeakFrom(i: number) {
  const gen = ++generation;
  resumable = false;
  Speech.stop();
  if (i >= state.segments.length) {
    set({ status: 'done', index: state.segments.length - 1, segStartedAt: null, segOffset: state.segments[state.segments.length - 1]?.dur ?? 0, segFrac: 0 });
    return;
  }
  set({ index: i, status: 'playing', segStartedAt: Date.now(), segOffset: 0, segFrac: 0 });
  const text = state.segments[i].text;
  const n = words(text);
  const voice = state.voice.startsWith('phone:') ? state.voice.slice(6) : undefined;
  Speech.speak(text, {
    language: 'en-US',
    rate: effRate(),
    // Sped-up effect on the phone voice: faster and higher, like a sped-up clip.
    pitch: state.spedUp ? 1.3 : 1,
    voice,
    onBoundary: (e: any) => {
      if (gen !== generation || typeof e?.charIndex !== 'number') return;
      set({ segFrac: Math.min(1, e.charIndex / Math.max(1, text.length)) });
    },
    onDone: () => {
      if (gen !== generation || state.status !== 'playing') return;
      if (state.segStartedAt && n >= 4) {
        const actual = ((Date.now() - state.segStartedAt) / 1000) * effRate();
        secPerWord = secPerWord * 0.7 + Math.max(0.2, Math.min(0.8, (actual - 0.3) / n)) * 0.3;
        set(retime(state.segments));
      }
      phoneSpeakFrom(i + 1);
    },
    onError: () => { if (gen === generation) set({ status: 'paused' }); },
  });
}

function phoneHalt() {
  generation++;
  resumable = false;
  Speech.stop();
}

// ─── ai engine ──────────────────────────────────────────────────────────────

let player: AudioPlayer | null = null;
let urls: (Promise<string> | null)[] = [];
let loadedIndex = -1;
let pendingSeek: number | null = null;
let aiGen = 0;

function ensurePlayer(): AudioPlayer {
  if (player) return player;
  player = createAudioPlayer(null, { updateInterval: 250 });
  player.shouldCorrectPitch = true;
  player.addListener('playbackStatusUpdate', (st: any) => {
    if (state.engine !== 'ai' || loadedIndex < 0) return;
    if (st.isLoaded && pendingSeek !== null) {
      const to = pendingSeek;
      pendingSeek = null;
      player?.seekTo(to).catch(() => {});
      return;
    }
    const seg = state.segments[loadedIndex];
    if (seg && st.isLoaded && st.duration > 0 && !seg.known) {
      const segs = state.segments.map((s, i) => (i === loadedIndex ? { ...s, dur: st.duration, known: true } : s));
      set(retime(segs));
    }
    if (st.didJustFinish && state.status === 'playing') {
      aiLoad(loadedIndex + 1, true, 0);
      return;
    }
    if (typeof st.currentTime === 'number' && loadedIndex === state.index) set({ trackTime: st.currentTime });
  });
  return player;
}

/** Narration URL for track i, requested on first use (narration costs money the first
 * time a story is read, so nothing is requested until someone presses play). */
function urlFor(i: number): Promise<string> {
  const existing = urls[i];
  if (existing) return existing;
  const seg = state.segments[i];
  const style = state.style;
  const voice = state.voice.slice(3);
  const p =
    seg.story < 0 ? narrationUrl(getToken, { kind: 'intro', voice, style })
    : seg.story >= state.stories.length ? narrationUrl(getToken, { kind: 'outro', voice, style })
    : narrationUrl(getToken, { newsCardId: state.stories[seg.story].id, voice, style });
  p.catch(() => { urls[i] = null; }); // retry next time
  urls[i] = p;
  return p;
}

function requestUrls() {
  urls = state.segments.map(() => null);
}

async function aiLoad(i: number, autoplay: boolean, offset: number) {
  const gen = ++aiGen;
  if (i >= state.segments.length) {
    player?.pause();
    set({ status: 'done', index: state.segments.length - 1, trackTime: state.segments[state.segments.length - 1]?.dur ?? 0 });
    return;
  }
  const p = ensurePlayer();
  if (i === loadedIndex) {
    set({ index: i, trackTime: offset });
    await p.seekTo(offset).catch(() => {});
    if (gen !== aiGen) return;
    if (autoplay) { p.play(); set({ status: 'playing' }); }
    return;
  }
  p.pause();
  set({ index: i, trackTime: offset, status: autoplay ? 'loading' : state.status === 'idle' ? 'idle' : 'paused' });
  let url: string;
  try {
    url = await urlFor(i);
    // Fetch the next track while this one plays, so there's no gap between stories.
    if (i + 1 < state.segments.length) urlFor(i + 1).catch(() => {});
  } catch (e: any) {
    if (gen !== aiGen) return;
    if (e?.code === 'premium' && state.voice !== DEFAULT_VOICE) {
      // The server doesn't see Premium yet (e.g. seconds after buying): use the default narrator.
      const storyNow = state.segments[i]?.story ?? null;
      set({ voice: DEFAULT_VOICE, style: DEFAULT_STYLE });
      setupEngine(storyNow);
      if (autoplay) briefingPlayer.play();
      return;
    }
    fallBackToPhone(e?.message ?? 'Narration unavailable.');
    return;
  }
  if (gen !== aiGen) return;
  loadedIndex = i;
  pendingSeek = offset > 0.3 ? offset : null;
  p.replace({ uri: url });
  applyRate(p);
  const seg = state.segments[i];
  const story = seg.story >= 0 && seg.story < state.stories.length ? state.stories[seg.story] : undefined;
  try {
    p.setActiveForLockScreen(true, {
      title: story?.headline ?? 'Today in 5',
      artist: 'HiveMind · Today in 5',
      artworkUrl: story?.image_url ?? undefined,
    });
  } catch {}
  // Paused while the audio was loading? Stay paused.
  if (autoplay && state.status === 'loading') {
    p.play();
    set({ status: 'playing' });
  }
}

/** Speed for narration. With the sped-up effect, pitch correction is off, so the voice
 * gets higher as well as faster (the classic sped-up clip sound). */
function applyRate(p: AudioPlayer) {
  p.shouldCorrectPitch = !state.spedUp;
  p.setPlaybackRate(effRate(), state.spedUp ? 'low' : 'high');
}

function aiHalt() {
  aiGen++;
  player?.pause();
}

function fallBackToPhone(reason: string) {
  const storyNow = state.segments[state.index]?.story ?? -1;
  const wasPlaying = state.status === 'playing' || state.status === 'loading';
  aiHalt();
  try { player?.setActiveForLockScreen(false); } catch {}
  loadedIndex = -1;
  const segs = retime(buildSegments(state.stories, 'phone'), 'phone');
  const idx = Math.max(0, segs.segments.findIndex((s) => s.story === storyNow));
  set({
    engine: 'phone', notice: `${reason} Using the phone voice instead.`,
    ...segs, index: idx, status: 'paused', segStartedAt: null, segOffset: 0, segFrac: 0, trackTime: 0,
  });
  if (wasPlaying) prepareAudio('phone').then(() => phoneSpeakFrom(idx));
}

// ─── public API ─────────────────────────────────────────────────────────────

function setupEngine(keepStory: number | null) {
  const engine: 'ai' | 'phone' = state.voice.startsWith('ai:') ? 'ai' : 'phone';
  phoneHalt();
  aiHalt();
  loadedIndex = -1;
  const segs = retime(buildSegments(state.stories, engine), engine);
  const idx = keepStory === null ? 0 : Math.max(0, segs.segments.findIndex((s) => s.story === keepStory));
  set({ engine, notice: null, ...segs, index: idx, status: 'idle', segStartedAt: null, segOffset: 0, segFrac: 0, trackTime: 0 });
  if (engine === 'ai') requestUrls();
}

export const briefingPlayer = {
  async load(stories: NewsCard[], tokenFn: () => Promise<string | null>, isPremium: boolean) {
    getToken = tokenFn;
    premium = isPremium;
    await loadPrefs();
    set(allowedVoice());
    if (state.stories.map((s) => s.id).join() === stories.map((s) => s.id).join() && state.segments.length) return;
    set({ stories });
    setupEngine(null);
  },
  async play() {
    if (!state.segments.length) return;
    await prepareAudio(state.engine);
    if (state.engine === 'ai') {
      if (state.status === 'paused' && loadedIndex === state.index) { player?.play(); set({ status: 'playing' }); return; }
      const restart = state.status === 'done';
      aiLoad(restart ? 0 : state.index, true, restart ? 0 : state.trackTime);
      return;
    }
    if (state.status === 'paused' && resumable) {
      resumable = false;
      Speech.resume();
      set({ status: 'playing', segStartedAt: Date.now() - (state.segOffset / effRate()) * 1000 });
      return;
    }
    phoneSpeakFrom(state.status === 'done' ? 0 : state.index);
  },
  pause() {
    if (state.status !== 'playing' && state.status !== 'loading') return;
    if (state.engine === 'ai') { player?.pause(); set({ status: 'paused' }); return; }
    Speech.pause();
    resumable = true;
    set({ status: 'paused', segOffset: positionOf() - state.segments[state.index].start, segStartedAt: null });
  },
  toggle() {
    state.status === 'playing' || state.status === 'loading' ? briefingPlayer.pause() : briefingPlayer.play();
  },
  stop() {
    phoneHalt();
    aiHalt();
    try { player?.setActiveForLockScreen(false); } catch {}
    set({ status: 'idle', index: 0, segStartedAt: null, segOffset: 0, segFrac: 0, trackTime: 0 });
  },
  /** Jump to a point on the timeline. Narration seeks exactly; the phone voice snaps to
   * the start of that sentence. */
  async seek(sec: number) {
    if (!state.segments.length) return;
    const clamped = Math.max(0, Math.min(state.total - 0.2, sec));
    const i = segmentAt(clamped);
    const playing = state.status === 'playing' || state.status === 'loading';
    if (state.engine === 'ai') {
      await aiLoad(i, playing, Math.max(0, clamped - state.segments[i].start));
      return;
    }
    if (playing) { phoneSpeakFrom(i); return; }
    phoneHalt();
    set({ index: i, status: state.status === 'idle' ? 'idle' : 'paused', segStartedAt: null, segOffset: 0, segFrac: 0 });
  },
  skip(by: number) {
    const target = positionOf() + by;
    briefingPlayer.seek(state.engine === 'phone' && by < 0 ? Math.max(0, target - 0.5) : target);
  },
  story(delta: 1 | -1) {
    const cur = state.segments[state.index]?.story ?? -1;
    const into = positionOf() - (state.segments.find((s) => s.story === cur)?.start ?? 0);
    const target = delta < 0 && into > 3 ? cur : cur + delta;
    const i = state.segments.findIndex((s) => s.story === Math.max(-1, target));
    if (i < 0) return;
    briefingPlayer.seek(state.segments[i].start);
  },
  async playStory(storyIndex: number) {
    const i = state.segments.findIndex((s) => s.story === storyIndex);
    if (i < 0) return;
    await prepareAudio(state.engine);
    if (state.engine === 'ai') aiLoad(i, true, 0);
    else phoneSpeakFrom(i);
  },
  setRate(rate: number) {
    set({ rate });
    savePrefs();
    if (state.engine === 'ai') { if (player) applyRate(player); return; }
    const wasPlaying = state.status === 'playing';
    if (!wasPlaying && resumable) { phoneHalt(); set({ segOffset: 0, segFrac: 0 }); }
    if (wasPlaying) phoneSpeakFrom(state.index);
  },
  /** Sped-up voice effect (Premium). */
  setSpedUp(on: boolean) {
    if (on && !premium) return;
    set({ spedUp: on });
    savePrefs();
    if (state.engine === 'ai') { if (player) applyRate(player); return; }
    if (state.status === 'playing') phoneSpeakFrom(state.index);
    else if (resumable) { phoneHalt(); set({ segOffset: 0, segFrac: 0 }); }
  },
  /** Premium changed (purchase, restore, expiry): drop back to the default voice if needed. */
  setPremium(isPremium: boolean) {
    premium = isPremium;
    if (!isPremium && state.spedUp) briefingPlayer.setSpedUp(false);
    if (!isPremium && (state.voice !== DEFAULT_VOICE || state.style !== DEFAULT_STYLE)) {
      briefingPlayer.setVoice(DEFAULT_VOICE, DEFAULT_STYLE);
    }
  },
  /** voice: 'ai:<id>' or 'phone' / 'phone:<identifier>'. Keeps your place (by story).
   * Ignored for free accounts unless it's the default (the server enforces this too). */
  setVoice(voice: string, style?: NarrationStyle) {
    if (!premium && (voice !== DEFAULT_VOICE || (style ?? state.style) !== DEFAULT_STYLE)) return;
    const storyNow = state.segments[state.index]?.story ?? null;
    const wasPlaying = state.status === 'playing' || state.status === 'loading';
    set({ voice, style: style ?? state.style });
    savePrefs();
    setupEngine(storyNow);
    if (wasPlaying) briefingPlayer.play();
  },
  /** English phone voices, best quality first. */
  async phoneVoices() {
    const all = await Speech.getAvailableVoicesAsync();
    return all
      .filter((v) => v.language.startsWith('en'))
      .sort((a, b) => Number(b.quality === 'Enhanced') - Number(a.quality === 'Enhanced') || a.name.localeCompare(b.name));
  },
};

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useBriefingPlayer(): State {
  return useSyncExternalStore(subscribe, () => state);
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
