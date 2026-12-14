import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanDeviceData, draftLifetime } from '../src/shared/device-data';
import { RestTimer } from '../src/components/RestTimer';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-26T12:00:00Z'));
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});
function openTimer() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'timer-owner' } });
  render(
    <QueryClientProvider client={client}>
      <RestTimer workoutId="visit" />
    </QueryClientProvider>,
  );
}

test.each(['Infinity', '-1', 'NaN', 'not a time'])('ignores an invalid saved deadline: %s', (value) => {
  localStorage.setItem('worth:rest:timer-owner:visit', value);
  openTimer();
  expect(screen.getByRole('button', { name: 'Start rest' })).toBeEnabled();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(screen.getByLabelText('0 seconds remaining')).toHaveTextContent('—');
});

test('completed rest keeps its result visible without a background polling timer', () => {
  openTimer();
  fireEvent.click(screen.getByRole('button', { name: 'Start rest' }));
  expect(screen.getByRole('button', { name: 'Cancel timer' })).toBeEnabled();
  act(() => vi.advanceTimersByTime(60_000));
  expect(screen.getByRole('status')).toHaveTextContent('Rest complete.');
  expect(screen.getByRole('button', { name: 'Start rest' })).toBeEnabled();
  expect(vi.getTimerCount()).toBe(0);
});

function trainingTimers(...ids: string[]) {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'timer-owner' } });
  return render(
    <QueryClientProvider client={client}>
      {ids.map((id, i) => (
        <RestTimer key={i} workoutId={id} variant="training" plannedSeconds={i ? 60 : 75} />
      ))}
    </QueryClientProvider>,
  );
}

test('workout and editor share pause, reload, extension and restart without changing another visit', () => {
  const timers = trainingTimers('visit', 'visit', 'other');
  fireEvent.click(screen.getAllByRole('button', { name: 'Start timer' })[0]);
  act(() => vi.advanceTimersByTime(18_000));
  expect(screen.getAllByLabelText('57 seconds remaining')).toHaveLength(2);
  fireEvent.click(screen.getAllByRole('button', { name: 'Pause timer' })[1]);
  act(() => vi.advanceTimersByTime(15_000));
  expect(screen.getAllByLabelText('57 seconds remaining')).toHaveLength(2);
  expect(screen.getByLabelText('60 seconds ready')).toBeVisible();
  fireEvent.click(screen.getAllByRole('button', { name: 'Add 15 seconds' })[1]);
  expect(screen.getAllByLabelText('72 seconds remaining')).toHaveLength(2);
  timers.unmount();
  trainingTimers('visit');
  expect(screen.getByRole('timer')).toHaveTextContent('01:12Paused');
  fireEvent.click(screen.getByRole('button', { name: 'Resume timer' }));
  act(() => vi.advanceTimersByTime(6_000));
  fireEvent.click(screen.getByRole('button', { name: 'Add 15 seconds' }));
  expect(screen.getByLabelText('81 seconds remaining')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Restart timer' }));
  expect(screen.getByLabelText('75 seconds remaining')).toBeVisible();
  act(() => vi.advanceTimersByTime(75_000));
  expect(screen.getByRole('status')).toHaveTextContent('Rest complete.');
  expect(vi.getTimerCount()).toBe(0);
});

test('legacy deadlines count down and storage clears propagate to the open timer', () => {
  const key = 'worth:rest:timer-owner:visit';
  localStorage.setItem(key, String(Date.now() + 42_000));
  trainingTimers('visit');
  expect(screen.getByLabelText('42 seconds remaining')).toHaveTextContent('00:42');
  localStorage.removeItem(key);
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key }));
  });
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByLabelText('75 seconds ready')).toBeVisible();
  expect(vi.getTimerCount()).toBe(0);
});

test('cleaning expired timers preserves recent pauses, active deadlines and other owners', async () => {
  const key = 'worth:rest:timer-owner:';
  const now = Date.now();
  localStorage.setItem(key + 'invalid', '{"paused":-1}');
  localStorage.setItem(
    key + 'expired',
    JSON.stringify({ duration: 60, paused: 10, updatedAt: now - draftLifetime }),
  );
  localStorage.setItem(key + 'complete', JSON.stringify({ duration: 60, deadline: now }));
  localStorage.setItem(key + 'legacy', String(now - 10));
  localStorage.setItem(key + 'current', JSON.stringify({ duration: 60, paused: 10, updatedAt: now }));
  localStorage.setItem(key + 'active', JSON.stringify({ duration: 60, deadline: now + 10_000 }));
  localStorage.setItem('worth:rest:other:visit', String(now - 10));
  // Device cleanup runs before the independent photo store is opened.
  const unavailable = new Error('Photo database unavailable');
  vi.stubGlobal('indexedDB', {
    open() {
      throw unavailable;
    },
  });
  try {
    await expect(cleanDeviceData('timer-owner')).rejects.toBe(unavailable);
    expect(Object.keys(localStorage).sort()).toEqual([
      'worth:rest:other:visit',
      key + 'active',
      key + 'current',
    ]);
    await expect(cleanDeviceData('timer-owner', true)).rejects.toBe(unavailable);
    expect(Object.keys(localStorage)).toEqual(['worth:rest:other:visit']);
  } finally {
    vi.unstubAllGlobals();
  }
});
