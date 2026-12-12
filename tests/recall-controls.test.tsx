import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, test } from 'vitest';
import { RecallSearch } from '../src/components/RecallControls';
import { RecallCover } from '../src/components/RecallCover';
import type { ListSummary } from '../src/shared/models';

afterEach(cleanup);

test('clearing a search restores the empty query and focus for the next search', () => {
  function Search() {
    const [query, setQuery] = useState('café');
    return <RecallSearch value={query} onChange={setQuery} placeholder="Find a memory" />;
  }
  render(<Search />);
  const input = screen.getByRole('searchbox', { name: 'Find a memory' });
  const clear = screen.getByRole('button', { name: 'Clear search' });
  clear.focus();
  fireEvent.click(clear);
  expect(document.activeElement).toBe(input);
  expect(input).toHaveProperty('value', '');
  expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
});

test('a failed private cover falls back to the chosen illustration until a new revision arrives', () => {
  const list: ListSummary = {
    id: 'places',
    name: 'Places',
    kind: 'collection',
    description: '',
    hasCoverPhoto: true,
    artwork: { object: 'camera', tone: 'sage' },
    coverRevision: 2,
    updatedAt: 7,
    itemCount: 1,
    logCount: 1,
    rankedCount: 0,
    favoriteCount: 0,
  };
  const { container, rerender } = render(<RecallCover list={list} />);
  const image = container.querySelector('img')!;
  expect(image.getAttribute('src')).toBe('/api/lists/places/cover?v=2');
  fireEvent.error(image);
  expect(image.getAttribute('src')).toBe('/art/collection-choices/camera-sage.svg');
  rerender(<RecallCover list={{ ...list, coverRevision: 3 }} />);
  expect(image.getAttribute('src')).toBe('/api/lists/places/cover?v=3');
});

test('calendar rows can show activity art without fetching the collection', () => {
  const { container, rerender } = render(<RecallCover listId="gym" listName="Gym" activity />);
  expect(container.querySelector('img')?.getAttribute('src')).toBe('/art/starter-covers/gym.svg');
  rerender(<RecallCover listId="journal" listName="Journal" />);
  expect(container.querySelector('text')?.textContent).toBe('J');
  rerender(<RecallCover listId="inbox" listName="Unfiled" />);
  expect(container.querySelector('text')).toBeNull();
  expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
});
