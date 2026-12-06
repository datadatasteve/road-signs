import { useCallback, useEffect, useRef, useState } from 'react';

import type { Marker } from '@/services/database';
import * as tts from '@/services/tts';
import {
  cancelListening,
  isVoiceSupported,
  listenOnce,
  voiceUnavailableReason,
  type VoiceCommand,
  type VoiceOutcome,
} from '@/services/voice';

export type VoiceSessionPhase =
  | 'idle'
  /** TTS is reading the marker inscription. */
  | 'reading'
  /** TTS is reading the "say 'more info'…" prompt. */
  | 'prompting'
  /** Mic is open, 5-second window. */
  | 'listening'
  /** Mic closed without a usable command — tap buttons are the way forward. */
  | 'fallback';

export type VoiceSession = {
  phase: VoiceSessionPhase;
  /** Live partial transcript, for the mic pip. */
  transcript: string;
  /** True whenever the on-screen buttons should be showing. */
  showFallback: boolean;
  /** Null when voice is usable; otherwise why it isn't. */
  unavailableReason: string | null;
  /** Stop TTS but keep the alert on screen (the "pause" command). */
  pause: () => void;
  /** Tear the whole session down. */
  end: () => void;
  /** Re-open the mic after a fallback, e.g. from a "listen again" tap. */
  listenAgain: () => void;
};

export type UseVoiceCommandOptions = {
  /** The marker being announced. Null tears the session down. */
  marker: Marker | null;
  /** Master switches from settings. */
  ttsEnabled: boolean;
  voiceEnabled: boolean;
  onCommand: (command: VoiceCommand) => void;
};

/**
 * Drives one alert's read-then-listen cycle.
 *
 * The mic only ever opens at step 4, after TTS has finished and the prompt has
 * played — never speculatively, and never while audio is playing, which would
 * just feed the app its own voice.
 */
export function useVoiceCommand({
  marker,
  ttsEnabled,
  voiceEnabled,
  onCommand,
}: UseVoiceCommandOptions): VoiceSession {
  const [phase, setPhase] = useState<VoiceSessionPhase>('idle');
  const [transcript, setTranscript] = useState('');
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);

  const markerId = marker?.id ?? null;
  // Held in a ref so the async chain below can bail out when the alert changes
  // underneath it, without re-running the whole effect.
  const sessionRef = useRef<string | null>(null);
  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;

  const openMic = useCallback(async (sessionId: string) => {
    if (sessionRef.current !== sessionId) return;

    if (!voiceEnabled || !isVoiceSupported()) {
      setUnavailableReason(voiceEnabled ? voiceUnavailableReason() : null);
      setPhase('fallback');
      return;
    }

    setPhase('listening');
    setTranscript('');

    let outcome: VoiceOutcome;
    try {
      outcome = await listenOnce((partial) => {
        if (sessionRef.current === sessionId) setTranscript(partial);
      });
    } catch (err) {
      outcome = { kind: 'error', reason: String(err) };
    }

    if (sessionRef.current !== sessionId) return;

    if (outcome.kind === 'command') {
      setPhase('idle');
      onCommandRef.current(outcome.command);
      return;
    }
    if (outcome.kind === 'unavailable') setUnavailableReason(outcome.reason);
    // Everything else — timeout, no match, error — lands on tap buttons.
    setPhase('fallback');
  }, [voiceEnabled]);

  useEffect(() => {
    if (!marker) {
      sessionRef.current = null;
      setPhase('idle');
      setTranscript('');
      tts.cancel(markerId ?? '');
      cancelListening();
      return;
    }

    const sessionId = `${marker.id}:${Date.now()}`;
    sessionRef.current = sessionId;
    setTranscript('');
    setUnavailableReason(null);

    if (!ttsEnabled) {
      // Nothing to read; go straight to the decision point.
      void openMic(sessionId);
      return;
    }

    setPhase('reading');
    tts.enqueue({
      key: marker.id,
      text: tts.markerSpeechText(marker),
      onDone: () => {
        if (sessionRef.current !== sessionId) return;
        if (!voiceEnabled || !isVoiceSupported()) {
          setPhase('fallback');
          setUnavailableReason(voiceEnabled ? voiceUnavailableReason() : null);
          return;
        }
        setPhase('prompting');
        tts.enqueue({
          key: `${marker.id}:prompt`,
          text: tts.VOICE_PROMPT,
          onDone: () => void openMic(sessionId),
        });
      },
    });

    return () => {
      sessionRef.current = null;
      cancelListening();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markerId, ttsEnabled, voiceEnabled, openMic]);

  const pause = useCallback(() => {
    tts.stopAll();
    cancelListening();
    setPhase('fallback');
  }, []);

  const end = useCallback(() => {
    sessionRef.current = null;
    tts.stopAll();
    cancelListening();
    setPhase('idle');
    setTranscript('');
  }, []);

  const listenAgain = useCallback(() => {
    const sessionId = `${markerId}:${Date.now()}`;
    sessionRef.current = sessionId;
    void openMic(sessionId);
  }, [markerId, openMic]);

  return {
    phase,
    transcript,
    showFallback: phase === 'fallback' || phase === 'idle',
    unavailableReason,
    pause,
    end,
    listenAgain,
  };
}
