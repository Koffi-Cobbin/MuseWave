import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { getPlatform } from "./platform";
import { getMuteIntent } from "./muteIntent";
import { DesktopStrategy } from "./strategies/desktop";
import { iOSStrategy } from "./strategies/ios";
import { AndroidStrategy } from "./strategies/android";
import type { Track } from "../../../shared/schema";

export interface PlaybackSetters {
  setIsPlaying: (value: boolean) => void;
  setIsBuffering: (value: boolean) => void;
}

export interface UsePlaybackReturn {
  gesturePlay: (track: Track) => Promise<void>;
  nonGesturePlay: (track: Track) => Promise<void>;
  togglePlay: () => void;
  seek: (time: number) => void;
  currentTime: number;
  duration: number;
  isPlayPending: boolean;
  onEndedRef: React.MutableRefObject<(() => void) | null>;
}

export function usePlayback(
  audioRef: React.RefObject<HTMLAudioElement | null>,
  setters: PlaybackSetters,
): UsePlaybackReturn {
  const { setIsPlaying, setIsBuffering } = setters;

  const strategy = useMemo(() => {
    switch (getPlatform()) {
      case "ios":
        return new iOSStrategy();
      case "android":
        return new AndroidStrategy();
      default:
        return new DesktopStrategy();
    }
  }, []);

  useEffect(() => {
    return () => {
      strategy.destroy();
    };
  }, [strategy]);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const currentTimeRef = useRef(0);
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  const onEndedRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => setCurrentTime(audio.currentTime);
    const updateDuration = () => setDuration(audio.duration);
    const handleEnded = () => onEndedRef.current?.();
    const handleWaiting = () => setIsBuffering(true);
    const handlePlaying = () => {
      setIsBuffering(false);
      // Safety net: nonGesturePlay / safePlay mute before calling play() to
      // bypass autoplay policy, then restore the mute intent when their
      // promise settles. If a sequence's final re-mute lands after this event
      // (or its play() hangs and never settles), the element would play while
      // muted — UI shows "playing", no sound. Syncing to the stored INTENT
      // here guarantees audible playback without ever unmuting against the
      // user's actual mute choice.
      const intent = getMuteIntent(audio);
      if (audio.muted !== intent) {
        audio.muted = intent;
      }
    };
    const handlePause = () => setIsBuffering(false);
    const handleError = () => {
      setIsPlaying(false);
      setIsBuffering(false);
    };

    audio.addEventListener("timeupdate", updateTime);
    audio.addEventListener("loadedmetadata", updateDuration);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("waiting", handleWaiting);
    audio.addEventListener("playing", handlePlaying);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("error", handleError);

    return () => {
      audio.removeEventListener("timeupdate", updateTime);
      audio.removeEventListener("loadedmetadata", updateDuration);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("waiting", handleWaiting);
      audio.removeEventListener("playing", handlePlaying);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("error", handleError);
    };
  }, [audioRef, setIsPlaying, setIsBuffering]);

  const gesturePlay = useCallback(
    async (track: Track) => {
      const audio = audioRef.current;
      if (!audio) return;
      await strategy.gesturePlay(track, audio);
    },
    [audioRef, strategy],
  );

  const nonGesturePlay = useCallback(
    async (track: Track) => {
      const audio = audioRef.current;
      if (!audio) return;
      await strategy.nonGesturePlay(track, audio);
    },
    [audioRef, strategy],
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      if (!strategy.isPlayPending) {
        setIsPlaying(true);
        audio.play().catch(() => setIsPlaying(false));
      }
    } else {
      setIsPlaying(false);
      strategy.pause(audio);
    }
  }, [audioRef, strategy, setIsPlaying]);

  const seek = useCallback(
    (time: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = time;
      setCurrentTime(time);
    },
    [audioRef],
  );

  return {
    gesturePlay,
    nonGesturePlay,
    togglePlay,
    seek,
    currentTime,
    duration,
    isPlayPending: strategy.isPlayPending,
    onEndedRef,
  };
}