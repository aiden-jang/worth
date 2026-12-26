import { useRef } from 'react';
import { useHomeVisit } from '../hooks/useHomeVisit';
import { ArrowRight, MagnifyingGlass, Plus, X } from '@phosphor-icons/react';
import { requestAddEntry } from '../shared/quick-entry';
import { useNavigate } from 'react-router';
import { useViewPreference } from '../hooks/useViewPreference';

export function HomeSearch({ onSearch }: { onSearch: () => void }) {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const visit = useHomeVisit();
  const [search, setSearch] = useViewPreference('home:search:' + visit, '');
  return (
    <form
      className="home-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
        navigate(`/search${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ''}`);
      }}
    >
      <MagnifyingGlass size={19} aria-hidden="true" />
      <label className="sr-only" htmlFor="home-search">
        Find a name, place or note
      </label>
      <input
        ref={input}
        id="home-search"
        name="q"
        type="search"
        autoComplete="off"
        spellCheck={false}
        maxLength={120}
        placeholder="Find a name, place or note…"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {search && (
        <button
          type="button"
          aria-label="Clear home search"
          onClick={() => {
            setSearch('');
            input.current?.focus();
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
      {search.trim() && (
        <button
          type="button"
          className="home-add-name"
          aria-label="Add this name"
          title="Add this name"
          onClick={() => requestAddEntry({ listId: 'inbox', title: search.trim() })}
        >
          <Plus size={17} aria-hidden="true" />
          <span>Add this name</span>
        </button>
      )}
      <button type="submit" aria-label="Search saved entries">
        <ArrowRight size={18} aria-hidden="true" />
      </button>
    </form>
  );
}
