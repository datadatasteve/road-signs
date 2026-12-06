import { IS_EXPO_GO } from '@/services/location';

/**
 * Voice command recognition.
 *
 * The mic is never always-on. `listenOnce` opens it at one decision point, gives
 * the user five seconds, and closes it — whether it heard something, heard
 * nothing, errored, or the device has no recognizer at all. Every path resolves;
 * callers show tap-through buttons on anything other than a clean match.
 *
 * The native module is loaded lazily because it does not exist in Expo Go, and a
 * top-level import would take the whole app down there.
 */

export type VoiceCommand = 'more_info' | 'navigate' | 'skip' | 'pause' | 'save';

export type VoiceOutcome =
  | { kind: 'command'; command: VoiceCommand; transcript: string }
  | { kind: 'no_match'; transcript: string }
  | { kind: 'timeout' }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'error'; reason: string };

export const LISTEN_TIMEOUT_MS = 5_000;

/** Spec's command table. First pattern to match wins. */
const COMMAND_PATTERNS: Array<{ command: VoiceCommand; pattern: RegExp }> = [
  { command: 'more_info', pattern: /\b(more info(rmation)?|tell me more|details?|read more)\b/i },
  { command: 'navigate', pattern: /\b(navigate( here| there)?|take me there|go there|directions)\b/i },
  { command: 'skip', pattern: /\b(skip|next|pass|no thanks|dismiss)\b/i },
  { command: 'pause', pattern: /\b(pause|stop reading|stop|quiet|be quiet)\b/i },
  { command: 'save', pattern: /\b(save( it)?|bookmark|save that)\b/i },
];

export function matchCommand(transcript: string): VoiceCommand | null {
  for (const { command, pattern } of COMMAND_PATTERNS) {
    if (pattern.test(transcript)) return command;
  }
  return null;
}

/** Biasing hints handed to the recognizer to sharpen these short utterances. */
const CONTEXTUAL_STRINGS = [
  'more info', 'tell me more', 'details',
  'navigate here', 'take me there', 'go there',
  'skip', 'next', 'pass',
  'pause', 'stop reading',
  'save it', 'bookmark',
];

type SpeechModule = typeof import('expo-speech-recognition');

let moduleCache: SpeechModule | null | undefined;

function loadModule(): SpeechModule | null {
  if (moduleCache !== undefined) return moduleCache;
  if (IS_EXPO_GO) {
    moduleCache = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    moduleCache = require('expo-speech-recognition') as SpeechModule;
  } catch {
    moduleCache = null;
  }
  return moduleCache;
}

export function isVoiceSupported(): boolean {
  const mod = loadModule();
  if (!mod) return false;
  try {
    return mod.ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {
    return false;
  }
}

/** Human-readable reason voice is off, for the Settings screen. */
export function voiceUnavailableReason(): string | null {
  if (IS_EXPO_GO) {
    return 'Voice commands need a development build or the installed APK — Expo Go cannot load the speech module.';
  }
  if (!loadModule()) return 'Speech recognition module failed to load on this device.';
  try {
    if (!moduleCache!.ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      return 'No speech recognition service is installed on this device.';
    }
  } catch {
    return 'Speech recognition is unavailable on this device.';
  }
  return null;
}

export async function requestVoicePermission(): Promise<boolean> {
  const mod = loadModule();
  if (!mod) return false;
  try {
    const res = await mod.ExpoSpeechRecognitionModule.requestPermissionsAsync();
    return res.granted;
  } catch {
    return false;
  }
}

let activeSession: { cancel: () => void } | null = null;

/**
 * Opens the mic for one command, then closes it.
 *
 * Everything is wrapped, and a timer resolves the promise regardless of what
 * the native side does — @react-native-voice-style silent failures on Android
 * are the reason this never relies on an `end` event arriving.
 */
export async function listenOnce(
  onPartial?: (transcript: string) => void,
): Promise<VoiceOutcome> {
  const mod = loadModule();
  if (!mod) {
    return { kind: 'unavailable', reason: voiceUnavailableReason() ?? 'Voice unavailable' };
  }

  // Only one mic session at a time.
  activeSession?.cancel();

  const { ExpoSpeechRecognitionModule } = mod;

  try {
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      return { kind: 'unavailable', reason: 'No speech recognizer on this device' };
    }
  } catch {
    return { kind: 'unavailable', reason: 'No speech recognizer on this device' };
  }

  const permitted = await requestVoicePermission();
  if (!permitted) {
    return { kind: 'unavailable', reason: 'Microphone permission not granted' };
  }

  return new Promise<VoiceOutcome>((resolve) => {
    let settled = false;
    let bestTranscript = '';
    const subs: Array<{ remove: () => void }> = [];

    const cleanup = () => {
      clearTimeout(timer);
      for (const s of subs) {
        try {
          s.remove();
        } catch {
          /* listener already gone */
        }
      }
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {
        /* not running */
      }
      activeSession = null;
    };

    const settle = (outcome: VoiceOutcome) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(outcome);
    };

    // The safety net: fires no matter what the native side does or doesn't do.
    const timer = setTimeout(() => {
      const command = bestTranscript ? matchCommand(bestTranscript) : null;
      if (command) settle({ kind: 'command', command, transcript: bestTranscript });
      else if (bestTranscript) settle({ kind: 'no_match', transcript: bestTranscript });
      else settle({ kind: 'timeout' });
    }, LISTEN_TIMEOUT_MS);

    activeSession = { cancel: () => settle({ kind: 'timeout' }) };

    try {
      subs.push(
        ExpoSpeechRecognitionModule.addListener('result', (event) => {
          const transcript = event.results?.[0]?.transcript ?? '';
          if (transcript) {
            bestTranscript = transcript;
            onPartial?.(transcript);
          }
          if (!event.isFinal) return;
          const command = matchCommand(transcript);
          if (command) settle({ kind: 'command', command, transcript });
          else settle({ kind: 'no_match', transcript });
        }),
      );

      subs.push(
        ExpoSpeechRecognitionModule.addListener('error', (event) => {
          if (event.error === 'no-speech') settle({ kind: 'timeout' });
          else settle({ kind: 'error', reason: event.message || event.error });
        }),
      );

      subs.push(
        ExpoSpeechRecognitionModule.addListener('end', () => {
          // Recognizer closed without a final result we could use.
          const command = bestTranscript ? matchCommand(bestTranscript) : null;
          if (command) settle({ kind: 'command', command, transcript: bestTranscript });
          else if (bestTranscript) settle({ kind: 'no_match', transcript: bestTranscript });
          else settle({ kind: 'timeout' });
        }),
      );

      ExpoSpeechRecognitionModule.start({
        lang: 'en-US',
        interimResults: true,
        continuous: false,
        maxAlternatives: 3,
        contextualStrings: CONTEXTUAL_STRINGS,
        // Prefer on-device when the locale is installed; falls back to the
        // network recognizer automatically when it isn't.
        requiresOnDeviceRecognition: false,
        androidIntentOptions: {
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 1200,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 1200,
        },
      });
    } catch (err) {
      settle({ kind: 'error', reason: String(err) });
    }
  });
}

/** Closes any open mic session — called when an alert is dismissed. */
export function cancelListening(): void {
  activeSession?.cancel();
}
