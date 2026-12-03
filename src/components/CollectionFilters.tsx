import { CaretDown } from '@phosphor-icons/react';
import { useState } from 'react';
import type { SavedViewFilters } from '../shared/workspace';
import { FilterSheet } from './FilterSheet';

export type BrowseMode = SavedViewFilters['browse'];
export type CollectionFilterValues = Omit<SavedViewFilters, 'search' | 'decisionFilter' | 'brand'> & {
  brand: string;
};

export const emptyCollectionFilters: CollectionFilterValues = {
  browse: 'all',
  type: 'all',
  brand: '',
  rankFilter: 'all',
  label: '',
  stamp: '',
  sort: 'rank',
  addedSince: '',
  addedBefore: '',
  visits: 'all',
};
export const browseModes: { id: BrowseMode; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'tried', label: 'Tried' },
  { id: 'want', label: 'Want to try' },
  { id: 'queue', label: 'Revisit queue' },
  { id: 'revisited', label: 'Revisited' },
  { id: 'not-opened-lately', label: 'Not opened lately' },
];
export const rankLabels = { all: 'Any position', top5: 'Top 5', top10: 'Top 10', unranked: 'Not ranked' };
export const sortLabels = { rank: 'My rank', recent: 'Last opened', name: 'Name', times: 'Most visits' };
export const visitLabels = {
  all: 'Any number',
  never: 'Never logged',
  once: 'Once',
  again: 'More than once',
};
export const isPrimaryBrowseMode = (mode: BrowseMode) =>
  mode === 'all' || mode === 'want' || mode === 'tried';

type FilterOptions = { type: string[]; brand: string[]; label: string[]; stamp: string[] };

function SavedValueFilter({
  label,
  value,
  emptyValue = '',
  emptyLabel,
  options,
  onChange,
}: {
  label: string;
  value: string;
  emptyValue?: string;
  emptyLabel: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  if (!options.length && value === emptyValue) return null;
  return (
    <label>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value={emptyValue}>{emptyLabel}</option>
        {value !== emptyValue && !options.includes(value) && <option>{value}</option>}
        {options
          .filter((option) => option !== emptyValue)
          .map((option) => (
            <option key={option}>{option}</option>
          ))}
      </select>
    </label>
  );
}

export function CollectionFilterFields({
  values,
  options,
  onChange,
  viewCounts,
}: {
  values: CollectionFilterValues;
  options: FilterOptions;
  onChange: (patch: Partial<CollectionFilterValues>) => void;
  viewCounts?: (view: BrowseMode) => number;
}) {
  const browse = (
    <label className="collection-browse-select">
      <span>More views</span>
      <select
        aria-label="Browse collection"
        value={values.browse}
        onChange={(event) => onChange({ browse: event.target.value as BrowseMode })}
      >
        {browseModes.map((mode) => (
          <option key={mode.id} value={mode.id}>
            {mode.label}
            {viewCounts && ` (${viewCounts(mode.id)})`}
          </option>
        ))}
      </select>
    </label>
  );
  const type = (
    <SavedValueFilter
      label="Type"
      value={values.type}
      emptyValue="all"
      emptyLabel={viewCounts ? 'Everything' : 'All types'}
      options={options.type}
      onChange={(type) => onChange({ type })}
    />
  );
  const brand = (
    <SavedValueFilter
      label="Brand or maker"
      value={values.brand}
      emptyLabel="Any brand"
      options={options.brand}
      onChange={(brand) => onChange({ brand })}
    />
  );
  const rank = (
    <label>
      <span>Rank</span>
      <select
        value={values.rankFilter}
        onChange={(event) =>
          onChange({ rankFilter: event.target.value as CollectionFilterValues['rankFilter'] })
        }
      >
        {Object.entries(rankLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
  const more = (
    <>
      {(['label', 'stamp'] as const).map((kind) => (
        <SavedValueFilter
          key={kind}
          label={`Personal ${kind}`}
          value={values[kind]}
          emptyLabel={`Any ${kind}`}
          options={options[kind]}
          onChange={(value) => onChange({ [kind]: value })}
        />
      ))}
      <label>
        <span>Order</span>
        <select
          value={values.sort}
          onChange={(event) => onChange({ sort: event.target.value as CollectionFilterValues['sort'] })}
        >
          {Object.entries(sortLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Added since</span>
        <input
          type="date"
          value={values.addedSince}
          max={values.addedBefore || undefined}
          onChange={(event) => onChange({ addedSince: event.target.value })}
        />
      </label>
      <label>
        <span>Added before</span>
        <input
          type="date"
          value={values.addedBefore}
          min={values.addedSince || undefined}
          onChange={(event) => onChange({ addedBefore: event.target.value })}
        />
      </label>
      <label>
        <span>Visits</span>
        <select
          aria-label="Filter by visit count"
          value={values.visits}
          onChange={(event) => onChange({ visits: event.target.value as CollectionFilterValues['visits'] })}
        >
          {Object.entries(visitLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
  return viewCounts ? (
    <>
      {browse}
      {brand}
      {type}
      {rank}
      {more}
    </>
  ) : (
    <>
      <div className="collection-sheet-fields">
        {type}
        {brand}
        {rank}
      </div>
      <details
        className="collection-sheet-more"
        onInvalid={(event) => {
          event.currentTarget.open = true;
        }}
      >
        <summary>
          More options <CaretDown size={16} aria-hidden="true" />
        </summary>
        <div className="collection-sheet-fields">
          {browse}
          {more}
        </div>
      </details>
    </>
  );
}

export function CollectionFilterSheet({
  initial,
  options,
  onApply,
  onDismiss,
}: {
  initial: CollectionFilterValues;
  options: FilterOptions;
  onApply: (filters: CollectionFilterValues) => void;
  onDismiss: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <FilterSheet
      title="Collection filters"
      onApply={() => onApply(draft)}
      onDismiss={onDismiss}
      onClear={() =>
        setDraft({
          ...emptyCollectionFilters,
          browse: isPrimaryBrowseMode(initial.browse) ? initial.browse : 'all',
        })
      }
    >
      <CollectionFilterFields
        values={draft}
        options={options}
        onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
      />
    </FilterSheet>
  );
}
