import { useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Shuffle } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { useHomeVisit } from '../hooks/useHomeVisit';
import { api } from '../api';
import { entryDetails } from '../shared/visit-context';
import { memorySourceHref, memoryPhotoHref } from '../shared/memories';
import { loadHomeReminder, type HomeReminder } from '../shared/home-reminders';
import { formatDate, today } from '../format';
import { decisionLabel, noCallAside, wantToTryAside } from '../shared/decisions';
import { CallFace } from './PersonalCall';
import { BlankSlips } from './BlankSlips';
import { TryReview } from './TryReview';

export function HomeReminders({ recentIds = [] }: { recentIds?: string[] }) {
  const visit = useHomeVisit();
  const client = useQueryClient();
  const queryKey = ['patterns', 'home-reminders', visit, recentIds];
  // A shuffle replaces this visit’s choice. Back reuses that choice while it is
  // cached. A new Home visit gets a new key and can draw something different.
  const selected = useRef<HomeReminder | null>(client.getQueryData<HomeReminder>(queryKey) ?? null);
  const shuffle = useRef(false);
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const reminder = await loadHomeReminder(
        (filter) => api.memories(filter, signal),
        today(),
        Math.random(),
        selected.current,
        !shuffle.current,
        Math.random(),
        recentIds,
      );
      signal.throwIfAborted();
      selected.current = reminder;
      shuffle.current = false;
      return reminder;
    },
    placeholderData: (previous) => previous,
    retry: false,
  });
  const reminder = query.data;
  if (query.isError)
    return (
      <p className="form-error" role="alert">
        Reminders couldn’t load. <button onClick={() => void query.refetch()}>Try again</button>
      </p>
    );
  if (!reminder) return null;
  const { kind, record, hasAnother } = reminder;
  const href = memorySourceHref(record, 'home');
  const detail = record.note?.trim() || entryDetails(record);
  const title =
    kind === 'anniversary'
      ? 'A year ago today'
      : kind === 'favorite'
        ? 'Remember this one?'
        : kind === 'want'
          ? 'Still on your list'
          : 'Fresh in the archive';
  return (
    <section className="home-favorites" aria-label="Your reminders" aria-busy={query.isFetching}>
      <div className="home-favorites-copy">
        <p className="overline">{title}</p>
        <Link
          to={href}
          className="home-favorite-name"
          state={{ homeRecordOpener: 'reminder' }}
          preventScrollReset
          onClick={(event) => event.currentTarget.focus({ preventScroll: true })}
        >
          {record.title} <ArrowRight size={19} />
        </Link>
        <p>
          {detail
            ? detail.slice(0, 180)
            : kind === 'favorite'
              ? 'You liked it. Still on record.'
              : kind === 'want'
                ? wantToTryAside
                : record.reaction
                  ? `Your call this time: ${decisionLabel(record.reaction)}.`
                  : `You tried it. ${noCallAside}`}
        </p>
        <small>
          {record.listName} ·{' '}
          {kind === 'want'
            ? 'Want to try'
            : kind === 'favorite'
              ? `Saved ${formatDate(record.date)} · Favorite`
              : formatDate(record.date)}
          {detail &&
            (kind === 'experience' || kind === 'anniversary') &&
            record.reaction &&
            ` · ${decisionLabel(record.reaction)} this time`}
        </small>
      </div>
      {record.hasPhoto ? (
        <img src={memoryPhotoHref(record)} alt={`Saved photo for ${record.title}`} />
      ) : kind !== 'want' && record.reaction ? (
        <CallFace value={record.reaction} arms />
      ) : (
        <BlankSlips />
      )}
      {kind === 'want' && (
        <TryReview
          key={`${record.kind}:${record.id}`}
          target={{
            kind: record.kind === 'unfiled' ? 'inbox' : 'item',
            id: record.itemId ?? record.id,
          }}
          listName={record.listName}
          reminder
          disabled={query.isFetching}
        />
      )}
      {hasAnother && (
        <button
          type="button"
          disabled={query.isFetching}
          onClick={() => {
            shuffle.current = true;
            void query.refetch();
          }}
        >
          <Shuffle size={17} />
          {query.isFetching ? 'Looking…' : 'Show another'}
        </button>
      )}
    </section>
  );
}
