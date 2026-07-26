import { createContext, useContext, type ReactNode } from 'react';
import { useTimerSession, type TimerSessionValue } from './useTimerSession';

const TimerContext = createContext<TimerSessionValue | null>(null);

export function TimerProvider({ children }: { children: ReactNode }) {
  const session = useTimerSession();
  return <TimerContext.Provider value={session}>{children}</TimerContext.Provider>;
}

export function useTimerContext(): TimerSessionValue {
  const context = useContext(TimerContext);
  if (context === null) {
    throw new Error('useTimerContext must be used within a TimerProvider');
  }
  return context;
}
