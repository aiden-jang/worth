import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookmarkSimple,
  CalendarBlank,
  ChartBar,
  ChartLine,
  Compass,
  Folder,
  Heart,
  House,
  MagnifyingGlass,
  Stack,
  SquaresFour,
  Tray,
  X,
  type Icon,
} from '@phosphor-icons/react';
import { Link } from 'react-router';
import type { ListSummary } from '../shared/models';

type Destination = { name: string; to: string; icon?: Icon };
type Group = { label: string; icon: Icon; links: Destination[] };

const journal: Group = {
  label: 'Journal',
  icon: Compass,
  links: [
    { name: 'Home', icon: House, to: '/' },
    { name: 'Collections', icon: Stack, to: '/lists' },
    { name: 'Discover', to: '/choose' },
    { name: 'Want to try', icon: BookmarkSimple, to: '/choose?view=want' },
    { name: 'Favorites', icon: Heart, to: '/search?call=favorite' },
    { name: 'Unfiled', icon: Tray, to: '/inbox' },
    { name: 'Look back', icon: ChartBar, to: '/patterns' },
    { name: 'Insights', icon: ChartLine, to: '/patterns?view=insights' },
    { name: 'Journal calendar', icon: CalendarBlank, to: '/patterns/calendar' },
    { name: 'Period summary', icon: CalendarBlank, to: '/patterns/look-back' },
    { name: 'Year in review', icon: CalendarBlank, to: '/patterns?view=year' },
  ],
};
const tools: Group = {
  label: 'Tools',
  icon: SquaresFour,
  links: [
    { name: 'New collection', to: '/lists?create=1&kind=collection' },
    { name: 'Boards', to: '/patterns/boards' },
    { name: 'Connections', to: '/patterns/connections' },
    { name: 'Field guide', to: '/patterns/field-guide' },
    { name: 'Private spaces', to: '/spaces' },
    { name: 'Time capsules', to: '/capsules' },
    { name: 'Receipts', to: '/receipts' },
    { name: 'Read a photo', to: '/read' },
    { name: 'Read a code', to: '/code' },
    { name: 'Settings & data', to: '/settings' },
    { name: 'Help & contact', to: '/help' },
  ],
};

export function GoToDialog({ collections, onClose }: { collections: ListSummary[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const results = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const folders: Group = {
    label: 'Your collections',
    icon: Folder,
    links: collections.map(({ name, id }) => ({ name, to: '/lists/' + id })),
  };
  const groups = (term ? [folders, journal, tools] : [journal, tools, folders]).map((group) => ({
    ...group,
    links: group.links.filter((link) => link.name.toLocaleLowerCase().includes(term)),
  }));
  useEffect(() => {
    dialog.current?.showModal();
    search.current?.focus();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="go-to-dialog"
      aria-label="Go to"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close();
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return;
        const links = Array.from(event.currentTarget.querySelectorAll('a'));
        if (event.key === 'Enter') {
          if (event.target === search.current) {
            event.preventDefault();
            results.current?.querySelector('a')?.click();
          }
          return;
        }
        event.preventDefault();
        const index = links.indexOf(event.target as HTMLAnchorElement);
        const next = event.key === 'ArrowDown' ? index + 1 : index === -1 ? links.length - 1 : index - 1;
        (links[next] ?? search.current)?.focus();
      }}
    >
      <div>
        <header>
          <MagnifyingGlass size={22} aria-hidden="true" />
          <input
            type="text"
            maxLength={120}
            ref={search}
            aria-label="Find a page or collection"
            placeholder="Find a page or collection…"
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              results.current?.scrollTo(0, 0);
            }}
          />
          <button
            className="icon-button"
            type="button"
            aria-label="Close Go to"
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </header>
        <nav ref={results} aria-label="Destinations">
          {groups.map(
            ({ label, icon, links }) =>
              links.length > 0 && (
                <section key={label}>
                  <h2>{label}</h2>
                  {links.map(({ name, to, icon: Marker = icon }) => (
                    <Link
                      key={to}
                      to={to}
                      onClick={(event) => {
                        if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey)
                          dialog.current?.close();
                      }}
                    >
                      <Marker size={18} aria-hidden="true" />
                      <span>{name}</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  ))}
                </section>
              ),
          )}
          {groups.every((group) => !group.links.length) && (
            <p role="status">No matching page or collection.</p>
          )}
        </nav>
        <footer>
          <Link
            to={term ? '/search?q=' + encodeURIComponent(query.trim()) : '/search'}
            onClick={() => dialog.current?.close()}
          >
            <MagnifyingGlass size={18} aria-hidden="true" /> Search saved entries{' '}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </footer>
      </div>
    </dialog>
  );
}
