import { ArrowDownRight, LockSimple } from '@phosphor-icons/react';
import { usePageAnalytics } from './usePageAnalytics';
import { pageForPath } from '../analytics/schema';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SignIn } from './components/SessionActions';
import { ProductLinks } from './components/ProductLinks';
import { InfoPage } from './pages/InfoPage';
import { Link, Route, Routes, ScrollRestoration, useLocation } from 'react-router';
import { api, bindPageAccount } from './api';
import { CallFace, CallBadge } from './components/PersonalCall';
import { callAsides, decisionLabel, noCallAside, personalCalls } from './shared/decisions';
import { OpinionSlip } from './components/OpinionSlip';
import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ItemDecision } from './shared/models';
import { TrashNotice } from './components/TrashTools';
import { AppShell } from './components/AppShell';
import { AppUpdate } from './AppUpdate';
const SpacesPage = lazy(() => import('./pages/SpacesPage').then((m) => ({ default: m.SpacesPage })));
const SpacePage = lazy(() => import('./pages/SpacesPage').then((m) => ({ default: m.SpacePage })));
const SpaceInvitePage = lazy(() =>
  import('./pages/SpacesPage').then((m) => ({ default: m.SpaceInvitePage })),
);
const CapsulesPage = lazy(() => import('./pages/CapsulesPage').then((m) => ({ default: m.CapsulesPage })));
const CapsulePage = lazy(() => import('./pages/CapsulesPage').then((m) => ({ default: m.CapsulePage })));
const CapsuleComposePage = lazy(() =>
  import('./pages/CapsulesPage').then((m) => ({ default: m.CapsuleComposePage })),
);
const ReceiptsPage = lazy(() =>
  import('./pages/ReceiptsPage').then((module) => ({ default: module.ReceiptsPage })),
);
const ReceiptPage = lazy(() =>
  import('./pages/ReceiptsPage').then((module) => ({ default: module.ReceiptPage })),
);
const ReceiptCapturePage = lazy(() =>
  import('./pages/ReceiptCapturePage').then((module) => ({ default: module.ReceiptCapturePage })),
);
const BoardsPage = lazy(() =>
  import('./pages/BoardsPage').then((module) => ({ default: module.BoardsPage })),
);
const BoardPage = lazy(() => import('./pages/BoardsPage').then((module) => ({ default: module.BoardPage })));
const ActivityCalendarPage = lazy(() =>
  import('./pages/ActivityCalendarPage').then((module) => ({ default: module.ActivityCalendarPage })),
);
const FieldGuidePage = lazy(() =>
  import('./pages/FieldGuidePage').then((module) => ({ default: module.FieldGuidePage })),
);
const ConnectionsPage = lazy(() =>
  import('./pages/ConnectionsPage').then((module) => ({ default: module.ConnectionsPage })),
);
const RetrospectivePage = lazy(() =>
  import('./pages/RetrospectivePage').then((module) => ({ default: module.RetrospectivePage })),
);
const CodeCapturePage = lazy(() =>
  import('./pages/CodeCapturePage').then((module) => ({ default: module.CodeCapturePage })),
);
const PhotoTextPage = lazy(() =>
  import('./pages/PhotoTextPage').then((module) => ({ default: module.PhotoTextPage })),
);
const InboxPage = lazy(() => import('./pages/InboxPage').then((module) => ({ default: module.InboxPage })));
const CapturePage = lazy(() =>
  import('./pages/CapturePage').then((module) => ({ default: module.CapturePage })),
);
const CaptureSignIn = lazy(() =>
  import('./pages/CapturePage').then((module) => ({ default: module.CaptureSignIn })),
);
const QuickPage = lazy(() => import('./pages/QuickPage').then((module) => ({ default: module.QuickPage })));
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
const ArchivePage = lazy(() =>
  import('./pages/ArchivePage').then((module) => ({ default: module.ArchivePage })),
);
const ListsPage = lazy(() => import('./pages/ListsPage').then((module) => ({ default: module.ListsPage })));
const ListPage = lazy(() => import('./pages/ListPage').then((module) => ({ default: module.ListPage })));
const SearchPage = lazy(() =>
  import('./pages/SearchPage').then((module) => ({ default: module.SearchPage })),
);
const ChoosePage = lazy(() =>
  import('./pages/ChoosePage').then((module) => ({ default: module.ChoosePage })),
);
const ShowPage = lazy(() => import('./pages/ShowPage').then((module) => ({ default: module.ShowPage })));
const PublicSharePage = lazy(() =>
  import('./pages/PublicSharePage').then((module) => ({ default: module.PublicSharePage })),
);
const MemoryPage = lazy(() => import('./pages/MemoryPage').then((m) => ({ default: m.MemoryPage })));
const PatternsPage = lazy(() =>
  import('./pages/PatternsPage').then((module) => ({ default: module.PatternsPage })),
);

const authOrigin =
  import.meta.env.VITE_AUTH_URL ??
  (import.meta.env.DEV ? 'http://localhost:34100' : 'https://accounts.aidenjang.com');

const pageScrollKey = (location: { pathname: string }) => location.pathname;

export function App() {
  const { pathname } = useLocation();
  usePageAnalytics(pageForPath(pathname), pathname);
  return (
    <PageBoundary path={pathname}>
      <ScrollRestoration getKey={pageScrollKey} storageKey="worth:scroll-positions" />
      <AppUpdate />
      <Suspense
        fallback={
          <div className="boot-screen" role="status">
            Opening Worth…
          </div>
        }
      >
        <Routes>
          <Route path="/privacy" element={<InfoPage kind="privacy" />} />
          <Route path="/terms" element={<InfoPage kind="terms" />} />
          <Route path="/help" element={<InfoPage kind="help" />} />
          <Route path="/s/:token" element={<PublicSharePage />} />
          <Route path="*" element={<PrivateApp />} />
        </Routes>
      </Suspense>
    </PageBoundary>
  );
}

class PageBoundary extends Component<{ children: ReactNode; path: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(previous: Readonly<{ children: ReactNode; path: string }>) {
    if (previous.path !== this.props.path && this.state.failed) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? (
      <main className="light-page page-width">
        <h1>Couldn’t open this page.</h1>
        <p>Your saved records are still in your archive.</p>
        <button className="button button-accent" onClick={() => window.location.reload()}>
          Reload page
        </button>
        <Link className="button button-outline" to="/">
          Back to Home
        </Link>
      </main>
    ) : (
      this.props.children
    );
  }
}

function PrivateApp() {
  const location = useLocation();
  const client = useQueryClient();
  const session = useQuery({
    queryKey: ['me'],
    queryFn: api.me,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  useEffect(() => {
    const refresh = () => {
      void client.invalidateQueries({ queryKey: ['me'] });
    };
    window.addEventListener('worth:account-changed', refresh);
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('worth-session') : null;
    channel?.addEventListener('message', refresh);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('worth:account-changed', refresh);
      window.removeEventListener('pageshow', restore);
      channel?.close();
    };
  }, [client]);

  const isolated = session.data?.sessionMode === 'isolated';
  return session.isPending ? (
    <div className="boot-screen">worth</div>
  ) : session.isError ? (
    <AuthProblem onRetry={() => void session.refetch()} />
  ) : session.data?.user && !bindPageAccount(session.data.user.id) ? (
    <AccountChanged email={session.data.user.email} />
  ) : session.data?.user ? (
    <AppShell isolated={isolated} user={session.data.user} authOrigin={authOrigin}>
      <Suspense
        fallback={
          <main className="page-width loading-line" role="status">
            Opening page…
          </main>
        }
      >
        <Routes>
          <Route path="/" element={<ArchivePage />} />
          <Route path="/lists" element={<ListsPage />} />
          <Route path="/lists/:listId" element={<ListPage />} />
          <Route path="/lists/:listId/show" element={<ShowPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/choose" element={<ChoosePage />} />
          <Route path="/patterns" element={<PatternsPage />} />
          <Route path="/patterns/remember" element={<MemoryPage />} />
          <Route path="/patterns/boards" element={<BoardsPage />} />
          <Route path="/patterns/boards/:id" element={<BoardPage />} />
          <Route path="/patterns/calendar" element={<ActivityCalendarPage />} />
          <Route path="/patterns/field-guide" element={<FieldGuidePage />} />
          <Route path="/patterns/connections" element={<ConnectionsPage />} />
          <Route path="/patterns/look-back" element={<RetrospectivePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/spaces" element={<SpacesPage />} />
          <Route path="/spaces/invite/:inviteId" element={<SpaceInvitePage />} />
          <Route path="/spaces/:id" element={<SpacePage />} />
          <Route path="/capsules" element={<CapsulesPage />} />
          <Route path="/capsules/new" element={<CapsuleComposePage />} />
          <Route path="/capsules/:id" element={<CapsulePage />} />
          <Route path="/receipts" element={<ReceiptsPage />} />
          <Route path="/receipts/new" element={<ReceiptCapturePage />} />
          <Route path="/receipts/:id" element={<ReceiptPage />} />
          <Route path="/read" element={<PhotoTextPage />} />
          <Route path="/code" element={<CodeCapturePage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="/capture" element={<CapturePage />} />
          <Route path="/quick" element={<QuickPage />} />
          <Route path="*" element={<InfoPage kind="missing" embedded />} />
        </Routes>
      </Suspense>
      <TrashNotice />
    </AppShell>
  ) : location.pathname === '/capture' ? (
    <CaptureSignIn isolated={isolated} authOrigin={authOrigin} />
  ) : [
      '/',
      '/spaces',
      '/capsules',
      '/capsules/new',
      '/receipts',
      '/receipts/new',
      '/read',
      '/code',
      '/patterns/look-back',
      '/patterns/remember',
      '/patterns/connections',
      '/patterns/field-guide',
      '/patterns/calendar',
      '/patterns/boards',
      '/inbox',
      '/quick',
      '/settings',
      '/lists',
      '/search',
      '/patterns',
    ].includes(location.pathname) ||
    /^\/lists\/[^/]+(?:\/show)?\/?$/.test(location.pathname) ||
    /^\/spaces(?:\/invite)?\/[^/]+\/?$/.test(location.pathname) ||
    /^\/capsules\/[^/]+\/?$/.test(location.pathname) ||
    /^\/receipts\/[^/]+\/?$/.test(location.pathname) ||
    /^\/patterns\/boards\/[^/]+\/?$/.test(location.pathname) ? (
    <Welcome isolated={isolated} authOrigin={authOrigin} />
  ) : (
    <InfoPage kind="missing" />
  );
}

function AccountChanged({ email }: { email: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <main className="light-page page-width" aria-label="Account changed">
      <h1 ref={heading} tabIndex={-1}>
        Accounts changed.
      </h1>
      <p>
        You’re now signed in as {email}. Reload Worth to open that account. Unfinished drafts stay with their
        original account.
      </p>
      <button
        className="button button-accent"
        style={{ minHeight: 44 }}
        onClick={() => window.location.reload()}
      >
        Reload Worth
      </button>
    </main>
  );
}

const landingTopics = [
  { name: 'Drinks', tone: 'sage', caption: 'For research.', art: 'starter-covers/drinks-v2.svg' },
  { name: 'Movies', tone: 'clay', caption: 'Worth the runtime?', art: 'starter-covers/movies-v2.svg' },
  {
    name: 'Midnight snacks',
    tone: 'butter',
    caption: 'Several were necessary.',
    art: 'collection-choices/snack-butter.svg',
  },
];

function Welcome({ authOrigin, isolated }: { authOrigin: string; isolated: boolean }) {
  const problem = isolated && new URLSearchParams(window.location.search).get('signin');
  const returnPath = problem ? '/' : undefined;
  return (
    <main className="cabinet-landing landing-cabinet">
      <header className="cabinet-landing-top">
        <span className="product-wordmark">worth</span>
        <SignIn authOrigin={authOrigin} isolated={isolated} localPath={returnPath}>
          Sign in <span aria-hidden="true">→</span>
        </SignIn>
      </header>
      {problem && (
        <p role="alert" className="signin-notice">
          {problem === 'expired' ? 'Sign-in expired.' : 'Couldn’t finish sign-in.'} Try again or{' '}
          <Link to="/capture">return to capture</Link>.
        </p>
      )}
      <section className="landing-cabinet-hero" aria-labelledby="landing-title">
        <span className="landing-label">
          <LockSimple size={16} aria-hidden="true" /> Your private journal
        </span>
        <h1 id="landing-title">
          Keep what
          <br />
          <span className="last-line">
            you try.
            <span className="taste-faces" aria-hidden="true">
              {personalCalls.map(({ value }) => (
                <CallFace key={value} value={value} />
              ))}
            </span>
          </span>
          <br />
          <em>Find it again.</em>
        </h1>
        <p>Save the places, movies and little things you try. Remember what’s worth a second go.</p>
        <div className="landing-cabinet-actions">
          <SignIn
            className="button button-accent"
            authOrigin={authOrigin}
            signup
            isolated={isolated}
            localPath={returnPath}
          >
            Start your archive <span aria-hidden="true">→</span>
          </SignIn>
          <a href="#worth-example">
            Try the example <span aria-hidden="true">↓</span>
          </a>
        </div>
      </section>
      <LandingExample />
      <footer className="cabinet-landing-bottom">
        <strong>Meh is a complete sentence.</strong>
        <ProductLinks />
      </footer>
    </main>
  );
}

type ExampleItem = { title: string; type: string; decision: ItemDecision | null; ranked: boolean };
const exampleCollections: Record<string, ExampleItem[]> = {
  Drinks: [
    { title: 'Dry Riesling', type: 'Wine', decision: 'favorite', ranked: true },
    { title: 'Cold brew', type: 'Coffee', decision: 'meh', ranked: true },
    { title: 'Highball', type: 'Cocktail', decision: 'would_not_again', ranked: false },
  ],
  Movies: [
    { title: 'Arrival', type: 'Sci-fi', decision: 'favorite', ranked: true },
    { title: 'Tenet', type: 'Thriller', decision: 'meh', ranked: true },
    { title: 'The Midnight Cut', type: 'Horror', decision: 'would_not_again', ranked: false },
  ],
  'Midnight snacks': [
    { title: 'Chili crisps', type: 'Snack', decision: 'favorite', ranked: true },
    { title: 'Emergency crackers', type: 'Snack', decision: 'meh', ranked: true },
    { title: 'Mystery freezer dumpling', type: 'Snack', decision: 'would_not_again', ranked: false },
  ],
};

function ExampleFolders({
  onOpen,
  entry,
  onChange,
}: {
  onOpen: (name: string) => void;
  entry: ExampleItem;
  onChange: (decision: ItemDecision | null) => void;
}) {
  const { decision } = entry;
  return (
    <figure className="landing-cabinet-visual" aria-label="Example collections">
      <div className="landing-cabinet-folders">
        {landingTopics.map(({ name, caption, art, tone }) => (
          <div className="landing-cabinet-folder" key={name} data-folder={tone}>
            <button type="button" aria-label={`Open ${name} example`} onClick={() => onOpen(name)}>
              <strong>{name}</strong>
              <small>{caption}</small>
              <ArrowDownRight aria-hidden="true" />
            </button>
            <img src={`/art/${art}`} width="160" height="100" alt="" />
          </div>
        ))}
      </div>
      <div className="landing-cabinet-note" role="group" aria-label={`Example call for ${entry.title}`}>
        <div className="landing-ticket" aria-live="polite">
          <div>
            <p className="overline">Example / {entry.title}</p>
            <strong>{decision ? decisionLabel(decision) : 'Undecided'}.</strong>
            <p>{decision ? callAsides[decision] : noCallAside}</p>
          </div>
          {decision && <CallFace key={decision} value={decision} />}
        </div>
        <div className="landing-calls">
          {personalCalls.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={decision === value}
              onClick={() => onChange(decision === value ? null : value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </figure>
  );
}

function LandingExample() {
  const headingRef = useRef<HTMLElement>(null);
  const exampleRef = useRef<HTMLElement>(null);
  const [collections, setCollections] = useState(exampleCollections);
  const [category, setCategory] = useState('Drinks');
  const [selected, setSelected] = useState(1);
  const [title, setTitle] = useState('');
  const [search, setSearch] = useState('');
  const items = collections[category];
  const item = items[selected];
  const term = search.trim().toLocaleLowerCase();
  const visible = (term ? Object.keys(collections) : [category]).flatMap((name) =>
    collections[name].flatMap((entry, index) =>
      !term ||
      `${entry.title} ${entry.type} ${name} ${decisionLabel(entry.decision)}`
        .toLocaleLowerCase()
        .includes(term)
        ? [{ entry, index, name }]
        : [],
    ),
  );
  function showCategory(name: string) {
    setCategory(name);
    setSelected(1);
    setSearch('');
    setTitle('');
  }
  function changeCall(name: string, index: number, decision: ItemDecision | null) {
    setCollections((current) => ({
      ...current,
      [name]: current[name].map((entry, i) => (i === index ? { ...entry, decision } : entry)),
    }));
  }
  function revealOpinion(pointerClick: boolean) {
    if (!pointerClick || !window.matchMedia('(max-width: 680px)').matches) return;
    requestAnimationFrame(() => {
      exampleRef.current?.querySelector('.opinion-slip')?.scrollIntoView({
        block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    });
  }
  return (
    <>
      <ExampleFolders
        entry={collections.Drinks[1]}
        onChange={(decision) => changeCall('Drinks', 1, decision)}
        onOpen={(name) => {
          showCategory(name);
          headingRef.current?.focus({ preventScroll: true });
          headingRef.current?.scrollIntoView({ block: 'start' });
        }}
      />
      <header className="landing-example-heading" id="worth-example" ref={headingRef} tabIndex={-1}>
        <p className="overline">EXAMPLE</p>
        <h2>Make your call.</h2>
        <p>Try the example. Nothing here is saved.</p>
      </header>
      <section ref={exampleRef} className="cabinet-demo" aria-label="Interactive collection example">
        <div className="cabinet-demo-index">
          <div className="demo-tabs" role="group" aria-label="Example collection">
            {landingTopics.map(({ name, tone }) => (
              <button
                key={name}
                data-folder={tone}
                aria-pressed={name === category}
                onClick={(event) => {
                  showCategory(name);
                  revealOpinion(event.detail > 0);
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <input
            className="demo-search"
            type="search"
            aria-label="Search example items"
            placeholder="Find a name, type, or call"
            maxLength={120}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="demo-heading">
            <div>
              <h2>{term ? 'Search results' : category}</h2>
              <span>
                {visible.length} {visible.length === 1 ? 'item' : 'items'} · EXAMPLE
              </span>
            </div>
          </div>
          <ol className="demo-index">
            {visible.map(({ entry, index, name }) => (
              <li
                key={`${name}:${index}`}
                className={category === name && selected === index ? 'selected' : ''}
              >
                <button
                  aria-pressed={category === name && selected === index}
                  onClick={(event) => {
                    setCategory(name);
                    setSelected(index);
                    revealOpinion(event.detail > 0);
                  }}
                >
                  <span className="demo-rank">{entry.ranked ? String(index + 1).padStart(2, '0') : '—'}</span>
                  <span className="demo-item-name">
                    <strong>{entry.title}</strong>
                    <small>{term ? name : entry.type || 'Unranked'}</small>
                  </span>
                  {entry.decision && <CallBadge value={entry.decision} />}
                </button>
              </li>
            ))}
          </ol>
          {!visible.length && (
            <p className="demo-footnote" role="status">
              Nothing matches in this example.
            </p>
          )}
          <form
            className="demo-capture"
            onSubmit={(event) => {
              event.preventDefault();
              if (!title.trim()) return;
              setCollections({
                ...collections,
                [category]: [...items, { title: title.trim(), type: '', decision: null, ranked: false }],
              });
              setSelected(items.length);
              setSearch('');
              setTitle('');
            }}
          >
            <input
              aria-label="Add an example item"
              placeholder="What did you try?"
              maxLength={120}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <button className="button button-accent" disabled={!title.trim()}>
              Keep it <span aria-hidden="true">→</span>
            </button>
          </form>
          <p className="demo-footnote">New names start unranked, with no call.</p>
        </div>
        <OpinionSlip
          example
          title={item.title}
          type={item.type}
          rank={item.ranked ? selected + 1 : undefined}
          decision={item.decision}
          onChange={(decision) => changeCall(category, selected, decision)}
        />
      </section>
    </>
  );
}

function AuthProblem({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="welcome welcome-error">
      <span className="brand">worth</span>
      <div className="welcome-body">
        <h1>Account unavailable.</h1>
        <p className="welcome-copy">We couldn’t connect to your account. Try again in a moment.</p>
        <button className="button button-accent" onClick={onRetry}>
          Try again
        </button>
      </div>
    </main>
  );
}
