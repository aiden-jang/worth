import { usePageTitle } from '../hooks/usePageTitle';
import { CoverCrop } from '../components/CoverCrop';
import { TemplatePicker } from '../components/CollectionTemplates';
import { FieldNamesInput } from '../components/CollectionFields';
import { readFieldNames } from '../shared/collection-fields';
import type { CollectionTemplate } from '../shared/templates';
import '../templates.css';
import '../directory.css';
import { ArrowRight, ListBullets, Plus, SquaresFour, X } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api';
import { CollectionArtwork } from '../components/CollectionArtwork';
import { CollectionArtworkPicker } from '../components/CollectionArtworkPicker';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useViewPreference } from '../hooks/useViewPreference';
import type { CollectionArt, ListKind } from '../shared/models';
import { preparePhoto } from '../shared/photos';
import { starterCollectionCover } from '../shared/starter-covers';
import { collectionStarters as suggestions } from '../shared/collection-starters';
import { CollectionStarters } from '../components/CollectionStarters';

import {
  CollectionDirectoryControls,
  ListDirectory,
  type CollectionOrder,
} from '../components/ListDirectory';

const collectionOrderStorageKey = 'worth:collection-order';

function savedCollectionOrder(): CollectionOrder {
  if (typeof window === 'undefined') return 'recent';
  let value: string | null;
  try {
    value = window.localStorage.getItem(collectionOrderStorageKey);
  } catch {
    return 'recent';
  }
  return value === 'name' ||
    value === 'items' ||
    value === 'ranked' ||
    value === 'favorites' ||
    value === 'recent'
    ? value
    : 'recent';
}

export function ListsPage() {
  const lists = useQuery({ queryKey: ['lists'], queryFn: api.lists });
  const client = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const creating = params.get('create') === '1';
  usePageTitle(creating ? 'New collection' : 'Collections');
  const showingArchived = params.get('archived') === '1' && !creating;
  const archivedLists = useQuery({
    queryKey: ['lists', 'archived'],
    queryFn: api.archivedLists,
    enabled: showingArchived,
  });
  const directory = showingArchived ? archivedLists : lists;
  const [detailText, setDetailText] = useState('');
  const [templateToUse, setTemplateToUse] = useState<CollectionTemplate | null>(null);
  const detailNames = readFieldNames(detailText);
  const [name, setName] = useState('');
  const kind = 'collection';
  const [description, setDescription] = useState('');
  const [artwork, setArtwork] = useState<CollectionArt | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState('');
  const coverInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [collectionOrder, setCollectionOrder] = useState<CollectionOrder>(savedCollectionOrder);
  const [collectionQuery, setCollectionQuery] = useViewPreference('collection-directory:query', '');
  const [layout, setLayout] = useViewPreference<'grid' | 'list'>('collection-directory:layout', 'grid');
  const [directoryToolsOpen, setDirectoryToolsOpen] = useState(false);
  const collectionLists = directory.data?.lists.filter((list) => list.kind === 'collection') ?? [];
  const { state } = useLocation();
  const rememberOpener = useReturnFocus(
    !creating && !directory.isPending,
    typeof state?.focusCollection === 'string' ? 'folder-' + state.focusCollection : undefined,
    'collection-directory-search',
  );
  const query = collectionQuery.trim().toLocaleLowerCase();
  const matchingCollectionLists = collectionLists.filter((list) => {
    return !query || `${list.name} ${list.description}`.toLocaleLowerCase().includes(query);
  });
  const total = collectionLists.length;
  const folderCount =
    (query && total ? matchingCollectionLists.length + ' of ' : '') +
    total +
    (total === 1 ? ' collection' : ' collections');
  const itemCount = matchingCollectionLists.reduce((sum, list) => sum + list.itemCount, 0);
  const orderedCollectionLists = matchingCollectionLists.sort((left, right) => {
    if (collectionOrder === 'name') return left.name.localeCompare(right.name);
    if (collectionOrder === 'items')
      return right.itemCount - left.itemCount || right.updatedAt - left.updatedAt;
    if (collectionOrder === 'ranked')
      return (
        right.rankedCount - left.rankedCount ||
        right.favoriteCount - left.favoriteCount ||
        right.updatedAt - left.updatedAt
      );
    if (collectionOrder === 'favorites')
      return (
        right.favoriteCount - left.favoriteCount ||
        right.rankedCount - left.rankedCount ||
        right.updatedAt - left.updatedAt
      );
    return right.updatedAt - left.updatedAt;
  });
  const needsDirectoryTools =
    collectionLists.length > 3 || !!collectionQuery.trim() || collectionOrder !== 'recent';
  useEffect(() => {
    if (needsDirectoryTools) setDirectoryToolsOpen(true);
  }, [needsDirectoryTools]);
  const pageTitle = 'Collections';
  const pageDescription = showingArchived
    ? 'Still here. Open a collection’s settings to unarchive it.'
    : 'The good, the meh, and the “not again.”';
  const create = useMutation({
    mutationFn: async (input: {
      name: string;
      kind: ListKind;
      description: string;
      coverFile: File | null;
      artwork: CollectionArt | null;
      detailFields: string[];
    }) => {
      const created = await api.createList(input);
      if (!input.coverFile) return { ...created, coverError: '' };
      try {
        await api.uploadListCover(
          created.list.id,
          await preparePhoto(input.coverFile),
          created.list.coverRevision ?? 0,
        );
        return { ...created, coverError: '' };
      } catch (error) {
        return {
          ...created,
          coverError:
            error instanceof Error
              ? error.message
              : 'The collection was saved, but its cover could not upload.',
        };
      }
    },
    onSuccess: ({ list, coverError }) => {
      void client.invalidateQueries({ queryKey: ['lists'] });
      void client.invalidateQueries({ queryKey: ['overview'] });
      void client.invalidateQueries({ queryKey: ['patterns'] });
      navigate(`/lists/${list.id}?capture=1`, {
        replace: true,
        state: coverError ? { coverError } : undefined,
      });
    },
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(collectionOrderStorageKey, collectionOrder);
    } catch {
      /* Browsing still works when device storage is blocked. */
    }
  }, [collectionOrder]);

  useEffect(() => {
    if (!coverFile) {
      setCoverPreview('');
      return;
    }
    const preview = URL.createObjectURL(coverFile);
    setCoverPreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [coverFile]);

  function chooseSuggestion(suggestion: (typeof suggestions)[number]) {
    setName(suggestion.name);
    setDescription('');
    setCoverFile(null);
    openCreate('starter-' + encodeURIComponent(suggestion.name));
  }

  function applyTemplate(template: CollectionTemplate) {
    setName(template.collectionName);
    setDescription(template.description);
    setArtwork(template.artwork);
    setDetailText(template.detailFields.join('\n'));
    setCoverFile(null);
    if (coverInput.current) coverInput.current.value = '';
    setTemplateToUse(null);
    nameInput.current?.focus();
  }

  function openCreate(opener: string) {
    rememberOpener(opener);
    setParams({ create: '1', kind: 'collection' }, { state: { fromDirectory: true } });
  }

  function closeCreate() {
    if (state?.fromDirectory) navigate(-1);
    else setParams({}, { replace: true });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !detailNames.success) return;
    create.mutate({
      name: name.trim(),
      kind,
      description: description.trim(),
      coverFile,
      artwork,
      detailFields: detailNames.data,
    });
  }

  function requestCloseCreate() {
    if (name.trim() || description.trim() || coverFile || artwork || detailText.trim()) {
      setConfirmingDiscard(true);
      return;
    }
    closeCreate();
  }

  function discardDraft() {
    setName('');
    setDetailText('');
    setArtwork(null);
    setDescription('');
    setCoverFile(null);
    setConfirmingDiscard(false);
    closeCreate();
  }

  return (
    <main className={`light-page lists-page page-width${creating ? '' : ' directory-page'}`}>
      <div className="page-head">
        <div>
          <h1>{pageTitle}</h1>
          {creating ? (
            <p>{pageDescription}</p>
          ) : (
            directory.isSuccess && (
              <p className="directory-count" role="status">
                {showingArchived && (!query || !total)
                  ? pageDescription
                  : folderCount + (total ? ` · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : '')}
              </p>
            )
          )}
        </div>
        {!creating && (
          <div className="list-page-actions">
            <button
              id="new-collection"
              className="button button-accent"
              onClick={() => openCreate('new-collection')}
            >
              <Plus size={18} aria-hidden="true" /> New collection
            </button>
          </div>
        )}
      </div>

      {!creating && (
        <div className="directory-toolbar">
          <div className="collection-status-controls" role="group" aria-label="Collection status">
            <button
              className="button button-outline"
              aria-pressed={!showingArchived}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.delete('archived');
                setParams(next);
              }}
            >
              Current
            </button>
            <button
              className="button button-outline"
              aria-pressed={showingArchived}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.set('archived', '1');
                setParams(next);
              }}
            >
              Archived
            </button>
          </div>
          {(needsDirectoryTools || directoryToolsOpen) && (
            <CollectionDirectoryControls
              order={collectionOrder}
              onOrderChange={setCollectionOrder}
              query={collectionQuery}
              onQueryChange={setCollectionQuery}
            />
          )}
          {!!total && (
            <div className="directory-layout" role="group" aria-label="Collection layout">
              <button
                type="button"
                aria-label="Grid view"
                title="Grid view"
                aria-pressed={layout === 'grid'}
                onClick={() => setLayout('grid')}
              >
                <SquaresFour size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="List view"
                title="List view"
                aria-pressed={layout === 'list'}
                onClick={() => setLayout('list')}
              >
                <ListBullets size={20} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {creating && (
        <section className="create-panel cabinet-create" aria-label="Create a list">
          <div className="panel-title">
            <div>
              <p className="overline">NEW {kind.toUpperCase()}</p>
              <h2>What are you collecting?</h2>
            </div>
            <button className="icon-button" aria-label="Close" onClick={requestCloseCreate}>
              <X size={20} />
            </button>
          </div>
          <div className="cabinet-create-layout">
            <form onSubmit={submit} className="create-form">
              <label>
                Name
                <input
                  ref={nameInput}
                  autoFocus
                  value={name}
                  maxLength={80}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Coffee, movies, books…"
                  required
                />
              </label>
              {create.isError && <p className="form-error">{create.error.message}</p>}
              {!detailNames.success && (
                <p className="form-error" role="alert">
                  Reusable details: {detailNames.error.issues[0]?.message}
                </p>
              )}
              <button className="button button-accent" disabled={create.isPending || !detailNames.success}>
                {create.isPending ? 'Creating…' : `Create ${kind}`} <ArrowRight size={18} />
              </button>
              <details className="collection-customize form-wide">
                <summary>
                  {'Customize collection'} <span className="optional">optional</span>
                </summary>
                <div className="create-options">
                  <CollectionStarters
                    name={name}
                    disabled={create.isPending}
                    onChoose={(next) => {
                      setName(next);
                      nameInput.current?.focus();
                    }}
                  />
                  <TemplatePicker
                    disabled={create.isPending}
                    onUse={(template) => {
                      if (name.trim() || description.trim() || artwork || coverFile || detailText.trim())
                        setTemplateToUse(template);
                      else applyTemplate(template);
                    }}
                  />
                  <details className="create-artwork">
                    <summary>
                      Artwork <span className="optional">optional</span>
                    </summary>
                    <CollectionArtworkPicker name={name} value={artwork} onChange={setArtwork} />
                  </details>
                  <details className="create-extras form-wide">
                    <summary>
                      Reusable details <span className="optional">optional</span>
                    </summary>
                    <FieldNamesInput
                      value={detailText}
                      onChange={setDetailText}
                      disabled={create.isPending}
                    />
                  </details>
                  <details className="create-extras form-wide">
                    <summary>
                      {'Description & cover'} <span className="optional">optional</span>
                    </summary>
                    <label className="form-wide">
                      A short description <span className="optional">optional</span>
                      <input
                        value={description}
                        maxLength={280}
                        onChange={(event) => setDescription(event.target.value)}
                        placeholder="What belongs in this list?"
                      />
                    </label>
                    <div className="form-wide collection-cover-picker">
                      <label htmlFor="collection-cover-file">
                        Cover photo <span className="optional">optional · private</span>
                      </label>
                      <input
                        id="collection-cover-file"
                        ref={coverInput}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(event) => {
                          setCropFile(event.target.files?.[0] ?? null);
                          event.target.value = '';
                        }}
                      />
                      {coverPreview && (
                        <div className="collection-cover-preview">
                          <img src={coverPreview} alt="Selected collection cover preview" />
                          <div>
                            <strong>{coverFile?.name}</strong>
                            <button
                              type="button"
                              onClick={() => {
                                setCoverFile(null);
                                if (coverInput.current) coverInput.current.value = '';
                              }}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )}
                      <small>{coverFile ? coverFile.name : 'JPEG, PNG or WebP. A cover can wait.'}</small>
                    </div>
                  </details>
                </div>
              </details>
            </form>
            <aside className="cabinet-create-preview" aria-label="Collection preview">
              <p className="overline">YOUR COLLECTION</p>
              <CollectionArtwork name={name} cover={coverPreview || starterCollectionCover(name, artwork)} />
              <h3>{name.trim() || 'Your collection'}</h3>
              <p>A name is enough. The rest can wait.</p>
            </aside>
          </div>
          {cropFile && (
            <CoverCrop
              file={cropFile}
              onSave={async (file) => setCoverFile(file)}
              onClose={() => setCropFile(null)}
            />
          )}
          {templateToUse && (
            <ConfirmDialog
              title="Replace this collection draft?"
              description="Copies the template’s name, description, artwork and detail names into this draft, replacing those values and the selected cover. No collection is created until you choose Create collection."
              confirmLabel="Use template"
              onClose={() => setTemplateToUse(null)}
              onConfirm={() => applyTemplate(templateToUse)}
            />
          )}
          {confirmingDiscard && (
            <ConfirmDialog
              eyebrow="DISCARD DRAFT"
              title="Leave this list draft?"
              description="The name, description, and cover you entered will be lost."
              cancelLabel="Keep editing"
              confirmLabel="Discard draft"
              onConfirm={discardDraft}
              onClose={() => setConfirmingDiscard(false)}
            />
          )}
        </section>
      )}

      {!creating &&
        (directory.isPending ? (
          <p className="loading-line" role="status">
            Loading your lists…
          </p>
        ) : directory.isError ? (
          <p className="error-banner" role="alert">
            Couldn't load your lists. <button onClick={() => void directory.refetch()}>Try again</button>
          </p>
        ) : directory.data?.lists.length && collectionLists.length ? (
          <div className="list-groups" data-layout={layout}>
            {collectionLists.length > 0 && (
              <ListDirectory
                heading={showingArchived ? 'Archived collections' : 'Collections'}
                lists={orderedCollectionLists}
                onOpen={rememberOpener}
                onClearSearch={() => {
                  setCollectionQuery('');
                  document.getElementById('collection-directory-search')?.focus();
                }}
              />
            )}
          </div>
        ) : showingArchived ? (
          <section className="collection-directory-empty">
            <h2>No archived collections.</h2>
            <p>Archive a collection from its settings to put it here.</p>
          </section>
        ) : (
          <EmptyListScope onChoose={chooseSuggestion} />
        ))}
    </main>
  );
}

function EmptyListScope({ onChoose }: { onChoose: (suggestion: (typeof suggestions)[number]) => void }) {
  return (
    <section className="list-suggestions">
      <p className="overline">A FEW PLACES TO START</p>
      <p className="starter-intro">Start a collection, or open Archived.</p>
      <div>
        {suggestions.map((suggestion) => (
          <button
            className="starter-card cabinet-starter-card"
            id={'starter-' + encodeURIComponent(suggestion.name)}
            key={suggestion.name}
            onClick={() => onChoose(suggestion)}
          >
            <div className="cabinet-directory-picture">
              <CollectionArtwork name={suggestion.name} cover={starterCollectionCover(suggestion.name)} />
            </div>
            <span className="starter-card-copy">
              <strong>{suggestion.name}</strong>
              <small>{suggestion.kind}</small>
            </span>
            <Plus size={18} />
          </button>
        ))}
      </div>
    </section>
  );
}
