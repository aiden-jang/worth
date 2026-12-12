import { useListWindow } from '../hooks/useListWindow';
import { ExperienceEditor } from './ExperienceEditor';
import '../memories.css';
import {
  ArrowRight,
  DotsThree,
  FolderOpen,
  MagnifyingGlass,
  Plus,
  SlidersHorizontal,
  Stack,
  X,
} from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, RequestError } from '../api';
import { useConnection } from '../hooks/useConnection';
import { useDraft } from '../hooks/useDraft';
import { useSaveItemOpinion } from '../hooks/useSaveItemOpinion';
import { useViewPreference } from '../hooks/useViewPreference';
import {
  batchCaptureLimit,
  batchCaptureTitles,
  collectionItemTitleLimit,
} from '../shared/collection-capture';
import { wasOpenedLongAgo } from '../shared/collection-workspace';
import type { Item, ItemDecision, ListDetail } from '../shared/models';
import { CallFace } from './PersonalCall';
import { personalCalls, decisionLabel } from '../shared/decisions';
import {
  moveRank,
  visibleItems,
  type DecisionFilter,
  type ItemSort,
  type RankFilter,
} from '../shared/ranking';
import { BlankSlips } from './BlankSlips';
import { IndexRows, ItemPreview } from './CollectionIndex';
import { CollectionTools } from './CollectionTools';
import {
  browseModes,
  CollectionFilterFields,
  CollectionFilterSheet,
  emptyCollectionFilters,
  isPrimaryBrowseMode,
  rankLabels,
  sortLabels,
  visitLabels,
  type BrowseMode,
  type CollectionFilterValues,
} from './CollectionFilters';
import { ItemSheet } from './ItemSheet';
import { SavedViews } from './SavedViews';
import { announceSavedEntry, showMessage } from '../shared/feedback';
import type { SavedViewFilters } from '../shared/workspace';
import { brandKey, itemBrand, itemDetailSuggestions, itemIdentity } from '../shared/item-details';
import { matchingSavedItems } from '../shared/capture-assist';
import { itemInput } from '../shared/validation';
import { ConfirmDialog } from './ConfirmDialog';
import { ItemEditor } from './ItemEditor';

type CaptureDraft = {
  title: string;
  batchTitles: string;
  batchMode: boolean;
  wantToTry?: boolean;
  decision?: ItemDecision | null;
  keepSeparate?: boolean;
  parkedDecision?: ItemDecision | null;
  pendingItem?: { title: string; decision: ItemDecision | null; wantToTry: boolean };
};

const filterSheetMedia = '(max-width: 680px)';

export function CollectionView({
  renderHeader = (utilities, capture) => (
    <>
      {utilities}
      {capture}
    </>
  ),
  list,
  items,
  focusCapture,
  readerItemId,
  onReadItem,
  onOpenDetails,
  onAddNote,
  onLogRevisit,
}: {
  renderHeader?: (utilities: ReactNode, capture: ReactNode) => ReactNode;
  list: ListDetail;
  items: Item[];
  focusCapture: boolean;
  readerItemId: string | null;
  onReadItem: (id: string) => void;
  onOpenDetails: (id: string) => void;
  onAddNote: (id: string) => void;
  onLogRevisit: (id: string) => void;
}) {
  const client = useQueryClient();
  const [experienceOpen, setExperienceOpen] = useState(false);
  const captureRef = useRef<HTMLInputElement>(null);
  const [captureDetailsOpen, setCaptureDetailsOpen] = useState(false);
  const [trashTarget, setTrashTarget] = useState<Item | null>(null);
  const entryMenu = useRef<HTMLDetailsElement>(null);
  const batchCaptureRef = useRef<HTMLTextAreaElement>(null);
  const restoreCaptureFocus = useRef<'single' | 'batch' | null>(null);
  const captureDraft = useDraft<CaptureDraft>(
    `capture:${list.id}`,
    { title: '', batchTitles: '', batchMode: false, wantToTry: false },
    (value): value is CaptureDraft =>
      Boolean(
        value &&
        typeof value === 'object' &&
        'title' in value &&
        typeof value.title === 'string' &&
        'batchTitles' in value &&
        typeof value.batchTitles === 'string' &&
        'batchMode' in value &&
        typeof value.batchMode === 'boolean' &&
        (!('wantToTry' in value) || typeof value.wantToTry === 'boolean') &&
        (!('keepSeparate' in value) || typeof value.keepSeparate === 'boolean') &&
        (!('parkedDecision' in value) ||
          value.parkedDecision === undefined ||
          value.parkedDecision === null ||
          personalCalls.some((call) => call.value === value.parkedDecision)) &&
        (!('pendingItem' in value) ||
          value.pendingItem === undefined ||
          itemInput.safeParse(value.pendingItem).success) &&
        (!('decision' in value) ||
          value.decision === null ||
          personalCalls.some((call) => call.value === value.decision)),
      ),
  );
  const { title, batchTitles, batchMode } = captureDraft.form;
  const setTitle = (title: string) =>
    captureDraft.setForm((current) => ({ ...current, title, keepSeparate: false }));
  const captureMatches = matchingSavedItems(items, title);
  const captureDuplicate =
    !batchMode &&
    !captureDraft.form.pendingItem &&
    captureMatches.length > 0 &&
    !captureDraft.form.keepSeparate;
  const [discardCapture, setDiscardCapture] = useState(false);
  const setBatchTitles = (batchTitles: string) =>
    captureDraft.setForm((current) => ({ ...current, batchTitles }));
  const setBatchMode = (next: boolean | ((current: boolean) => boolean)) =>
    captureDraft.setForm((current) => ({
      ...current,
      batchMode: typeof next === 'function' ? next(current.batchMode) : next,
    }));
  const online = useConnection();
  const [browse, setBrowse] = useViewPreference<BrowseMode>(`collection:${list.id}:browse`, 'all');
  const [showFilters, setShowFilters] = useViewPreference(`collection:${list.id}:showFilters`, false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [filtersInSheet, setFiltersInSheet] = useState(() => matchMedia(filterSheetMedia).matches);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const media = matchMedia(filterSheetMedia);
    const change = () => {
      setFiltersInSheet(media.matches);
      if (!media.matches) setFilterSheetOpen(false);
    };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  const [search, setSearch] = useViewPreference(`collection:${list.id}:search`, '');
  const [searchOpen, setSearchOpen] = useState(Boolean(search));
  const searchInput = useRef<HTMLInputElement>(null);
  const [addedSince, setAddedSince] = useViewPreference(`collection:${list.id}:addedSince`, '');
  const [addedBefore, setAddedBefore] = useViewPreference(`collection:${list.id}:addedBefore`, '');
  const [visits, setVisits] = useViewPreference<SavedViewFilters['visits']>(
    `collection:${list.id}:visits`,
    'all',
  );
  const [type, setType] = useViewPreference(`collection:${list.id}:type`, 'all');
  const [brand, setBrand] = useViewPreference(`collection:${list.id}:brand`, '');
  const [label, setLabel] = useViewPreference(`collection:${list.id}:label`, '');
  const [stamp, setStamp] = useViewPreference(`collection:${list.id}:stamp`, '');
  const [rankFilter, setRankFilter] = useViewPreference<RankFilter>(
    `collection:${list.id}:rankFilter`,
    'all',
  );
  const [decisionFilter, setDecisionFilter] = useViewPreference<DecisionFilter>(
    `collection:${list.id}:decisionFilter`,
    'all',
  );
  const [sort, setSort] = useViewPreference<ItemSort>(`collection:${list.id}:sort`, 'rank');
  useEffect(() => {
    // Normalize older saved Favorites views into the one personal-call filter.
    if (browse === 'kept') {
      setBrowse('all');
      setDecisionFilter('favorite');
    }
  }, [browse, setBrowse, setDecisionFilter]);
  const [selecting, setSelecting] = useState(false);
  const [selectionIds, setSelectionIds] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewInSheet, setPreviewInSheet] = useState(() => matchMedia('(max-width: 960px)').matches);
  useEffect(() => {
    const media = matchMedia('(max-width: 960px)');
    const change = () => setPreviewInSheet(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    restoreCaptureFocus.current = null;
    setSelecting(false);
    setSelectionIds(new Set());
  }, [list.id]);
  useEffect(() => {
    if (!focusCapture) return;
    requestAnimationFrame(() => (batchMode ? batchCaptureRef.current : captureRef.current)?.focus());
  }, [batchMode, focusCapture, list.id]);
  useEffect(() => {
    const focusCapture = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.key.toLocaleLowerCase() !== 'c'
      )
        return;
      const target = event.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.closest('button, a, [role="button"]')
      )
        return;
      event.preventDefault();
      (batchMode ? batchCaptureRef.current : captureRef.current)?.focus();
    };
    window.addEventListener('keydown', focusCapture);
    return () => window.removeEventListener('keydown', focusCapture);
  }, [batchMode, list.id]);
  useEffect(() => {
    if (!selectedId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]'))
        setSelectedId(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedId, setSelectedId]);

  function finishCapture(item: Item) {
    setCaptureDetailsOpen(false);
    captureDraft.clear({
      ...captureDraft.form,
      title: '',
      decision: null,
      parkedDecision: null,
      wantToTry: false,
      pendingItem: undefined,
    });
    captureDraft.operationId.current = crypto.randomUUID();
    setTitle('');
    captureDraft.setForm((current) => ({
      ...current,
      decision: null,
      parkedDecision: null,
      wantToTry: false,
      pendingItem: undefined,
    }));
    setBrowse('all');
    setSearch('');
    setAddedSince('');
    setAddedBefore('');
    setVisits('all');
    setType('all');
    setBrand('');
    setLabel('');
    setStamp('');
    setRankFilter('all');
    setDecisionFilter('all');
    setSort('rank');
    setSelectedId(null);
    announceSavedEntry(
      { id: item.id, title: item.title, kind: 'item', listId: list.id },
      `${item.title} added to ${list.name}.`,
    );

    void client.invalidateQueries({ queryKey: ['items', list.id] });
    void client.invalidateQueries({ queryKey: ['list', list.id] });
    void client.invalidateQueries({ queryKey: ['lists'] });
    void client.invalidateQueries({ queryKey: ['overview'] });
    void client.invalidateQueries({ queryKey: ['patterns'] });
    restoreCaptureFocus.current = 'single';
  }

  const create = useMutation({
    mutationFn: (nextTitle: string) =>
      api.createItem(
        list.id,
        {
          title: captureDraft.form.pendingItem?.title ?? nextTitle,
          type: '',
          note: '',
          decision: captureDraft.form.pendingItem ? captureDraft.form.pendingItem.decision : null,
          wantToTry: captureDraft.form.pendingItem?.wantToTry ?? false,
          tried: !captureDraft.form.pendingItem?.wantToTry,
          startedOn: null,
          endedOn: null,
        },
        captureDraft.operationId.current,
      ),
    onSuccess: ({ item }) => finishCapture(item),
  });

  const batchCreate = useMutation({
    mutationFn: (nextTitles: string[]) =>
      api.createItems(list.id, nextTitles, captureDraft.operationId.current, false),
    onSuccess: ({ items: created }) => {
      captureDraft.clear({ ...captureDraft.form, batchTitles: '', wantToTry: false, decision: null });
      captureDraft.operationId.current = crypto.randomUUID();
      setBatchTitles('');
      setBrowse('all');
      setSearch('');
      setAddedSince('');
      setAddedBefore('');
      setVisits('all');
      setType('all');
      setBrand('');
      setLabel('');
      setStamp('');
      setRankFilter('all');
      setDecisionFilter('all');
      setSort('rank');
      setSelectedId(null);
      showMessage(
        `${created.length} ${created.length === 1 ? 'item added' : 'items added'} to ${list.name}.`,
      );

      void client.invalidateQueries({ queryKey: ['items', list.id] });
      void client.invalidateQueries({ queryKey: ['list', list.id] });
      void client.invalidateQueries({ queryKey: ['lists'] });
      void client.invalidateQueries({ queryKey: ['overview'] });
      void client.invalidateQueries({ queryKey: ['patterns'] });
      restoreCaptureFocus.current = 'batch';
    },
  });

  const [rankFocus, setRankFocus] = useState<{
    itemId: string;
    opener: HTMLElement;
    revision: number | null;
  } | null>(null);
  const rank = useMutation({
    mutationFn: ({ item, position }: { item: Item; position: number | null }) =>
      api.rank(list.id, moveRank(list.rankedIds, item.id, position), list.rankRevision),
    onMutate: () => ({
      opener: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    }),
    onSuccess: ({ list: next }) => {
      showMessage('Ranking saved.');
      client.setQueryData(['list', list.id], { list: next });
      void client.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: async (error) => {
      if (error instanceof RequestError && error.status === 409) {
        showMessage('The ranking changed in another tab, so the latest order has been restored.');
        await client.invalidateQueries({ queryKey: ['list', list.id] });
      }
    },
    onSettled: (data, _error, { item }, context) => {
      if (context?.opener?.closest<HTMLElement>('.collection-index-row')?.dataset.itemId !== item.id) return;
      setRankFocus({ itemId: item.id, opener: context.opener, revision: data?.list.rankRevision ?? null });
    },
  });
  useLayoutEffect(() => {
    if (!rankFocus || (rankFocus.revision !== null && list.rankRevision !== rankFocus.revision)) return;
    setRankFocus(null);
    if (
      document.querySelector('dialog[open]') ||
      (document.activeElement !== document.body && document.activeElement !== rankFocus.opener)
    )
      return;
    const row = [...document.querySelectorAll<HTMLElement>('.collection-index-row')].find(
      (node) => node.dataset.itemId === rankFocus.itemId,
    );
    const target = row?.querySelector<HTMLElement>('.collection-row-options > summary');
    target?.focus({ preventScroll: true });
    // Follow the row after the saved ranking has reached the rendered list.
    target?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [rankFocus, list.rankRevision]);

  const queue = useMutation({
    mutationFn: (item: Item) => api.updateItem(item.id, { revisitQueued: !item.revisitQueued }),
    onSuccess: ({ item }) => {
      client.setQueryData<{ items: Item[] }>(['items', list.id], (current) => ({
        items: (current?.items ?? []).map((value) => (value.id === item.id ? item : value)),
      }));
      showMessage(item.revisitQueued ? 'Added to revisit queue.' : 'Removed from revisit queue.');
      void client.invalidateQueries({ queryKey: ['items', list.id] });
    },
  });
  const want = useMutation({
    mutationFn: (item: Item) => api.updateItem(item.id, { wantToTry: !item.wantToTry }),
    onSuccess: ({ item }) => {
      showMessage(item.wantToTry ? 'Saved to Want to try.' : 'Removed from Want to try.');
      void client.invalidateQueries({ queryKey: ['items', list.id] });
    },
  });
  const call = useSaveItemOpinion();
  const rankedIds = new Set(list.rankedIds);
  const filterOptions = useMemo(
    () => ({
      type: [...new Set(items.map((item) => item.type).filter(Boolean))].sort(),
      brand: itemDetailSuggestions(items, 'brand'),
      label: [...new Set(items.flatMap((item) => item.context?.labels ?? []))].sort(),
      stamp: [...new Set(items.flatMap((item) => item.context?.stamps ?? []))].sort(),
    }),
    [items],
  );
  const collectionFilters = {
    browse,
    type,
    brand,
    rankFilter,
    label,
    stamp,
    sort,
    addedSince,
    addedBefore,
    visits,
  };
  const ranks = useMemo(() => new Map(list.rankedIds.map((id, index) => [id, index + 1])), [list.rankedIds]);
  const ordered = visibleItems(items, list.rankedIds, {
    search,
    type,
    rankFilter,
    decisionFilter: 'all',
    sort,
  });
  const matching = ordered.filter((item) => {
    if (brand && brandKey(itemBrand(item.context)) !== brandKey(brand)) return false;
    if (label && !item.context?.labels.includes(label)) return false;
    if (stamp && !item.context?.stamps.includes(stamp)) return false;
    if (addedSince || addedBefore) {
      const added = new Date(item.createdAt).toLocaleDateString('en-CA');
      if ((addedSince && added < addedSince) || (addedBefore && added > addedBefore)) return false;
    }
    if (
      (visits === 'never' && item.logCount !== 0) ||
      (visits === 'once' && item.logCount !== 1) ||
      (visits === 'again' && item.logCount <= 1)
    )
      return false;
    return true;
  });
  function matchesView(item: Item, view: BrowseMode) {
    if (view === 'want') return Boolean(item.wantToTry);
    if (view === 'tried') return Boolean(item.tried || item.decision || item.logCount);
    if (view === 'queue') return Boolean(item.revisitQueued);
    if (view === 'kept') return item.decision === 'favorite';
    if (view === 'revisited') return item.logCount > 1;
    if (view === 'not-opened-lately') return wasOpenedLongAgo(item);
    return true;
  }
  const inView = matching.filter((item) => matchesView(item, browse));
  const visible = inView.filter(
    (item) =>
      decisionFilter === 'all' ||
      (decisionFilter === 'none' ? item.decision === null : item.decision === decisionFilter),
  );
  const browseLabel = browseModes.find((mode) => mode.id === browse)?.label;
  const advancedChips = [
    !isPrimaryBrowseMode(browse) && browseLabel
      ? { key: 'browse', text: browseLabel, remove: () => setBrowse('all') }
      : null,
    type !== 'all'
      ? { key: 'type', text: type, description: `Type: ${type}`, remove: () => setType('all') }
      : null,
    brand ? { key: 'brand', text: brand, description: `Brand: ${brand}`, remove: () => setBrand('') } : null,
    label ? { key: 'label', text: label, description: `Label: ${label}`, remove: () => setLabel('') } : null,
    stamp ? { key: 'stamp', text: stamp, description: `Stamp: ${stamp}`, remove: () => setStamp('') } : null,
    rankFilter !== 'all'
      ? {
          key: 'rank',
          text: rankLabels[rankFilter],
          description: `Rank: ${rankFilter}`,
          remove: () => setRankFilter('all'),
        }
      : null,
    addedSince ? { key: 'since', text: `Since ${addedSince}`, remove: () => setAddedSince('') } : null,
    addedBefore ? { key: 'before', text: `Before ${addedBefore}`, remove: () => setAddedBefore('') } : null,
    visits !== 'all'
      ? {
          key: 'visits',
          text: visitLabels[visits],
          description: `Visits: ${visits}`,
          remove: () => setVisits('all'),
        }
      : null,
    sort !== 'rank'
      ? { key: 'sort', text: sortLabels[sort], description: `Order: ${sort}`, remove: () => setSort('rank') }
      : null,
  ].filter((chip) => chip !== null);
  const hasAdvancedFilters = advancedChips.length > 0;
  const filterLabel = filtersInSheet ? 'Filters' : 'More filters';
  const activeFilters = [
    search.trim() && `Search: ${search.trim()}`,
    browse !== 'all' && browseLabel,
    decisionFilter !== 'all' && (decisionFilter === 'none' ? 'No call' : decisionLabel(decisionFilter)),
    ...advancedChips
      .filter(({ key }) => key !== 'browse')
      .map(({ text, description }) => description ?? text),
  ].filter(Boolean);
  const resultCount = `${visible.length} ${visible.length === 1 ? 'result' : 'results'}`;
  function applyCollectionFilters(filters: CollectionFilterValues) {
    setBrowse(filters.browse);
    setType(filters.type);
    setBrand(filters.brand);
    setLabel(filters.label);
    setStamp(filters.stamp);
    setRankFilter(filters.rankFilter);
    setAddedSince(filters.addedSince);
    setAddedBefore(filters.addedBefore);
    setVisits(filters.visits);
    setSort(filters.sort);
  }
  function clearFilters() {
    applyCollectionFilters(emptyCollectionFilters);
    setSearch('');
    setDecisionFilter('all');
  }
  const windowScope = JSON.stringify([
    list.id,
    browse,
    search,
    type,
    brand,
    label,
    stamp,
    rankFilter,
    decisionFilter,
    sort,
    addedSince,
    addedBefore,
    visits,
  ]);
  const ranked = visible.filter((item) => rankedIds.has(item.id));
  const unranked = visible.filter((item) => !rankedIds.has(item.id));
  const rankedWindow = useListWindow(
    windowScope,
    Math.max(
      ranked.findIndex((item) => item.id === selectedId),
      ranked.findIndex((item) => item.id === rank.variables?.item.id),
    ),
  );
  const unrankedWindow = useListWindow(
    windowScope,
    Math.max(
      unranked.findIndex((item) => item.id === selectedId),
      unranked.findIndex((item) => item.id === rank.variables?.item.id),
    ),
  );
  const shownRanked = ranked.slice(0, rankedWindow.count);
  const shownUnranked = unranked.slice(0, unrankedWindow.count);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!online || capturePending || captureDuplicate) return;
    if (batchMode) {
      const titles = batchCaptureTitles(batchTitles);
      if (titles.length) {
        batchCreate.mutate(titles);
      }
      return;
    }
    const cleanTitle = title.trim();
    if (cleanTitle) {
      if (!captureDraft.form.pendingItem)
        captureDraft.checkpoint({
          ...captureDraft.form,
          pendingItem: {
            title: cleanTitle,
            decision: null,
            wantToTry: false,
          },
        });
      create.mutate(cleanTitle);
    }
  }

  const batchEntries = batchCaptureTitles(batchTitles);
  const batchOverLimit = batchEntries.length > batchCaptureLimit;
  const batchHasLongTitle = batchTitles
    .split(/\r?\n/)
    .some((entry) => entry.trim().length > collectionItemTitleLimit);
  const capturePending = create.isPending || batchCreate.isPending;
  const captureLocked = capturePending || !!captureDraft.form.pendingItem;
  useEffect(() => {
    if (capturePending || captureDetailsOpen || !restoreCaptureFocus.current) return;
    const field = restoreCaptureFocus.current === 'batch' ? batchCaptureRef.current : captureRef.current;
    restoreCaptureFocus.current = null;
    field?.focus();
  }, [capturePending, captureDetailsOpen]);
  const selectedItem = items.find((item) => item.id === selectedId);
  const remove = useMutation({
    mutationFn: (item: Item) => api.deleteItem(item.id),
    onSuccess: (_, item) => {
      setTrashTarget(null);
      if (selectedId === item.id) setSelectedId(null);
      void client.invalidateQueries();
      requestAnimationFrame(() => captureRef.current?.focus());
    },
  });
  const rowActions = {
    selection: selecting
      ? {
          ids: selectionIds,
          toggle: (id: string) =>
            setSelectionIds((old) => {
              const next = new Set(old);
              if (next.has(id)) next.delete(id);
              else if (next.size < 100) next.add(id);
              return next;
            }),
        }
      : undefined,
    onReadItem: (id: string) => {
      if (previewInSheet) setSelectedId(null);
      onReadItem(id);
    },
    onWant: (item: Item) => want.mutate(item),
    wantPending: want.isPending,
    onQueue: (item: Item) => queue.mutate(item),
    onTrash: (item: Item) => {
      remove.reset();
      setTrashTarget(item);
    },
    queuePending: queue.isPending,
    rankSlots: items.length,
    onOpenDetails: (id: string) => {
      if (previewInSheet) setSelectedId(null);
      onOpenDetails(id);
    },
    onAddNote: (id: string) => {
      setSelectedId(null);
      onAddNote(id);
    },
    onLogRevisit: (id: string) => {
      setSelectedId(null);
      onLogRevisit(id);
    },
    onRank: (item: Item, position: number | null) => {
      rank.mutate({ item, position });
    },
    rankPending: rank.isPending,
    onCall: (item: Item, decision: ItemDecision | null) => call.mutate({ item, decision }),
    callPending: call.isPending,
    callError: call.isError && call.variables.item.id === selectedId ? call.error.message : '',
  };

  function closeEntryOptions() {
    const menu = entryMenu.current;
    if (!menu) return;
    menu.open = false;
    menu.querySelector('summary')?.focus();
  }

  function selectCollectionItem(id: string | null) {
    if (filtersInSheet) {
      if (id) onReadItem(id);
      return;
    }
    setSelectedId(id);
  }

  const capture = (
    <form className="collection-capture" onSubmit={submit}>
      <label>
        <span className="sr-only">{batchMode ? 'One name per line' : 'Add a name'}</span>
        {batchMode ? (
          <textarea
            ref={batchCaptureRef}
            value={batchTitles}
            maxLength={3660}
            onChange={(event) => setBatchTitles(event.target.value)}
            placeholder={'One name per line\nYou can rank them later'}
            disabled={captureLocked}
          />
        ) : (
          <>
            <Plus size={20} aria-hidden="true" />
            <input
              ref={captureRef}
              value={title}
              maxLength={collectionItemTitleLimit}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Add a name"
              disabled={captureLocked}
            />
          </>
        )}
      </label>
      <button
        className="collection-capture-submit"
        disabled={
          !online ||
          capturePending ||
          captureDuplicate ||
          (batchMode ? !batchEntries.length || batchOverLimit || batchHasLongTitle : !title.trim())
        }
      >
        {capturePending
          ? 'Saving…'
          : captureDraft.form.pendingItem
            ? 'Retry save'
            : batchMode
              ? `Save ${batchEntries.length || ''}`
              : 'Quick save'}
      </button>
      {!batchMode && (
        <button
          type="button"
          className="collection-capture-details button button-outline"
          disabled={!online || captureLocked || captureDuplicate || !title.trim()}
          onClick={() => setCaptureDetailsOpen(true)}
        >
          Save with details
        </button>
      )}
      {batchMode && (
        <p className="collection-capture-note">
          {batchHasLongTitle
            ? `Each name can be up to ${collectionItemTitleLimit} characters.`
            : `${batchEntries.length}/${batchCaptureLimit} names ready. Blank or duplicate lines are ignored.`}
        </p>
      )}
    </form>
  );
  const utilities = (
    <div className="collection-tools-menu">
      <button
        className="collection-search-trigger"
        type="button"
        aria-label={`Search ${list.name}`}
        aria-expanded={searchOpen}
        aria-controls="collection-search"
        onClick={() => {
          setSearchOpen(!searchOpen);
          if (!searchOpen) requestAnimationFrame(() => searchInput.current?.focus());
        }}
      >
        <MagnifyingGlass size={21} />
      </button>
      <button
        ref={filterTrigger}
        data-collection-filter-trigger
        type="button"
        aria-label={hasAdvancedFilters ? `${filterLabel}, ${advancedChips.length} active` : filterLabel}
        aria-expanded={filtersInSheet ? filterSheetOpen : showFilters}
        aria-haspopup={filtersInSheet ? 'dialog' : undefined}
        aria-controls={filtersInSheet ? undefined : 'collection-filters'}
        onClick={(event) => {
          if (filtersInSheet) {
            event.currentTarget.focus();
            setFilterSheetOpen(true);
          } else {
            setShowFilters((current) => !current);
          }
        }}
      >
        <SlidersHorizontal size={21} aria-hidden="true" />
        {hasAdvancedFilters && (
          <span className="collection-filter-badge" aria-hidden="true">
            {advancedChips.length}
          </span>
        )}
      </button>
      <details ref={entryMenu} data-menu className="entry-options">
        <summary aria-label="Entry options">
          {filtersInSheet ? <Stack size={20} /> : <DotsThree size={24} weight="bold" />}
        </summary>
        <div className="entry-options-panel">
          <button
            type="button"
            onClick={() => {
              closeEntryOptions();
              setBatchMode((current) => !current);
              requestAnimationFrame(() =>
                (batchMode ? captureRef.current : batchCaptureRef.current)?.focus(),
              );
            }}
            disabled={captureLocked}
          >
            {batchMode ? 'Add one name' : 'Add several'}
          </button>
          <button
            type="button"
            onClick={() => {
              closeEntryOptions();
              setExperienceOpen(true);
            }}
          >
            Add experience
          </button>
          <button
            type="button"
            aria-pressed={selecting}
            onClick={() => {
              closeEntryOptions();
              setSelecting((value) => !value);
              setSelectionIds(new Set());
              setSelectedId(null);
            }}
          >
            {selecting ? 'Cancel selection' : 'Select items'}
          </button>
          <SavedViews
            listId={list.id}
            current={{
              label,
              stamp,
              browse,
              search,
              type,
              brand,
              rankFilter,
              decisionFilter,
              sort,
              addedSince,
              addedBefore,
              visits,
            }}
            onApply={(filters) => {
              closeEntryOptions();
              setLabel(filters.label);
              setStamp(filters.stamp);
              setBrowse(filters.browse);
              setSearch(filters.search);
              setSearchOpen(Boolean(filters.search));
              setType(filters.type);
              setBrand(filters.brand ?? '');
              setRankFilter(filters.rankFilter);
              setDecisionFilter(filters.decisionFilter);
              setSort(filters.sort);
              setAddedSince(filters.addedSince);
              setAddedBefore(filters.addedBefore);
              setVisits(filters.visits);
              setSelectedId(null);
            }}
          />
        </div>
      </details>
    </div>
  );

  return (
    <section className="collection-workspace" aria-label={`${list.name} collection`}>
      {renderHeader(filtersInSheet ? utilities : null, capture)}
      <div className={`cabinet-collection-body ${!items.length ? 'cabinet-collection-empty' : ''}`}>
        <div className="cabinet-collection-main">
          {captureDraft.form.pendingItem && !create.isPending && (
            <p className="quick-entry-helper">
              This capture is waiting for confirmation. Retry to check the same item.{' '}
              <button type="button" onClick={() => setDiscardCapture(true)}>
                Clear pending capture
              </button>
            </p>
          )}
          {!batchMode && !captureDraft.form.pendingItem && captureMatches.length > 0 && (
            <div className="collection-existing-capture">
              <p>Already saved here.</p>
              {captureMatches.slice(0, 3).map((item) => (
                <div className="data-actions" key={item.id}>
                  <span>
                    {item.title}
                    {itemIdentity(item) ? ` · ${itemIdentity(item)}` : ''}
                  </span>
                  <button
                    type="button"
                    disabled={capturePending}
                    onClick={() => selectCollectionItem(item.id)}
                  >
                    View saved item
                  </button>
                  <button type="button" disabled={capturePending} onClick={() => onLogRevisit(item.id)}>
                    Add another experience
                  </button>
                </div>
              ))}
              <button
                type="button"
                aria-pressed={!!captureDraft.form.keepSeparate}
                disabled={capturePending}
                onClick={() =>
                  captureDraft.setForm((current) => ({ ...current, keepSeparate: !current.keepSeparate }))
                }
              >
                {captureDraft.form.keepSeparate ? 'Saving as a separate item ✓' : 'Save as a separate item'}
              </button>
            </div>
          )}
          {experienceOpen && (
            <ExperienceEditor listId={list.id} items={items} onClose={() => setExperienceOpen(false)} />
          )}
          {captureDraft.status && (title || batchTitles) && (
            <p className="draft-state" role="status">
              {captureDraft.status}
            </p>
          )}
          {(create.isError || batchCreate.isError) && (
            <p className="form-error collection-capture-error" role="alert">
              {create.error?.message ?? batchCreate.error?.message}
            </p>
          )}
          {batchCreate.error instanceof RequestError && batchCreate.error.status === 409 && (
            <button
              className="button button-outline"
              onClick={() => {
                captureDraft.operationId.current = crypto.randomUUID();
                batchCreate.reset();
                void client.invalidateQueries({ queryKey: ['items', list.id] });
              }}
            >
              Start a new batch
            </button>
          )}
          {(call.isError ||
            want.isError ||
            queue.isError ||
            (rank.isError && !(rank.error instanceof RequestError && rank.error.status === 409))) && (
            <p className="form-error collection-capture-error" role="alert">
              {call.error?.message ?? want.error?.message ?? queue.error?.message ?? rank.error?.message}
            </p>
          )}

          {!filtersInSheet && showFilters && (
            <div className="collection-advanced-filters" id="collection-filters">
              <CollectionFilterFields
                values={collectionFilters}
                options={filterOptions}
                viewCounts={(mode) => matching.filter((item) => matchesView(item, mode)).length}
                onChange={(patch) => applyCollectionFilters({ ...collectionFilters, ...patch })}
              />
            </div>
          )}

          {selecting && (
            <CollectionTools
              list={list}
              items={items}
              selectedIds={selectionIds}
              visibleIds={[...shownRanked, ...shownUnranked].map((i) => i.id)}
              onSelection={setSelectionIds}
              onDone={(message) => {
                showMessage(message);
                setSelectionIds(new Set());
                setSelecting(false);
                setSelectedId(null);
              }}
              onClose={() => {
                setSelecting(false);
                setSelectionIds(new Set());
              }}
            />
          )}
          <div className="collection-index-layout">
            <div className="collection-ribbon">
              <div className="collection-state-tabs" role="group" aria-label="Collection views">
                {(
                  [
                    { id: 'all', label: 'All items' },
                    { id: 'want', label: 'Want to try' },
                    { id: 'tried', label: 'Tried' },
                  ] as const
                ).map((mode) => (
                  <button
                    type="button"
                    key={mode.id}
                    aria-pressed={browse === mode.id}
                    onClick={() => {
                      setBrowse(mode.id);
                      setDecisionFilter('all');
                    }}
                  >
                    {mode.label} <small>{matching.filter((item) => matchesView(item, mode.id)).length}</small>
                  </button>
                ))}
                {!filtersInSheet && !isPrimaryBrowseMode(browse) && (
                  <button type="button" className="collection-extra-view" onClick={() => setBrowse('all')}>
                    {browseModes.find((mode) => mode.id === browse)?.label} <X size={14} />
                  </button>
                )}
              </div>
              <div className="collection-inline-search" id="collection-search" data-open={searchOpen}>
                <label>
                  <MagnifyingGlass size={20} aria-hidden="true" />
                  <input
                    ref={searchInput}
                    value={search}
                    placeholder={`Search ${list.name}`}
                    aria-label={`Search ${list.name}`}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearch('');
                      searchInput.current?.focus();
                    }}
                  >
                    <X size={17} />
                  </button>
                )}
              </div>
              {!filtersInSheet && utilities}
            </div>
            <div className="collection-call-filters" role="group" aria-label="Filter by personal call">
              {(
                [
                  { value: 'all', label: 'All calls' },
                  ...personalCalls,
                  { value: 'none', label: 'No call' },
                ] as const
              ).map((filter) => {
                const count = inView.filter(
                  (item) =>
                    filter.value === 'all' ||
                    (filter.value === 'none' ? item.decision === null : item.decision === filter.value),
                ).length;
                return (
                  <button
                    key={filter.value}
                    type="button"
                    aria-pressed={decisionFilter === filter.value && browse !== 'kept'}
                    onClick={() => {
                      setDecisionFilter(filter.value);
                      if (browse === 'kept') setBrowse('all');
                    }}
                  >
                    {filter.value !== 'all' && filter.value !== 'none' && <CallFace value={filter.value} />}
                    {filter.label} <small>{count}</small>
                  </button>
                );
              })}
            </div>
            {activeFilters.length > 0 && (
              <div
                className={filtersInSheet ? 'collection-filter-summary' : 'collection-active-filters'}
                role="region"
                aria-label="Active filters"
              >
                {filtersInSheet && advancedChips.length > 0 && (
                  <div className="collection-filter-chips">
                    {advancedChips.map(({ key, text, remove }) => (
                      <button
                        key={key}
                        className="filter-chip"
                        type="button"
                        aria-label={`Remove ${text} filter`}
                        onClick={(event) => {
                          const next =
                            event.currentTarget.nextElementSibling ??
                            event.currentTarget.previousElementSibling;
                          (next instanceof HTMLButtonElement ? next : filterTrigger.current)?.focus();
                          remove();
                        }}
                      >
                        <span>
                          {text} <X size={13} aria-hidden="true" />
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {filtersInSheet ? (
                  <div className="collection-filter-result-controls">
                    <p role="status">{resultCount}</p>
                    <button
                      type="button"
                      onClick={() => {
                        filterTrigger.current?.focus();
                        clearFilters();
                      }}
                    >
                      Clear all
                    </button>
                  </div>
                ) : (
                  <>
                    <p>
                      {resultCount} · {activeFilters.join(' · ')}
                    </p>
                    <button type="button" onClick={clearFilters}>
                      Clear all
                    </button>
                  </>
                )}
              </div>
            )}
            <div className="collection-index">
              {!visible.length ? (
                <div className={items.length ? 'collection-index-empty' : 'collection-empty-composition'}>
                  {!items.length && <BlankSlips />}
                  <div>
                    <h2>{items.length ? 'No matching items.' : 'Nothing to judge. Yet.'}</h2>
                    <p>
                      {items.length
                        ? 'Try another view, search or clear the filters.'
                        : 'Add something you tried, or something to try. A name will do.'}
                    </p>
                    {items.length > 0 && activeFilters.length > 0 && (
                      <button type="button" onClick={clearFilters}>
                        Show everything
                      </button>
                    )}
                    {!items.length && (
                      <button
                        className="button button-outline"
                        type="button"
                        onClick={() => (batchMode ? batchCaptureRef.current : captureRef.current)?.focus()}
                      >
                        Add a name <ArrowRight size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {ranked.length > 0 && (
                    <IndexRows
                      scope={windowScope}
                      items={shownRanked}
                      total={ranked.length}
                      onMore={rankedWindow.showMore}
                      ranks={ranks}
                      selectedId={filtersInSheet ? readerItemId : selectedId}
                      onSelect={selectCollectionItem}
                      sheet={previewInSheet}
                      {...rowActions}
                    />
                  )}
                  {unranked.length > 0 && (
                    <section className="collection-unranked" aria-labelledby="unranked-heading">
                      {ranked.length > 0 && <p id="unranked-heading">Unranked · {unranked.length}</p>}
                      <IndexRows
                        scope={windowScope}
                        items={shownUnranked}
                        total={unranked.length}
                        onMore={unrankedWindow.showMore}
                        ranks={ranks}
                        selectedId={filtersInSheet ? readerItemId : selectedId}
                        onSelect={selectCollectionItem}
                        sheet={previewInSheet}
                        {...rowActions}
                      />
                    </section>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
        {filtersInSheet ? null : previewInSheet ? (
          selectedItem && (
            <ItemSheet title={selectedItem.title} onClose={() => setSelectedId(null)}>
              <ItemPreview item={selectedItem} rank={ranks.get(selectedItem.id)} sheet {...rowActions} />
            </ItemSheet>
          )
        ) : selectedItem ? (
          <ItemPreview
            item={selectedItem}
            rank={ranks.get(selectedItem.id)}
            onClose={() => {
              setSelectedId(null);
              const selected = document.querySelector<HTMLButtonElement>(
                '.collection-index-row > button[aria-expanded="true"]',
              );
              (selected ?? filterTrigger.current)?.focus({ preventScroll: true });
            }}
            {...rowActions}
          />
        ) : (
          <aside className="opinion-slip opinion-slip-placeholder" aria-label="Item preview">
            <span className="collection-blank-folder" aria-hidden="true">
              <FolderOpen size={38} weight="thin" />
            </span>
            <strong>Select an item</strong>
            <p>See your note and call here.</p>
          </aside>
        )}
      </div>
      {filtersInSheet && filterSheetOpen && (
        <CollectionFilterSheet
          initial={collectionFilters}
          options={filterOptions}
          onDismiss={() => setFilterSheetOpen(false)}
          onApply={(filters) => {
            applyCollectionFilters(filters);
            setFilterSheetOpen(false);
          }}
        />
      )}
      {captureDetailsOpen && (
        <ItemEditor
          listId={list.id}
          collectionName={list.name}
          item={null}
          items={items}
          logs={[]}
          initialTitle={title}
          draftName={`item:${list.id}:capture:${captureDraft.operationId.current}`}
          onNameChange={setTitle}
          focusLogId={null}
          focusLogComposer={false}
          focusNoteComposer={false}
          onClose={() => setCaptureDetailsOpen(false)}
          onCreated={(id) => {
            const saved = client
              .getQueryData<{ items: Item[] }>(['items', list.id])
              ?.items.find((item) => item.id === id);
            if (saved) finishCapture(saved);
          }}
        />
      )}
      {trashTarget && (
        <ConfirmDialog
          title={`Move ${trashTarget.title} to Trash?`}
          description="The item, attached experiences and private photos stay recoverable in Trash for 30 days. Restored items return unranked."
          confirmLabel="Move to Trash"
          pending={remove.isPending}
          error={remove.isError ? remove.error.message : undefined}
          onClose={() => setTrashTarget(null)}
          onConfirm={() => remove.mutate(trashTarget)}
        />
      )}
      {discardCapture && (
        <ConfirmDialog
          title="Clear this pending capture?"
          description="The item may already have saved. Check the collection before starting a new copy. This clears only the capture draft on this device."
          confirmLabel="Clear capture draft"
          onClose={() => setDiscardCapture(false)}
          onConfirm={() => {
            const next = { ...captureDraft.form, pendingItem: undefined };
            captureDraft.clear(next);
            captureDraft.setForm(next);
            captureDraft.operationId.current = crypto.randomUUID();
            create.reset();
            setDiscardCapture(false);
          }}
        />
      )}
    </section>
  );
}
