import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import TimerView from './TimerView';
import { TimerProvider } from '../timer/TimerProvider';
import { DEFAULT_SETTINGS } from '../store/settingsStore';
import { formatDuration } from './formatDuration';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

function renderTimerView() {
  return render(
    <TimerProvider>
      <TimerView />
    </TimerProvider>,
  );
}

describe('TimerView', () => {
  it('renders the Timer heading immediately', () => {
    renderTimerView();
    expect(screen.getByRole('heading', { name: 'Timer' })).toBeInTheDocument();
  });

  it('shows only a Start button and "Ready" once settings have loaded, while idle', async () => {
    renderTimerView();
    const startButton = await screen.findByRole('button', { name: 'Start' });
    expect(startButton).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByLabelText('time remaining')).toHaveTextContent(formatDuration(0));
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
  });

  it('shows the work phase, full duration, and running controls after Start is clicked', async () => {
    renderTimerView();
    const startButton = await screen.findByRole('button', { name: 'Start' });
    fireEvent.click(startButton);

    expect(screen.getByText('Work')).toBeInTheDocument();
    expect(screen.getByLabelText('time remaining')).toHaveTextContent(
      formatDuration(DEFAULT_SETTINGS.timer.workMinutes * 60_000),
    );
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '-1 min' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+1 min' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });

  it('switches Pause to Resume once clicked, and back again', async () => {
    renderTimerView();
    const startButton = await screen.findByRole('button', { name: 'Start' });
    fireEvent.click(startButton);

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('adjust buttons nudge the displayed remaining time', async () => {
    renderTimerView();
    const startButton = await screen.findByRole('button', { name: 'Start' });
    fireEvent.click(startButton);
    const before = screen.getByLabelText('time remaining').textContent;

    fireEvent.click(screen.getByRole('button', { name: '-1 min' }));
    const after = screen.getByLabelText('time remaining').textContent;

    expect(after).not.toBe(before);
  });

  it('renders one cycle-position dot per configured cadence, none filled before any work session completes', async () => {
    renderTimerView();
    await screen.findByRole('button', { name: 'Start' });
    expect(screen.getAllByRole('listitem')).toHaveLength(DEFAULT_SETTINGS.timer.longBreakCadence);
    expect(screen.queryAllByLabelText('completed session')).toHaveLength(0);
  });
});
