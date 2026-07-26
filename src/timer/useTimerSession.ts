import { useCallback, useEffect, useRef, useState } from 'react';
import { TimerEngine } from './TimerEngine';
import type { PhaseTransitionEvent, TimerEngineState } from './TimerEngine';
import { AlertController } from '../alerts/AlertController';
import { WakeLockController } from '../wakelock/WakeLockController';
import { DEFAULT_SETTINGS, loadSettings } from '../store/settingsStore';
import type { AppSettings, Phase } from '../types';

const TICK_INTERVAL_MS = 250;

const IDLE_ENGINE_STATE: TimerEngineState = {
  phase: 'idle',
  targetEndTimestamp: null,
  completedWorkSessionsInCycle: 0,
  pausedRemainingMs: null,
};

export interface TimerSessionValue {
  loading: boolean;
  phase: Phase;
  remainingMs: number;
  completedWorkSessionsInCycle: number;
  longBreakCadence: number;
  pausedRemainingMs: number | null;
  alertMessage: string | null;
  start: () => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  reset: () => void;
  adjust: (deltaMs: number) => void;
}

export function useTimerSession(): TimerSessionValue {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [engineState, setEngineState] = useState<TimerEngineState>(IDLE_ENGINE_STATE);
  const [now, setNow] = useState(() => Date.now());
  const [alertMessage, setAlertMessage] = useState<string | null>(null);

  const engineRef = useRef<TimerEngine | null>(null);
  const alertControllerRef = useRef<AlertController | null>(null);
  const wakeLockControllerRef = useRef<WakeLockController | null>(null);

  if (alertControllerRef.current === null) {
    alertControllerRef.current = new AlertController();
  }
  if (wakeLockControllerRef.current === null) {
    wakeLockControllerRef.current = new WakeLockController();
  }

  useEffect(() => {
    let cancelled = false;
    loadSettings().then((loaded) => {
      if (cancelled) return;
      engineRef.current = new TimerEngine(loaded.timer);
      setSettings(loaded);
      setEngineState(engineRef.current.getState());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const alertController = alertControllerRef.current;
    if (alertController === null) return;
    return alertController.on(setAlertMessage);
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (engine === null || settings === null) return;

    const handler = (event: PhaseTransitionEvent) => {
      setEngineState(engine.getState());
      setNow(Date.now());
      if (event.reason === 'complete') {
        alertControllerRef.current?.onPhaseTransition(event.nextPhase);
      }
      const wakeLockController = wakeLockControllerRef.current;
      if (wakeLockController === null) return;
      if (event.nextPhase === 'work' && settings.wakeLockEnabled) {
        void wakeLockController.acquire();
      } else {
        void wakeLockController.release();
      }
    };
    return engine.on(handler);
  }, [settings]);

  useEffect(() => {
    if (engineState.phase === 'idle') return;
    const engine = engineRef.current;
    if (engine === null) return;
    const interval = setInterval(() => {
      const currentTime = Date.now();
      engine.tick(currentTime);
      setNow(currentTime);
    }, TICK_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [engineState.phase]);

  const start = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.start(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const pause = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.pause(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const resume = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.resume(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const skip = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.skip(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const reset = useCallback(() => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.reset(Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const adjust = useCallback((deltaMs: number) => {
    const engine = engineRef.current;
    if (engine === null) return;
    engine.adjust(deltaMs, Date.now());
    setEngineState(engine.getState());
    setNow(Date.now());
  }, []);

  const remainingMs =
    engineState.pausedRemainingMs !== null
      ? engineState.pausedRemainingMs
      : engineState.targetEndTimestamp !== null
        ? Math.max(0, engineState.targetEndTimestamp - now)
        : 0;

  return {
    loading: settings === null,
    phase: engineState.phase,
    remainingMs,
    completedWorkSessionsInCycle: engineState.completedWorkSessionsInCycle,
    longBreakCadence: settings?.timer.longBreakCadence ?? DEFAULT_SETTINGS.timer.longBreakCadence,
    pausedRemainingMs: engineState.pausedRemainingMs,
    alertMessage,
    start,
    pause,
    resume,
    skip,
    reset,
    adjust,
  };
}
