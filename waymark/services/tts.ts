import * as Speech from 'expo-speech';

/**
 * Text-to-speech with a queue.
 *
 * Two markers can come into range within seconds of each other on a highway.
 * Without a queue the second `Speech.speak` cuts the first off mid-sentence, so
 * everything goes through `enqueue` and plays one at a time.
 */

export type SpeechItem = {
  /** Marker id, or another stable key — used to dedupe and to cancel. */
  key: string;
  text: string;
  onStart?: () => void;
  onDone?: () => void;
};

type Listener = (state: TtsState) => void;

export type TtsState = {
  speaking: boolean;
  /** Key of the item currently being read, if any. */
  currentKey: string | null;
  queueLength: number;
};

const queue: SpeechItem[] = [];
let current: SpeechItem | null = null;
let listeners: Listener[] = [];
let enabled = true;

function state(): TtsState {
  return { speaking: current !== null, currentKey: current?.key ?? null, queueLength: queue.length };
}

function emit() {
  const s = state();
  for (const l of listeners) l(s);
}

export function subscribe(listener: Listener): () => void {
  listeners.push(listener);
  listener(state());
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

export function getState(): TtsState {
  return state();
}

/** Master switch, mirroring the `tts_enabled` setting. */
export function setEnabled(next: boolean) {
  enabled = next;
  if (!next) stopAll();
}

export function isEnabled(): boolean {
  return enabled;
}

function playNext() {
  if (current || queue.length === 0) return;
  const item = queue.shift()!;
  current = item;
  emit();
  item.onStart?.();

  Speech.speak(item.text, {
    language: 'en-US',
    // Marker inscriptions are dense; slightly under default reads better in a car.
    rate: 0.95,
    pitch: 1.0,
    onDone: () => finish(item),
    onStopped: () => finish(item),
    onError: () => finish(item),
  });
}

function finish(item: SpeechItem) {
  if (current?.key !== item.key) return;
  current = null;
  item.onDone?.();
  emit();
  playNext();
}

/**
 * Adds an utterance to the queue. Re-enqueuing a key that is already queued or
 * currently playing is a no-op, so a proximity check that fires repeatedly
 * while the user approaches doesn't stack up duplicates.
 */
export function enqueue(item: SpeechItem): void {
  if (!enabled) return;
  if (current?.key === item.key) return;
  if (queue.some((q) => q.key === item.key)) return;
  queue.push(item);
  emit();
  playNext();
}

/** Skips whatever is reading now and moves to the next queued item. */
export function skipCurrent(): void {
  if (!current) return;
  Speech.stop();
  // onStopped fires and advances the queue.
}

/** "pause" / "stop reading": silence TTS but leave the alert on screen. */
export function stopAll(): void {
  queue.length = 0;
  const wasCurrent = current;
  current = null;
  Speech.stop();
  wasCurrent?.onDone?.();
  emit();
}

/** Drops a specific key from the queue (e.g. the user skipped that marker). */
export function cancel(key: string): void {
  const idx = queue.findIndex((q) => q.key === key);
  if (idx >= 0) queue.splice(idx, 1);
  if (current?.key === key) skipCurrent();
  emit();
}

/**
 * Builds what the app actually reads aloud for a marker. Falls back to the
 * name alone when OSM has no inscription, which is common.
 */
export function markerSpeechText(marker: {
  name: string;
  description?: string | null;
  erected_by?: string | null;
  erected_year?: number | null;
}): string {
  const parts = [marker.name];
  if (marker.description) parts.push(marker.description);
  else parts.push('No inscription text is available for this marker.');
  if (marker.erected_year && marker.erected_by) {
    parts.push(`Erected ${marker.erected_year} by ${marker.erected_by}.`);
  } else if (marker.erected_by) {
    parts.push(`Erected by ${marker.erected_by}.`);
  }
  return parts.join('. ').replace(/\.\.+/g, '.');
}

export const VOICE_PROMPT = "Say 'more info', 'navigate here', or 'skip'.";
