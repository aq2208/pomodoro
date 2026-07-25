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
