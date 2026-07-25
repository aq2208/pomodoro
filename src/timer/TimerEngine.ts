import type { Phase, TimerSettings } from '../types';

export interface TimerEngineState {
  phase: Phase;
  targetEndTimestamp: number | null;
  completedWorkSessionsInCycle: number;
  pausedRemainingMs: number | null;
}

export type PhaseTransitionReason = 'start' | 'complete' | 'skip';

export interface PhaseTransitionEvent {
  previousPhase: Phase;
  nextPhase: Phase;
  reason: PhaseTransitionReason;
  workSessionCompletedNaturally: boolean;
  at: number;
}

type PhaseTransitionHandler = (event: PhaseTransitionEvent) => void;

export class TimerEngine {
  private state: TimerEngineState = {
    phase: 'idle',
    targetEndTimestamp: null,
    completedWorkSessionsInCycle: 0,
    pausedRemainingMs: null,
  };

  private listeners = new Set<PhaseTransitionHandler>();

  constructor(readonly settings: TimerSettings) {}

  getState(): TimerEngineState {
    return { ...this.state };
  }

  on(handler: PhaseTransitionHandler): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  start(now: number): void {
    if (this.state.phase !== 'idle') {
      throw new Error(`Cannot start: timer is not idle (current phase: "${this.state.phase}")`);
    }
    const previousPhase = this.state.phase;
    this.state = {
      phase: 'work',
      targetEndTimestamp: now + this.phaseDurationMs('work'),
      completedWorkSessionsInCycle: this.state.completedWorkSessionsInCycle,
      pausedRemainingMs: null,
    };
    this.emit({
      previousPhase,
      nextPhase: 'work',
      reason: 'start',
      workSessionCompletedNaturally: false,
      at: now,
    });
  }

  tick(now: number): void {
    if (this.state.phase === 'idle') return;
    if (this.state.pausedRemainingMs !== null) return;
    const targetEndTimestamp = this.state.targetEndTimestamp;
    if (targetEndTimestamp === null || now < targetEndTimestamp) return;
    this.advancePhase(now, 'complete');
  }

  private advancePhase(now: number, reason: 'complete' | 'skip'): void {
    const previousPhase = this.state.phase;
    let nextCount = this.state.completedWorkSessionsInCycle;
    let nextPhase: Phase;

    if (previousPhase === 'work') {
      if (reason === 'complete') {
        nextCount = this.state.completedWorkSessionsInCycle + 1;
      }
      const isCadenceComplete = nextCount > 0 && nextCount % this.settings.longBreakCadence === 0;
      nextPhase = isCadenceComplete ? 'longBreak' : 'shortBreak';
    } else {
      nextPhase = 'idle';
      if (previousPhase === 'longBreak') {
        nextCount = 0;
      }
    }

    const workSessionCompletedNaturally = previousPhase === 'work' && reason === 'complete';

    this.state =
      nextPhase === 'idle'
        ? {
            phase: 'idle',
            targetEndTimestamp: null,
            completedWorkSessionsInCycle: nextCount,
            pausedRemainingMs: null,
          }
        : {
            phase: nextPhase,
            targetEndTimestamp: now + this.phaseDurationMs(nextPhase),
            completedWorkSessionsInCycle: nextCount,
            pausedRemainingMs: null,
          };

    this.emit({
      previousPhase,
      nextPhase,
      reason,
      workSessionCompletedNaturally,
      at: now,
    });
  }

  skip(now: number): void {
    if (this.state.phase === 'idle') {
      throw new Error('Cannot skip: timer is idle');
    }
    this.advancePhase(now, 'skip');
  }

  pause(now: number): void {
    if (this.state.phase === 'idle') {
      throw new Error('Cannot pause: timer is idle');
    }
    if (this.state.pausedRemainingMs !== null) {
      throw new Error('Cannot pause: timer is already paused');
    }
    const targetEndTimestamp = this.state.targetEndTimestamp as number;
    const remaining = Math.max(0, targetEndTimestamp - now);
    this.state = {
      ...this.state,
      targetEndTimestamp: null,
      pausedRemainingMs: remaining,
    };
  }

  resume(now: number): void {
    if (this.state.pausedRemainingMs === null) {
      throw new Error('Cannot resume: timer is not paused');
    }
    const remaining = this.state.pausedRemainingMs;
    this.state = {
      ...this.state,
      targetEndTimestamp: now + remaining,
      pausedRemainingMs: null,
    };
  }

  adjust(deltaMs: number, now: number): void {
    if (this.state.phase === 'idle') {
      throw new Error('Cannot adjust: timer is idle');
    }
    if (this.state.pausedRemainingMs !== null) {
      const newRemaining = Math.max(0, this.state.pausedRemainingMs + deltaMs);
      this.state = { ...this.state, pausedRemainingMs: newRemaining };
      return;
    }
    const targetEndTimestamp = this.state.targetEndTimestamp as number;
    const currentRemaining = targetEndTimestamp - now;
    const newRemaining = Math.max(0, currentRemaining + deltaMs);
    this.state = { ...this.state, targetEndTimestamp: now + newRemaining };
  }

  reset(now: number): void {
    if (this.state.phase === 'idle') {
      throw new Error('Cannot reset: timer is idle');
    }
    const fullDuration = this.phaseDurationMs(this.state.phase);
    if (this.state.pausedRemainingMs !== null) {
      this.state = { ...this.state, pausedRemainingMs: fullDuration };
    } else {
      this.state = { ...this.state, targetEndTimestamp: now + fullDuration };
    }
  }

  private phaseDurationMs(phase: Phase): number {
    switch (phase) {
      case 'work':
        return this.settings.workMinutes * 60_000;
      case 'shortBreak':
        return this.settings.shortBreakMinutes * 60_000;
      case 'longBreak':
        return this.settings.longBreakMinutes * 60_000;
      case 'idle':
        return 0;
    }
  }

  private emit(event: PhaseTransitionEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
