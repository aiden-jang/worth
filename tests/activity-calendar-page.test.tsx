import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { api } from '../src/api';
import { today } from '../src/format';
import { ActivityCalendarPage } from '../src/pages/ActivityCalendarPage';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function openCalendar() {
  const calendar = vi.spyOn(api, 'calendar').mockImplementation(async (filter) => ({
    filter,
    days: [{ day: filter.day, planned: 1, visits: filter.includeArchived ? 1 : 0, activities: 0 }],
    entries: [
      {
        kind: 'inbox',
        id: 'plan',
        listId: null,
        listName: 'Inbox',
        day: filter.day,
        originalDay: null,
        archived: false,
        title: 'An unfiled plan',
      },
      ...(filter.includeArchived
        ? [
            {
              kind: 'visit' as const,
              id: 'log',
              listId: 'walks',
              listName: 'Walks',
              title: 'By the lake',
              day: filter.day,
              originalDay: null,
              archived: true,
            },
          ]
        : []),
    ],
    next: null,
  }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}
    >
      <MemoryRouter>
        <ActivityCalendarPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return calendar;
}

test('calendar opens today, distinguishes archived visits and Unfiled, and keeps Today local', async () => {
  const calendar = openCalendar();
  await screen.findByRole('region', { name: 'Month calendar' }, { timeout: 5000 });
  fireEvent.click(document.querySelector('[aria-controls="calendar-controls"]')!);
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2024-02' } });
  fireEvent.click(screen.getByLabelText('Include archived collections'));
  expect(calendar).toHaveBeenCalledTimes(1);
  expect(calendar).toHaveBeenCalledWith(
    { day: today(), month: today().slice(0, 7), includeArchived: false },
    '',
    expect.any(AbortSignal),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  expect(await screen.findByLabelText('February 1, 2024: 1 planned, 1 visit')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByRole('link', { name: /An unfiled plan/ })).toHaveAttribute(
    'href',
    '/inbox?focus=plan&view=1',
  );
  const activity = screen.getByRole('link', { name: 'By the lake' });
  expect(activity).toHaveAccessibleDescription(/Logged visit.*Walks · Archived/);
  expect(activity).toHaveAttribute('href', '/lists/walks?focus=log:log&view=1');
  expect(screen.getByText('Walks · Archived')).toBeVisible();
  fireEvent.click(screen.getByLabelText(/^February 29, 2024:/));
  await waitFor(() => expect(screen.getByRole('heading', { name: '2024-02-29' })).toHaveFocus());
  const chooseDay = screen.getByRole('link', { name: 'February 29, 2024 — Choose another day' });
  expect(chooseDay).toHaveTextContent('29');
  expect(chooseDay).toHaveAttribute('href', '#calendar-month');
  fireEvent.click(screen.getByText('Today'));
  const currentDate = new Date(today()).toLocaleDateString('en-US', { timeZone: 'UTC', dateStyle: 'long' });
  expect(await screen.findByLabelText(new RegExp('^' + currentDate + ':'))).toHaveAttribute(
    'aria-current',
    'date',
  );
  expect(calendar).toHaveBeenLastCalledWith(
    { day: today(), month: today().slice(0, 7), includeArchived: true },
    '',
    expect.any(AbortSignal),
  );
}, 15_000);

test('a failed calendar day keeps the previous agenda available until retry succeeds', async () => {
  const calendar = openCalendar();
  await screen.findByRole('region', { name: 'Month calendar' }, { timeout: 5000 });
  fireEvent.click(document.querySelector('[aria-controls="calendar-controls"]')!);
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2025-07' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  const next = await screen.findByLabelText(/^July 22, 2025:/);
  calendar.mockRejectedValueOnce(new Error('Unavailable.'));
  fireEvent.click(next);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable.');
  expect(screen.getByRole('heading', { name: '2025-07-01' })).toBeVisible();
  expect(screen.getByText('An unfiled plan')).toBeVisible();
  fireEvent.click(screen.getByText('Try calendar again'));
  await waitFor(() => expect(screen.getByRole('heading', { name: '2025-07-22' })).toHaveFocus());
}, 15_000);
