/**
 * Narration for Ideas: one MP3 per Idea, made by the pipeline (ideas_media.py) and stored
 * at briefing-audio/ideas/<slug>.mp3. One shared player, so only one Idea plays at a time
 * and starting one stops Today in 5.
 */
import { useEffect, useState } from 'react';
import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import { briefingPlayer } from './briefingPlayer';

const BASE = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/briefing-audio/ideas`;
export const ideaAudioUrl = (slug: string) => `${BASE}/${encodeURIComponent(slug)}.mp3`;

type State = { slug: string | null; status: 'idle' | 'loading' | 'playing' | 'paused'; time: number; duration: number };
let state: State = { slug: null, status: 'idle', time: 0, duration: 0 };
const subs = new Set<(s: State) => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f(state)); };

let player: AudioPlayer | null = null;
function ensure(): AudioPlayer {
  if (player) return player;
  player = createAudioPlayer(null, { updateInterval: 250 });
  player.addListener('playbackStatusUpdate', (st: any) => {
    if (!state.slug) return;
    if (st.didJustFinish) { set({ status: 'idle', time: 0 }); return; }
    const p: Partial<State> = {};
    if (typeof st.currentTime === 'number') p.time = st.currentTime;
    if (st.duration > 0) p.duration = st.duration;
    if (st.isLoaded && st.playing && state.status === 'loading') p.status = 'playing';
    set(p);
  });
  return player;
}

const known = new Map<string, boolean>();
/** Whether this Idea has a narration (checked once per slug). */
export async function hasIdeaAudio(slug: string): Promise<boolean> {
  if (known.has(slug)) return known.get(slug)!;
  const ok = await fetch(ideaAudioUrl(slug), { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
  known.set(slug, ok);
  return ok;
}

export const ideaAudio = {
  async toggle(slug: string) {
    const p = ensure();
    if (state.slug === slug && state.status === 'playing') { p.pause(); set({ status: 'paused' }); return; }
    if (state.slug === slug && state.status === 'paused') { p.play(); set({ status: 'playing' }); return; }
    briefingPlayer.stop();
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: true }).catch(() => {});
    set({ slug, status: 'loading', time: 0, duration: 0 });
    p.replace({ uri: ideaAudioUrl(slug) });
    p.play();
  },
  /** Stop only if this Idea is the one playing (used when its card unmounts). */
  stopIf(slug: string) {
    if (state.slug === slug) ideaAudio.stop();
  },
  stop() {
    player?.pause();
    set({ slug: null, status: 'idle', time: 0, duration: 0 });
  },
};

/** Playback state for one Idea (idle unless it is the one loaded). */
export function useIdeaAudio(slug: string): State & { available: boolean } {
  const [s, setS] = useState(state);
  const [available, setAvailable] = useState(known.get(slug) ?? false);
  useEffect(() => {
    subs.add(setS);
    hasIdeaAudio(slug).then(setAvailable);
    return () => { subs.delete(setS); };
  }, [slug]);
  const mine = s.slug === slug ? s : { ...s, status: 'idle' as const, time: 0, duration: 0 };
  return { ...mine, available };
}
