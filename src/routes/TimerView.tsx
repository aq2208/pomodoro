import { useTimerContext } from '../timer/TimerProvider';
import { formatDuration } from './formatDuration';
import type { Phase } from '../types';

const PHASE_LABELS: Record<Phase, string> = {
  idle: 'Ready',
  work: 'Work',
  shortBreak: 'Short Break',
  longBreak: 'Long Break',
};

export default function TimerView() {
  const {
    loading,
    phase,
    remainingMs,
    completedWorkSessionsInCycle,
    longBreakCadence,
    pausedRemainingMs,
    start,
    pause,
    resume,
    skip,
    reset,
    adjust,
  } = useTimerContext();

  return (
    <>
      <h1>Timer</h1>
      {loading ? (
        <p>Loading…</p>
      ) : (
        <>
          <p>{PHASE_LABELS[phase]}</p>
          <p aria-label="time remaining">{formatDuration(remainingMs)}</p>
          <ul aria-label="Cycle progress">
            {Array.from({ length: longBreakCadence }, (_, index) => (
              <li
                key={index}
                aria-label={
                  index < completedWorkSessionsInCycle ? 'completed session' : 'pending session'
                }
              >
                {index < completedWorkSessionsInCycle ? '●' : '○'}
              </li>
            ))}
          </ul>
          {phase === 'idle' ? (
            <button onClick={start}>Start</button>
          ) : (
            <>
              {pausedRemainingMs === null ? (
                <button onClick={pause}>Pause</button>
              ) : (
                <button onClick={resume}>Resume</button>
              )}
              <button onClick={skip}>Skip</button>
              <button onClick={reset}>Reset</button>
              <button onClick={() => adjust(-60_000)}>-1 min</button>
              <button onClick={() => adjust(60_000)}>+1 min</button>
            </>
          )}
        </>
      )}
    </>
  );
}
