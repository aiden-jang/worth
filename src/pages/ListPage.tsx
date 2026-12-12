import { ArrowLeft, DotsThree, GearSix, PresentationChart, ShareNetwork } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, RequestError } from '../api';
import { ActivityView } from '../components/ActivityView';
import { FolderIcon } from '../components/FolderIcon';
import { CollectionView } from '../components/CollectionView';
import { CollectionWorkbench } from '../components/CollectionWorkbench';
import { ItemEditor } from '../components/ItemEditor';
import { RecordDetails } from '../components/RecordDetails';
import { CollectionLogEditor } from '../components/CollectionLogEditor';
import { ListSettings } from '../components/ListSettings';
import { ShareDialog } from '../components/ShareDialog';
import { usePageTitle } from '../hooks/usePageTitle';
import { showMessage } from '../shared/feedback';
import '../collection-detail.css';

export function ListPage() {
  const { listId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const listQuery = useQuery({
    queryKey: ['list', listId],
    queryFn: () => api.list(listId),
    enabled: Boolean(listId),
  });
  const list = listQuery.data?.list;
  usePageTitle(list?.name ?? 'Opening list');
  const itemsQuery = useQuery({
    queryKey: ['items', listId],
    queryFn: () => api.items(listId),
    enabled: list?.kind === 'collection',
  });
  const logsQuery = useQuery({
    queryKey: ['logs', listId],
    queryFn: () => api.logs(listId),
    enabled: Boolean(listId),
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const options = useRef<HTMLDetailsElement>(null);
  const [showShare, setShowShare] = useState(false);
  const [showWorkbench, setShowWorkbench] = useState(false);
  const creating = params.get('new') === '1';
  const focus = params.get('focus');
  const focusLogComposer = params.get('log') === '1';
  const focusNoteComposer = params.get('note') === '1';
  const focusCapture = params.get('capture') === '1' || location.state?.collectionReaderFocusCapture === true;
  const focusedItemId = focus?.startsWith('item:') ? focus.slice('item:'.length) : null;
  const focusLogId = focus?.startsWith('log:') ? focus.slice('log:'.length) : null;
  const editingItemFromReader = Boolean(focusedItemId) && params.get('view') === 'edit';
  const reading = params.get('view') === '1' && !creating && !focusLogComposer && !focusNoteComposer;
  const collectionReaderItemId =
    typeof location.state?.collectionReaderItemId === 'string' ? location.state.collectionReaderItemId : null;
  const readerNavigation = collectionReaderItemId
    ? { replace: true, state: location.state, preventScrollReset: true }
    : undefined;

  useEffect(() => {
    setSelectedId(focusedItemId);
    setShowSettings(false);
    setShowShare(false);
    setShowWorkbench(false);
  }, [focus, focusedItemId, listId]);

  function openCollectionReader(id: string) {
    setParams(
      { focus: `item:${id}`, view: '1' },
      {
        state: { collectionReaderItemId: id, collectionReaderFocusCapture: focusCapture },
        preventScrollReset: true,
      },
    );
  }

  function restoreCollectionReaderFocus() {
    const row = [...document.querySelectorAll<HTMLElement>('.collection-index-row')].find(
      (entry) => entry.dataset.itemId === collectionReaderItemId,
    );
    return (
      row?.querySelector<HTMLElement>(':scope > button') ??
      document.querySelector<HTMLElement>('[data-collection-filter-trigger]')
    );
  }

  function closeEditor() {
    setSelectedId(null);
    if (collectionReaderItemId) {
      void navigate(-1);
      return;
    }
    if (creating || focus) setParams({}, { replace: true });
  }

  function openSavedItemAfterEdit() {
    if (location.state?.returnToSavedReader === true) {
      showMessage('Changes saved.');
      void navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    next.set('view', '1');
    setParams(next, {
      replace: true,
      preventScrollReset: true,
      state: { ...location.state, itemEditSaved: true },
    });
  }

  if (listQuery.isPending) return <main className="light-page page-width loading-line">Opening list…</main>;
  if (listQuery.isError) {
    const missing = listQuery.error instanceof RequestError && listQuery.error.status === 404;
    return (
      <main className="light-page page-width error-page">
        <h1>{missing ? 'List not found.' : "Couldn't open this list."}</h1>
        {!missing && (
          <button className="button button-outline" onClick={() => void listQuery.refetch()}>
            Try again
          </button>
        )}
        <Link to="/lists">Back to lists</Link>
      </main>
    );
  }
  if (!list)
    return (
      <main className="light-page page-width error-page">
        <h1>List not found.</h1>
        <Link to="/lists">Back to lists</Link>
      </main>
    );

  const items = itemsQuery.data?.items ?? [];
  const logs = logsQuery.data?.logs ?? [];
  const focusedLog = focusLogId ? (logs.find((log) => log.id === focusLogId) ?? null) : null;
  const selected =
    items.find((item) => item.id === (reading ? focusedItemId : selectedId)) ??
    (focusedLog?.itemId
      ? (items.find(
          (item) => item.id === focusedLog.itemId || item.mergedIds?.includes(focusedLog.itemId ?? ''),
        ) ?? null)
      : null);
  const coverError =
    location.state && typeof location.state === 'object' && 'coverError' in location.state
      ? String(location.state.coverError)
      : '';

  const backLink = (
    <Link className="back-link" to={`/lists?kind=${list.kind}${list.archived ? '&archived=1' : ''}`}>
      <ArrowLeft size={16} /> {list.kind === 'collection' ? 'Collections' : 'Activity'}
    </Link>
  );
  const optionsMenu = (
    <details ref={options} data-menu className="list-head-actions collection-options">
      <summary aria-label="Collection options">
        <DotsThree size={28} weight="bold" />
      </summary>
      <div className="collection-options-panel">
        {list.kind === 'collection' && (
          <button
            className="button button-outline"
            disabled={itemsQuery.isPending || itemsQuery.isError || logsQuery.isPending || logsQuery.isError}
            onClick={() => setShowWorkbench(true)}
          >
            More tools
          </button>
        )}
        {list.kind === 'collection' && (
          <Link className="button button-outline" to={`/lists/${list.id}/show`}>
            <PresentationChart size={18} /> Show list
          </Link>
        )}
        {list.kind === 'collection' && (
          <button
            className="button button-outline"
            onClick={(event) => {
              // Safari does not focus a button on pointer activation; the dialog needs its return target.
              event.currentTarget.focus();
              setShowShare(true);
            }}
          >
            <ShareNetwork size={18} /> Share
          </button>
        )}
        <button
          className="icon-button settings-button"
          aria-label="List settings"
          onClick={(event) => {
            const menu = event.currentTarget.closest('details');
            if (menu) menu.open = false;
            setShowSettings(true);
          }}
        >
          <GearSix size={20} /> Settings
        </button>
      </div>
    </details>
  );
  const notices = (
    <>
      {list.archived && (
        <div className="collection-archive-notice" role="status">
          <span>Archived collection. You can still open and edit its records.</span>
          <button className="button button-outline" onClick={() => setShowSettings(true)}>
            Open settings to unarchive
          </button>
        </div>
      )}
      {coverError && (
        <p className="collection-cover-notice" role="status">
          Collection saved. {coverError}
        </p>
      )}
    </>
  );
  const collectionHeader = (utilities?: ReactNode, capture?: ReactNode) => (
    <>
      <div className="collection-topbar">
        {backLink}
        {utilities}
        {optionsMenu}
      </div>
      <header className="collection-banner">
        <FolderIcon
          size="large"
          name={list.name}
          artwork={list.artwork}
          cover={
            list.hasCoverPhoto
              ? `/api/lists/${list.id}/cover?v=${list.coverRevision ?? list.updatedAt}`
              : null
          }
        />
        <div className="collection-identity">
          <h1>{list.name}</h1>
          <p className="list-record-count">
            {list.itemCount} {list.itemCount === 1 ? 'item' : 'items'} · {list.rankedCount} ranked
          </p>
          {list.description && <p className="list-user-description">{list.description}</p>}
        </div>
        {capture}
      </header>
      {notices}
    </>
  );

  return (
    <main className={`light-page list-page page-width ${list.kind}-list-page`}>
      {list.kind === 'activity' ? (
        <>
          {backLink}
          <section className="list-page-head">
            <div>
              <p className="overline">YOUR ACTIVITY</p>
              <h1>{list.name}</h1>
              <p className="list-record-count">
                {list.logCount} {list.logCount === 1 ? 'log' : 'logs'}
              </p>
              {list.description && <p className="list-user-description">{list.description}</p>}
            </div>
            {optionsMenu}
          </section>
          {notices}
        </>
      ) : (
        (itemsQuery.isPending || logsQuery.isPending || itemsQuery.isError || logsQuery.isError) &&
        collectionHeader()
      )}
      {showSettings && (
        <ListSettings
          listId={listId}
          archived={list.archived ?? false}
          name={list.name}
          description={list.description}
          isCollection={list.kind === 'collection'}
          artwork={list.artwork ?? null}
          hasCoverPhoto={list.hasCoverPhoto}
          updatedAt={list.updatedAt}
          coverRevision={list.coverRevision}
          onClose={() => {
            setShowSettings(false);
            options.current?.querySelector('summary')?.focus();
          }}
          onDeleted={() => navigate('/lists')}
        />
      )}
      {showWorkbench && (
        <CollectionWorkbench
          key={list.id}
          list={list}
          items={items}
          logs={logs}
          onClose={() => setShowWorkbench(false)}
          onOpenItem={setSelectedId}
          onRevisit={(id) => {
            setSelectedId(id);
            setParams({ focus: `item:${id}`, log: '1' });
          }}
        />
      )}

      {list.kind === 'collection' ? (
        <>
          {itemsQuery.isPending || logsQuery.isPending ? (
            <p className="loading-line">Loading collection…</p>
          ) : itemsQuery.isError || logsQuery.isError ? (
            <p className="error-banner" role="alert">
              Couldn't load this collection.{' '}
              <button
                onClick={() => {
                  void itemsQuery.refetch();
                  void logsQuery.refetch();
                }}
              >
                Try again
              </button>
            </p>
          ) : (
            <CollectionView
              renderHeader={collectionHeader}
              key={listId}
              list={list}
              items={items}
              focusCapture={focusCapture}
              readerItemId={reading ? collectionReaderItemId : null}
              onReadItem={openCollectionReader}
              onOpenDetails={setSelectedId}
              onAddNote={(id) => {
                setSelectedId(id);
                setParams({ focus: `item:${id}`, note: '1' });
              }}
              onLogRevisit={(id) => {
                setSelectedId(id);
                setParams({ focus: `item:${id}`, log: '1' });
              }}
            />
          )}
          {reading && (selected || focusedLog) ? (
            <RecordDetails
              key={focusedLog?.id ?? selected!.id}
              listName={list.name}
              record={
                focusedLog
                  ? { kind: 'log', log: focusedLog, item: selected ?? undefined }
                  : {
                      kind: 'item',
                      item: selected!,
                      logs,
                      rank: list.rankedIds.indexOf(selected!.id) + 1 || undefined,
                    }
              }
              onClose={closeEditor}
              fromCollection={!!collectionReaderItemId}
              showSaveConfirmation={reading && !focusedLog && location.state?.itemEditSaved === true}
              restoreFocus={collectionReaderItemId ? restoreCollectionReaderFocus : undefined}
              onEdit={() => {
                const next = new URLSearchParams(params);
                next.set('view', 'edit');
                setParams(next, {
                  replace: true,
                  preventScrollReset: true,
                  state: { ...location.state, itemEditSaved: false },
                });
              }}
              onRevisit={
                selected && !focusedLog
                  ? () => setParams({ focus: `item:${selected.id}`, log: '1' }, readerNavigation)
                  : undefined
              }
              onOpenLog={(id) => setParams({ focus: `log:${id}`, view: '1' }, readerNavigation)}
            />
          ) : focusedLog && params.get('view') === 'edit' ? (
            <CollectionLogEditor
              key={focusedLog.id}
              listId={listId}
              log={focusedLog}
              onClose={() =>
                setParams({ focus: `log:${focusedLog.id}`, view: '1' }, readerNavigation ?? { replace: true })
              }
            />
          ) : (
            (creating || selected) && (
              <ItemEditor
                key={`${listId}:${creating ? 'new' : selected?.id}`}
                listId={listId}
                item={creating ? null : selected}
                collectionName={list.name}
                items={items}
                logs={logs}
                focusLogId={focusLogId}
                focusLogComposer={focusLogComposer}
                focusNoteComposer={focusNoteComposer}
                onClose={closeEditor}
                onSaved={editingItemFromReader ? openSavedItemAfterEdit : undefined}
                onCreated={(id) => {
                  setParams({}, { replace: true });
                  setSelectedId(id);
                }}
              />
            )
          )}
          {showShare && (
            <ShareDialog key={list.id} list={list} items={items} onClose={() => setShowShare(false)} />
          )}
        </>
      ) : (
        <ActivityView
          listName={list.name}
          listId={listId}
          aliases={{ groups: list.exerciseAliases ?? [], revision: list.exerciseAliasRevision ?? 0 }}
          logs={logs}
          loading={logsQuery.isPending}
          error={logsQuery.isError}
          onRetry={() => void logsQuery.refetch()}
          newOpen={creating}
          focusLogId={focus?.startsWith('log:') ? focus.slice('log:'.length) : null}
          onCloseNew={closeEditor}
          onNew={(workoutId, exercise = '') =>
            setParams({ new: '1', ...(workoutId ? { workout: workoutId, exercise } : {}) })
          }
        />
      )}
    </main>
  );
}
