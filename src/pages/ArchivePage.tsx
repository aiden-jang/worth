import { experienceCopy } from '../shared/experience-copy';
import { entryDetails } from '../shared/visit-context';
import { inboxVisitCount } from '../shared/inbox';
import { homeRecordHref, readHomeRecord } from '../shared/record-links';
import { useEffect, useState } from 'react';
import { useViewPreference } from '../hooks/useViewPreference';
import { useHomeVisit } from '../hooks/useHomeVisit';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  BookmarkSimple,
  CalendarBlank,
  FolderPlus,
  Heart,
  ListBullets,
  SquaresFour,
  Plus,
  Shuffle,
  Tray,
} from '@phosphor-icons/react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api';
import { usePageTitle } from '../hooks/usePageTitle';
import { formatDate, formatRelativeTimestamp } from '../format';
import { requestAddEntry } from '../shared/quick-entry';
import { collectionFolderTone, starterCollectionCover } from '../shared/starter-covers';
import { CollectionArtwork } from '../components/CollectionArtwork';
import { RecallCover } from '../components/RecallCover';
import { CallBadge } from '../components/PersonalCall';
import { BlankSlips } from '../components/BlankSlips';
import { MemoryShelf } from '../components/MemoryShelf';
import { HomeSearch } from '../components/HomeSearch';
import { HomeReminders } from '../components/HomeReminders';
import { SavedRecordReader } from '../components/SavedRecordReader';
import '../home.css';

export function ArchivePage() {
  usePageTitle('Home');
  const [phoneMedia] = useState(() => window.matchMedia?.('(max-width: 680px)'));
  const [phone, setPhone] = useState(() => phoneMedia?.matches ?? window.innerWidth <= 680);
  useEffect(() => {
    const update = (event: MediaQueryListEvent) => setPhone(event.matches);
    phoneMedia?.addEventListener('change', update);
    return () => phoneMedia?.removeEventListener('change', update);
  }, [phoneMedia]);
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const readTarget = readHomeRecord(params);
  const opener =
    typeof location.state?.homeRecordOpener === 'string' ? location.state.homeRecordOpener : null;
  const client = useQueryClient();
  const visit = useHomeVisit();
  const [layout, setLayout] = useViewPreference<'list' | 'gallery' | null>('home-layout', null);
  const shelfKey = ['home-shelf-open', visit];
  const [moreOpen, setMoreOpen] = useState(() => client.getQueryData(shelfKey) === true);
  const overview = useQuery({ queryKey: ['overview'], queryFn: api.overview });
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: api.inbox });
  const rememberOpener = useReturnFocus(
    overview.isSuccess && !inbox.isPending && !readTarget,
    undefined,
    'home-view-all',
  );
  if (overview.isPending)
    return (
      <main className="page-width loading-line" role="status">
        Opening Worth…
      </main>
    );
  if (overview.isError)
    return (
      <main className="page-width error-banner" role="alert">
        Couldn't load your saved entries. <button onClick={() => void overview.refetch()}>Try again</button>
      </main>
    );
  const data = overview.data;
  if (!data) return null;
  const collections = data.lists.filter((list) => list.kind === 'collection');
  const recent = [
    ...data.recent
      .filter((entry) => entry.kind === 'collection')
      .map((entry) => ({
        sourceId: entry.itemId ?? entry.id,
        id: `${entry.recordKind}:${entry.id}`,
        title: entry.title,
        listId: entry.listId,
        detail: entry.listName,
        date: entry.happenedOn ? formatDate(entry.happenedOn) : formatRelativeTimestamp(entry.recordedAt),
        dateLabel: entry.happenedOn ? null : 'Updated',
        time: entry.recordedAt,
        visitCount: entry.visitCount ?? 0,
        noun: experienceCopy(entry.type, entry.listName).noun,
        decision: entry.decision,
        visit: entry.recordKind === 'log',
        note: entry.note?.trim() || entry.detail,
        photo: entry.hasPhoto
          ? '/api/' + (entry.recordKind === 'log' ? 'logs' : 'items') + '/' + entry.id + '/photo'
          : '',
        href: homeRecordHref(
          entry.listId,
          entry.recordKind,
          entry.recordKind === 'log' ? entry.id : (entry.itemId ?? entry.id),
        ),
      })),
    ...(inbox.data?.entries ?? []).map((entry) => {
      const visit = entry.visits?.reduce(
        (latest, v) => (v.createdAt > latest.createdAt ? v : latest),
        entry.visits[0],
      );
      return {
        sourceId: entry.id,
        id: `inbox:${entry.id}`,
        title: entry.title,
        listId: null,
        detail: 'Unfiled',
        date: visit
          ? formatDate(visit.happenedOn)
          : entry.memory
            ? `Experienced ${formatDate(entry.memory.happenedOn)}`
            : formatRelativeTimestamp(entry.createdAt),
        dateLabel: visit || entry.memory ? null : 'Saved',
        time: Math.max(entry.createdAt, visit?.createdAt ?? 0),
        decision: visit ? visit.context.reaction : entry.memory ? entry.memory.reaction : entry.decision,
        visitCount: inboxVisitCount(entry),
        noun: experienceCopy(entry.type).noun,
        visit: !!visit || !!entry.memory,
        note: visit
          ? visit.note?.trim() || entryDetails(visit.context)
          : entry.note?.trim() || entryDetails(entry.context),
        photo: visit
          ? visit.photo?.available
            ? '/api/inbox-visits/' + visit.id + '/photo?v=' + visit.photo.id
            : ''
          : entry.photo?.available
            ? '/api/inbox/' + entry.id + '/photo?v=' + entry.revision
            : '',
        href: homeRecordHref(null, 'inbox', entry.id, visit?.id ?? (entry.memory ? entry.id : undefined)),
      };
    }),
  ]
    .sort((a, b) => b.time - a.time)
    .slice(0, 6);
  const hasMemories =
    !!inbox.data?.entries.length || collections.some((list) => list.itemCount > 0 || list.logCount > 0);
  const gallery = layout ? layout === 'gallery' : recent.length >= 3;
  const savedCount =
    collections.reduce((total, list) => total + list.itemCount, 0) + (inbox.data?.entries.length ?? 0);
  const reminder = hasMemories && !inbox.isPending && (
    <HomeReminders recentIds={recent.map((entry) => entry.sourceId)} />
  );
  const splitAt = phone && reminder ? 2 : recent.length;
  function recentList(entries: typeof recent, start = 1) {
    return (
      <ol start={start} className="home-recent-list rv-recent" data-layout={gallery ? 'gallery' : 'list'}>
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link
              to={entry.href}
              state={{ homeRecordOpener: entry.href }}
              preventScrollReset
              data-recent-record={entry.href}
              onClick={(event) => event.currentTarget.focus({ preventScroll: true })}
            >
              <span
                className="home-thumbnail"
                data-source={entry.photo ? 'photo' : entry.listId ? 'collection' : 'unfiled'}
                aria-hidden="true"
              >
                {entry.photo ? (
                  <img src={entry.photo} loading="lazy" alt="" />
                ) : (
                  <RecallCover
                    list={collections.find((list) => list.id === entry.listId)}
                    listId={entry.listId}
                    listName={entry.detail}
                  />
                )}
              </span>
              <div>
                <strong>{entry.title}</strong>
                <small>
                  {entry.detail} · {entry.dateLabel && <span className="sr-only">{entry.dateLabel} </span>}
                  {entry.date}
                  {entry.visitCount > 1 && (
                    <>
                      {' '}
                      · {entry.visitCount} {entry.noun === 'entry' ? 'entries' : entry.noun + 's'}
                    </>
                  )}
                </small>
                {entry.note && <p>{entry.note.slice(0, 180)}</p>}
              </div>
              {entry.decision ? (
                <span className="rv-side">
                  <CallBadge value={entry.decision} />
                  {entry.visit && <small>This {entry.noun === 'use' ? 'time' : entry.noun}</small>}
                </span>
              ) : (
                <ArrowRight size={17} aria-hidden="true" />
              )}
            </Link>
          </li>
        ))}
      </ol>
    );
  }
  function closeRecord() {
    if (opener) {
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    for (const key of ['record', 'kind', 'list', 'visit']) next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  }
  return (
    <main className="page-width everyday-home">
      <header className="everyday-heading">
        <div>
          <h1>Your journal.</h1>
          {inbox.isSuccess && savedCount > 0 && (
            <p className="home-summary">
              {savedCount} saved · {collections.length}{' '}
              {collections.length === 1 ? 'collection' : 'collections'}
            </p>
          )}
        </div>
        <Link id="home-calendar" onClick={rememberOpener} to="/patterns/calendar">
          <CalendarBlank size={19} aria-hidden="true" /> Calendar
        </Link>
      </header>
      <div className="home-tools">
        <HomeSearch onSearch={() => rememberOpener('home-search')} />
        <nav className="home-choice-shortcuts" aria-label="Browse saved choices">
          <Link id="home-pick" onClick={rememberOpener} to="/choose" state={{ pickOnOpen: true }}>
            <Shuffle size={18} aria-hidden="true" /> Pick for me
          </Link>
          <Link id="home-want" onClick={rememberOpener} to="/choose?view=want">
            <BookmarkSimple size={18} aria-hidden="true" /> Want to try
          </Link>
          <Link id="home-favorites" onClick={rememberOpener} to="/search?call=favorite">
            <Heart size={18} aria-hidden="true" /> Favorites
          </Link>
        </nav>
      </div>
      <div className="home-columns">
        {(!phone || !recent.length) && reminder}
        <section aria-labelledby="home-recent-heading" className="home-recent">
          <header className="everyday-section-head">
            <h2 id="home-recent-heading">Recently saved</h2>
            {recent.length > 0 && (
              <div className="home-layout" role="group" aria-label="Recent layout">
                <button
                  type="button"
                  aria-label="Gallery view"
                  title="Gallery view"
                  aria-pressed={gallery}
                  onClick={() => setLayout('gallery')}
                >
                  <SquaresFour size={19} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  title="List view"
                  aria-pressed={!gallery}
                  onClick={() => setLayout('list')}
                >
                  <ListBullets size={20} aria-hidden="true" />
                </button>
              </div>
            )}
          </header>
          {inbox.isError && (
            <p className="form-error" role="alert">
              Unfiled entries couldn’t load. <button onClick={() => void inbox.refetch()}>Try again</button>
            </p>
          )}
          {recent.length ? (
            <>
              {recentList(recent.slice(0, splitAt))}
              {phone && reminder}
              {recent.length > splitAt && recentList(recent.slice(splitAt), splitAt + 1)}
            </>
          ) : inbox.isPending ? (
            <p className="loading-line" role="status">
              Loading recent entries…
            </p>
          ) : inbox.isError ? null : hasMemories ? (
            <p>No recent entries to show.</p>
          ) : (
            <div className="home-empty">
              <BlankSlips />
              <h2>Something to remember?</h2>
              <p>A name is enough. Details can wait.</p>
              <button className="button button-accent" onClick={() => requestAddEntry({ listId: 'inbox' })}>
                <Plus size={18} /> Add your first item
              </button>
            </div>
          )}
        </section>
        <div className="home-collection-utilities">
          {(inbox.data?.entries.length ?? 0) > 0 && (
            <Link id="home-unfiled" onClick={rememberOpener} className="home-unfiled" to="/inbox">
              <Tray size={18} aria-hidden="true" />
              <span>
                Unfiled <small>{inbox.data?.entries.length} saved</small>
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          )}
        </div>
        <section className="home-shelf" aria-labelledby="home-collections-heading">
          <header className="everyday-section-head">
            <h2 id="home-collections-heading">Collections</h2>
            <Link id="home-view-all" onClick={rememberOpener} to="/lists">
              View all <ArrowRight size={15} />
            </Link>
          </header>
          {collections.length ? (
            <ol className="home-collection-grid">
              {collections.slice(0, 4).map((list) => {
                const cover = list.hasCoverPhoto
                  ? `/api/lists/${list.id}/cover?v=${list.coverRevision ?? list.updatedAt}`
                  : starterCollectionCover(list.name, list.artwork);
                return (
                  <li key={list.id} data-folder={collectionFolderTone(list.name, list.artwork)}>
                    <Link
                      id={'home-folder-' + list.id}
                      onClick={rememberOpener}
                      data-photo={list.hasCoverPhoto || undefined}
                      to={`/lists/${list.id}`}
                    >
                      <CollectionArtwork name={list.name} cover={cover} />
                      <span>
                        <strong>{list.name}</strong>
                        <small>{list.itemCount} saved</small>
                      </span>
                      <ArrowUpRight size={17} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="home-collection-invitation">
              <FolderPlus size={36} aria-hidden="true" />
              <span>
                Collections can wait.
                <Link id="home-new-collection" onClick={rememberOpener} to="/lists?create=1&kind=collection">
                  Make one when you’re ready →
                </Link>
              </span>
            </p>
          )}
        </section>
      </div>
      {hasMemories && (
        <details
          className="home-memory-more"
          open={moreOpen}
          onToggle={(event) => {
            const open = event.currentTarget.open;
            client.setQueryData(shelfKey, open);
            setMoreOpen(open);
          }}
        >
          <summary>More from your archive</summary>
          {moreOpen && <MemoryShelf />}
        </details>
      )}
      {readTarget && (
        <SavedRecordReader
          key={`${readTarget.kind}:${readTarget.listId}:${readTarget.id}`}
          target={readTarget}
          beforeEdit={() => client.setQueryData(['home-visit', location.key], visit)}
          onClose={closeRecord}
          restoreFocus={() =>
            (opener === 'shelf' ? document.getElementById('home-shelf-memory') : null) ??
            (opener === 'reminder'
              ? document.querySelector<HTMLAnchorElement>('.home-favorite-name')
              : null) ??
            [...document.querySelectorAll<HTMLAnchorElement>('[data-recent-record]')].find(
              (link) => link.dataset.recentRecord === (opener ?? location.pathname + location.search),
            )
          }
          onOpenLog={(id) =>
            navigate(homeRecordHref(readTarget.listId, 'log', id), {
              state: location.state,
              replace: true,
              preventScrollReset: true,
            })
          }
        />
      )}
    </main>
  );
}
