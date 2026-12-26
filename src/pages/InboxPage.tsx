import { requestAddEntry } from '../shared/quick-entry';
import { recordHref } from '../shared/record-links';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, BookmarkSimple, Check, LockSimple, NotePencil, Plus } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { api } from '../api';
import { CallBadge } from '../components/PersonalCall';
import { RecallHeading, RecallSearch } from '../components/RecallControls';
import { BlankSlips } from '../components/BlankSlips';
import { useReaderEdit } from '../hooks/useReaderEdit';
import { InboxEntryEditor } from '../components/InboxEntryEditor';
import { RecordDetails } from '../components/RecordDetails';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useDraft } from '../hooks/useDraft';
import { usePageTitle } from '../hooks/usePageTitle';
import { useConnection } from '../hooks/useConnection';
import { inboxEntry, inboxVisitCount, mergeTarget, type MergeTarget, type InboxEntry } from '../shared/inbox';
import type { Item, ListSummary } from '../shared/models';
import { filingMatches } from '../shared/record-identity';
import { InboxFileActions } from '../components/InboxFileActions';
import { contextSearchText } from '../shared/item-context';
import { formatDate, formatRelativeTimestamp } from '../format';
import '../inbox.css';

const filingDraft = z.object({
  pending: z
    .object({
      entry: inboxEntry,
      merge: mergeTarget.optional(),
      targetId: z.string().uuid(),
      targetName: z.string().max(80),
    })
    .nullable(),
});
type FilingDraft = z.infer<typeof filingDraft>;
const findFilters = ['All finds', 'Want to try', 'With photos'] as const;
type FindFilter = (typeof findFilters)[number];

function FindCover({ entry }: { entry: InboxEntry }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="wu-cover">
      {entry.photo?.available && !failed ? (
        <img
          src={`/api/inbox/${entry.id}/photo?v=${entry.revision}`}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <BlankSlips className="wu-slip" />
      )}
    </span>
  );
}

export function InboxPage() {
  usePageTitle('Unfiled');
  return (
    <main className="recall-page inbox-page">
      <InboxPanel />
    </main>
  );
}

export function InboxPanel() {
  const client = useQueryClient(),
    online = useConnection();
  const query = useQuery({ queryKey: ['inbox'], queryFn: api.inbox });
  const lists = useQuery({ queryKey: ['lists'], queryFn: api.lists });
  const collections = lists.data?.lists.filter((list) => list.kind === 'collection' && !list.archived) ?? [];
  const focusAfterFiling = useRef<HTMLElement | null>(null);
  const preflightLock = useRef(false);
  const [creatingBusyId, setCreatingBusyId] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const [duplicateFiling, setDuplicateFiling] = useState<{
    entry: InboxEntry;
    target: ListSummary;
    items: Item[];
  } | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const edit = useReaderEdit();
  const [params, setParams] = useSearchParams();
  const focus = z.string().uuid().safeParse(params.get('focus'));
  const focusId = focus.success ? focus.data : null;
  const selected = focusId;
  const reading = params.get('view') === '1';
  const [term, setTerm] = useState(''),
    [limit, setLimit] = useState(30);
  const [findFilter, setFindFilter] = useState<FindFilter>('All finds');
  const allFindsButton = useRef<HTMLButtonElement>(null);
  const [discard, setDiscard] = useState(false);
  const [saved, setSaved] = useState<{
    id: string;
    listId: string;
    title: string;
    targetName: string;
    logId?: string | null;
    sourceId?: string;
    separated?: boolean;
  } | null>(null);
  const draft = useDraft<FilingDraft>(
    'inbox-filing',
    { pending: null },
    (value): value is FilingDraft => filingDraft.safeParse(value).success,
  );
  const pending = draft.form.pending;
  const undo = useMutation({
    mutationFn: ({ id, sourceId }: { id: string; sourceId: string }) => api.separateItem(id, sourceId),
    onSuccess: ({ item }, { sourceId }) => {
      setSaved((current) =>
        current?.sourceId === sourceId
          ? { ...current, id: item.id, sourceId: undefined, separated: true }
          : current,
      );
      void client.invalidateQueries();
    },
  });
  const file = useMutation({
    mutationKey: ['inbox'],
    mutationFn: (value: NonNullable<FilingDraft['pending']>) =>
      api.fileInbox(
        value.entry.id,
        value.targetId,
        value.entry.revision,
        draft.operationId.current,
        ...(value.merge ? ([value.merge] as const) : []),
      ),
    onSuccess: ({ item, logId, sourceId }, { targetName }) => {
      draft.clear({ pending: null });
      draft.setForm({ pending: null });
      draft.operationId.current = crypto.randomUUID();
      setSaved({
        id: item.id,
        listId: item.listId,
        title: item.title,
        targetName,
        logId: sourceId ? null : logId,
        sourceId,
      });
      void client.invalidateQueries();
      requestAnimationFrame(() => {
        const target = focusAfterFiling.current;
        const heading = document.querySelector<HTMLElement>('main h1');
        if (target?.isConnected) target.focus({ preventScroll: true });
        else if (heading) {
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        }
      });
    },
    onError: () => {
      // A lost reply may follow a completed filing; refresh without losing its retry receipt.
      void client.invalidateQueries({ queryKey: ['inbox'] });
    },
  });
  function beginFiling(current: InboxEntry, target: { id: string; name: string }, merge?: MergeTarget) {
    if (pending || file.isPending || !online) return;
    const row = document.getElementById(`find-${current.id}`);
    focusAfterFiling.current =
      row?.nextElementSibling?.querySelector<HTMLElement>('button') ??
      row?.previousElementSibling?.querySelector<HTMLElement>('button') ??
      null;
    const next = { pending: { entry: current, targetId: target.id, targetName: target.name, merge } };
    undo.reset();
    setSaved(null);
    draft.checkpoint(next);
    setDuplicateFiling(null);
    closeEditor();
    file.mutate(next.pending);
  }
  const checkFiling = useMutation({
    mutationFn: async (value: { entry: InboxEntry; target: ListSummary }) => {
      const { items } = await client.fetchQuery({
        queryKey: ['items', value.target.id],
        queryFn: () => api.items(value.target.id),
        staleTime: 0,
      });
      return {
        ...value,
        items: filingMatches(items, value.entry),
      };
    },
    onSuccess: ({ entry, target, items }) => {
      if (live.current) {
        if (items.length) setDuplicateFiling({ entry, target, items });
        else beginFiling(entry, target);
      }
    },
    onSettled: () => {
      preflightLock.current = false;
    },
  });
  function requestFiling(entry: InboxEntry, target: ListSummary) {
    if (pending || file.isPending || preflightLock.current || !online) return;
    preflightLock.current = true;
    setDuplicateFiling(null);
    checkFiling.mutate({ entry, target });
  }
  const entries = query.data?.entries ?? [];
  const search = term.trim().toLocaleLowerCase();
  const matching = search
    ? entries.filter((entry) =>
        [
          entry.title,
          entry.type,
          entry.note,
          contextSearchText(entry.context),
          ...(entry.visits ?? []).flatMap((v) => [
            v.note,
            v.context.location,
            v.context.order,
            v.context.version,
          ]),
        ]
          .join(' ')
          .toLocaleLowerCase()
          .includes(search),
      )
    : entries;
  const filtered =
    findFilter === 'All finds'
      ? matching
      : matching.filter((find) =>
          findFilter === 'Want to try'
            ? find.wantToTry
            : find.photo?.available || find.visits?.some((visit) => visit.photo?.available),
        );
  const entry = entries.find((entry) => entry.id === selected);
  function closeEditor() {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('focus');
        next.delete('view');
        next.delete('visit');
        next.delete('file');
        return next;
      },
      { replace: true },
    );
  }
  function openFind(id: string, view: boolean, fileFirst = false) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('focus', id);
      next.delete('visit');
      if (fileFirst) next.set('file', '1');
      else next.delete('file');
      if (view) next.set('view', '1');
      else next.delete('view');
      return next;
    });
  }
  return (
    <>
      <RecallHeading
        title="Unfiled"
        tools={
          <button className="primary" type="button" onClick={() => requestAddEntry({ listId: 'inbox' })}>
            <Plus size={18} aria-hidden="true" /> Add item
          </button>
        }
      />
      <section className="wu">
        <div className="wu-lead spread">
          <p>Saved. Filing can wait.</p>
          <span className="flex">
            <LockSimple size={16} aria-hidden="true" />
            Private
          </span>
        </div>
        {query.data && (
          <div className="spread wu-find">
            <RecallSearch
              value={term}
              onChange={(value) => {
                setTerm(value);
                setLimit(30);
              }}
              label="Find in Unfiled"
              placeholder="Name, note or detail"
            />
            <span className="meta" aria-live="polite">
              {filtered.length} {filtered.length === 1 ? 'find' : 'finds'}
            </span>
          </div>
        )}
        {!!entries.length && (
          <div className="wu-filters" role="group" aria-label="Filter Unfiled">
            {findFilters.map((label) => (
              <button
                type="button"
                key={label}
                ref={label === 'All finds' ? allFindsButton : undefined}
                aria-pressed={findFilter === label}
                onClick={() => {
                  setLimit(30);
                  setFindFilter(label);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {pending && (
          <section className="inbox-pending" aria-label="Pending filing">
            <p className="overline">FILING RECEIPT</p>
            <h3>{pending.entry.title}</h3>
            <p>
              {pending.targetName} · {pending.merge ? 'Merge with existing item' : 'Unranked'}
            </p>
            <p>
              This request stays fixed until confirmed. If its reply was lost, retrying finds the same saved
              record.
            </p>
            <div className="data-actions">
              <button
                className="primary"
                disabled={!online || file.isPending}
                onClick={() => file.mutate(pending)}
              >
                Retry same filing
              </button>
              <button className="outline" disabled={file.isPending} onClick={() => setDiscard(true)}>
                Discard filing receipt
              </button>
            </div>
            {file.isError && (
              <p className="form-error" role="alert">
                {file.error.message}
              </p>
            )}
          </section>
        )}
        {saved && (
          <p className="wu-receipt spread" role="status">
            <span className="flex">
              <Check size={18} aria-hidden="true" />“{saved.title}”{' '}
              {saved.sourceId ? 'merged' : saved.separated ? 'separated' : 'filed'} in {saved.targetName}.
            </span>
            {saved.sourceId && (
              <button
                type="button"
                disabled={!online || undo.isPending}
                onClick={() => {
                  if (saved.sourceId) undo.mutate({ id: saved.id, sourceId: saved.sourceId });
                }}
              >
                Undo merge
              </button>
            )}
            {undo.isError && <span role="alert">{undo.error.message}</span>}
            <Link to={recordHref(saved.listId, saved.logId ? 'log' : 'item', saved.logId ?? saved.id)}>
              Open filed record →
            </Link>
          </p>
        )}
        {query.isPending && <p role="status">Opening Unfiled…</p>}
        {query.isError && (
          <p role="alert">
            {query.error.message}{' '}
            <button className="outline" onClick={() => void query.refetch()}>
              Retry Unfiled
            </button>
          </p>
        )}
        {query.data && (
          <>
            {!entries.length && (
              <section className="inbox-empty">
                <BlankSlips className="inbox-blank-slips" />
                <div>
                  <h2>A place for the maybes.</h2>
                  <p>Save a name or link. Choose a collection later.</p>
                  <button className="outline" onClick={() => requestAddEntry({ listId: 'inbox' })}>
                    {saved ? 'Save another find →' : 'Save your first find →'}
                  </button>
                </div>
              </section>
            )}
            {!!entries.length && !filtered.length && (
              <div className="wu-no-results">
                <p>{search ? `No Unfiled finds match “${term}”.` : 'No finds match this filter.'}</p>
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    setTerm('');
                    setFindFilter('All finds');
                    setLimit(30);
                    allFindsButton.current?.focus();
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
            {lists.isError && !!entries.length && (
              <p className="form-error" role="alert">
                Collections couldn’t load.{' '}
                <button type="button" onClick={() => void lists.refetch()}>
                  Try again
                </button>
              </p>
            )}
            {!!filtered.length && (
              <ul className="wu-list">
                {filtered.slice(0, limit).map((find) => (
                  <li key={find.id} id={`find-${find.id}`} className="wu-row">
                    <div className="wu-item" data-inbox-id={find.id}>
                      <button
                        type="button"
                        className="wu-read"
                        aria-label={`View ${find.title}`}
                        aria-describedby={`find-detail-${find.id}`}
                        disabled={!!pending || checkFiling.isPending || !!creatingBusyId}
                        onClick={() => openFind(find.id, true)}
                      >
                        <FindCover entry={find} key={find.revision} />
                        <span className="wu-label" id={`find-detail-${find.id}`}>
                          <span className="wu-date">
                            {[
                              find.type,
                              formatRelativeTimestamp(find.createdAt),
                              find.visits?.length
                                ? inboxVisitCount(find) +
                                  ' ' +
                                  (inboxVisitCount(find) === 1 ? 'entry' : 'entries')
                                : find.memory && 'Experienced ' + formatDate(find.memory.happenedOn),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                            {find.photo?.available && <span className="sr-only"> · Photo</span>}
                          </span>
                          <strong>
                            {find.title} <ArrowUpRight size={17} aria-hidden="true" />
                          </strong>
                          {find.note && <span className="wu-note">{find.note}</span>}
                          {find.wantToTry && (
                            <span className="flex">
                              <BookmarkSimple size={15} aria-hidden="true" />
                              Want to try
                            </span>
                          )}
                          {find.decision && <CallBadge value={find.decision} />}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="plain wu-edit"
                        aria-label={`Edit ${find.title}`}
                        disabled={!!pending || checkFiling.isPending || !!creatingBusyId}
                        onClick={() => openFind(find.id, false)}
                      >
                        <NotePencil size={18} aria-hidden="true" /> Edit
                      </button>
                    </div>
                    {lists.data && (
                      <InboxFileActions
                        entry={find}
                        collections={collections}
                        disabled={
                          !!pending ||
                          checkFiling.isPending ||
                          (!!creatingBusyId && creatingBusyId !== find.id) ||
                          !online
                        }
                        creating={creatingBusyId === find.id}
                        checking={checkFiling.isPending && checkFiling.variables.entry.id === find.id}
                        error={
                          checkFiling.isError && checkFiling.variables.entry.id === find.id
                            ? checkFiling.error.message
                            : ''
                        }
                        duplicate={duplicateFiling?.entry.id === find.id ? duplicateFiling : null}
                        onBusyChange={(busy) =>
                          setCreatingBusyId((current) =>
                            busy ? find.id : current === find.id ? null : current,
                          )
                        }
                        onFile={(target) => requestFiling(find, target)}
                        onMerge={(merge) => {
                          if (duplicateFiling)
                            beginFiling(duplicateFiling.entry, duplicateFiling.target, merge);
                        }}
                        onCancelDuplicate={() => setDuplicateFiling(null)}
                        onFileSeparate={() => {
                          if (duplicateFiling) beginFiling(duplicateFiling.entry, duplicateFiling.target);
                        }}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {filtered.length > limit && (
              <button className="outline" onClick={() => setLimit(limit + 30)}>
                Show more finds
              </button>
            )}
          </>
        )}
      </section>
      {selected && entry && reading && !pending ? (
        <RecordDetails
          key={selected}
          record={{ kind: 'inbox', entry }}
          focusedVisit={params.get('visit')}
          listName="Unfiled"
          onClose={location.state?.returnToJournal === true ? () => navigate(-1) : closeEditor}
          showSaveConfirmation={edit.saved}
          onEdit={() =>
            location.state?.returnToJournal === true
              ? edit.open('/inbox?focus=' + selected)
              : openFind(selected, false)
          }
          onFile={() => openFind(selected, false, true)}
        />
      ) : (
        selected &&
        query.data &&
        (!reading || (!query.isFetching && !query.isError)) &&
        !pending && (
          <InboxEntryEditor
            key={selected}
            id={selected}
            entry={entry}
            onClose={edit.fromReader ? edit.cancel : closeEditor}
            onSaved={edit.fromReader ? edit.confirm : undefined}
            onRemoved={closeEditor}
            onFile={beginFiling}
            fileFirst={params.get('file') === '1'}
          />
        )
      )}
      {selected && reading && !entry && query.isFetching && <p role="status">Opening saved find…</p>}
      {discard && (
        <ConfirmDialog
          title="Discard this filing receipt?"
          description="The request may already have filed this find. Check your collections and Trash before starting another filing. This only removes this device’s retry receipt."
          confirmLabel="Discard receipt"
          onClose={() => setDiscard(false)}
          onConfirm={() => {
            draft.clear({ pending: null });
            draft.setForm({ pending: null });
            draft.operationId.current = crypto.randomUUID();
            file.reset();
            setDiscard(false);
            void query.refetch();
          }}
        />
      )}
    </>
  );
}
