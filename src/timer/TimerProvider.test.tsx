import { beforeEach, describe, expect, it } from 'vitest';
import { render, renderHook, screen } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { TimerProvider, useTimerContext } from './TimerProvider';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

function Probe() {
  const { loading, phase } = useTimerContext();
  return <div data-testid="probe">{loading ? 'loading' : phase}</div>;
}

function OtherProbe() {
  const { loading, phase } = useTimerContext();
  return <div data-testid="other-probe">{loading ? 'loading' : phase}</div>;
}

describe('TimerProvider / useTimerContext', () => {
  it('throws a descriptive error when useTimerContext is used outside a TimerProvider', () => {
    expect(() => renderHook(() => useTimerContext())).toThrow(/TimerProvider/);
  });

  it('provides the timer session state to a descendant component', async () => {
    render(
      <TimerProvider>
        <Probe />
      </TimerProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('loading');
    await screen.findByText('idle');
  });

  it('shares a single underlying session across multiple consumers', async () => {
    render(
      <TimerProvider>
        <Probe />
        <OtherProbe />
      </TimerProvider>,
    );
    // Wait for both elements to show 'idle' (indicates loading is complete and state is shared)
    await screen.findAllByText('idle');
    expect(screen.getByTestId('probe')).toHaveTextContent('idle');
    expect(screen.getByTestId('other-probe')).toHaveTextContent('idle');
  });
});
